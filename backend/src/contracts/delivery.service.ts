import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { lockRow, sql } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { Actor, UserActor } from '@/common/types/actor.type';
import { addMs, DAY_MS } from '@/common/utils/dates';
import { ContractsService, ContractView } from '@/contracts/contracts.service';
import {
  Contract,
  DeadlineExtension,
  RevisionRequest,
  Submission,
  SubmissionFile,
} from '@/database/entities/marketplace.entities';
import { FilesService, SUBMISSION_LIMITS, UploadedContent } from '@/files/files.service';
import { IdempotencyService } from '@/platform/idempotency.service';
import { SettingsService } from '@/platform/settings.service';

const MAX_EXTENSIONS = 2;

export interface SubmissionView {
  id: string;
  contractId: string;
  version: number;
  message: string;
  createdAt: Date;
  files: Array<{ fileId: string; name: string; mimeType: string; sizeBytes: number }>;
  revision: { explanation: string; createdAt: string } | null;
}

/** Submissions, revisions, approval and deadline extensions (FR-17, FR-24 to FR-26). */
@Injectable()
export class DeliveryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly contractsService: ContractsService,
    private readonly filesService: FilesService,
    private readonly settingsService: SettingsService,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  async listSubmissions(actor: UserActor, contractId: string): Promise<SubmissionView[]> {
    await this.contractsService.requireVisible(actor, contractId);
    return this.loadSubmissions('s.contract_id = $1', contractId);
  }

  async getSubmission(actor: UserActor, submissionId: string): Promise<SubmissionView> {
    const [submission] = await this.loadSubmissions('s.id = $1', submissionId);
    if (!submission) throw new NotFoundException('Submission not found.');
    await this.contractsService.requireVisible(actor, submission.contractId);
    return submission;
  }

  /** Adds a new version and starts the client's review period (FR-24). */
  async submit(
    actor: UserActor,
    contractId: string,
    message: string,
    files: UploadedContent[],
  ): Promise<SubmissionView> {
    const submissionId = await this.filesService.withUploads(files, SUBMISSION_LIMITS, (stored) =>
      inTransaction(this.dataSource, async (manager) => {
        const contract = await this.contractsService.lockForStudent(manager, actor, contractId);
        const { autoApprovalDays } = await this.settingsService.get(manager);
        await this.contractsService.move(manager, contract, 'IN_REVIEW', {
          reviewDueAt: addMs(new Date(), autoApprovalDays * DAY_MS),
          reviewReminders: 0,
        });
        const version = (await manager.countBy(Submission, { contractId })) + 1;
        const submission = await manager
          .getRepository(Submission)
          .save({ contractId, version, message });
        for (const content of stored) {
          const file = await this.filesService.record(manager, actor.id, content);
          await manager.insert(SubmissionFile, { submissionId: submission.id, fileId: file.id });
        }
        await this.contractsService.addEvent(manager, contractId, actor, 'SUBMITTED', { version });
        await this.contractsService.notify(manager, contract, 'work.submitted', [
          contract.clientId,
        ]);
        return submission.id;
      }),
    );
    return this.getSubmission(actor, submissionId);
  }

  async requestRevision(
    actor: UserActor,
    submissionId: string,
    explanation: string,
  ): Promise<ContractView> {
    const submission = await this.dataSource
      .getRepository(Submission)
      .findOneBy({ id: submissionId });
    if (!submission) throw new NotFoundException('Submission not found.');
    const { contractId } = submission;
    await inTransaction(this.dataSource, async (manager) => {
      const contract = await this.contractsService.lockForClient(manager, actor, contractId);
      if (contract.status !== 'IN_REVIEW') {
        throw new ConflictException(`This contract is ${contract.status}, not waiting for review.`);
      }
      const latest = await manager.countBy(Submission, { contractId });
      if (submission.version !== latest) {
        throw new ConflictException('Request changes on the latest submission.');
      }
      const { maxRevisions } = await this.settingsService.get(manager);
      if ((await this.countRevisions(manager, contractId)) >= maxRevisions) {
        throw new ConflictException(
          `All ${maxRevisions} revisions are used. Approve the work or raise a dispute.`,
        );
      }
      await manager.insert(RevisionRequest, { submissionId, explanation });
      await this.contractsService.move(manager, contract, 'IN_PROGRESS', { reviewDueAt: null });
      await this.contractsService.addEvent(manager, contractId, actor, 'REVISION_REQUESTED', {
        version: submission.version,
      });
      await this.contractsService.notify(manager, contract, 'revision.requested', [
        contract.studentId,
      ]);
    });
    return this.contractsService.get(actor, contractId);
  }

  async approve(
    actor: UserActor,
    key: string,
    contractId: string,
    portfolioConsent: boolean,
  ): Promise<ContractView> {
    await this.idempotencyService.run(
      actor.id,
      key,
      `contract.approve:${contractId}`,
      { portfolioConsent },
      async (manager) => {
        const contract = await this.contractsService.lockForClient(manager, actor, contractId);
        await this.contractsService.complete(
          manager,
          contract,
          'APPROVED',
          actor,
          portfolioConsent,
        );
      },
    );
    return this.contractsService.get(actor, contractId);
  }

  /** Releases the payment when the client did not answer in time, after two reminders (FR-20.2). */
  async autoApprove(contractId: string, actor: Actor): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const contract = await this.contractsService.lockById(manager, contractId);
      if (
        contract.status !== 'IN_REVIEW' ||
        !contract.reviewDueAt ||
        contract.reviewDueAt > new Date() ||
        contract.reviewReminders < 2
      ) {
        throw new ConflictException(
          'Automatic approval is possible only after the review period and two reminders.',
        );
      }
      await this.contractsService.complete(manager, contract, 'AUTO_APPROVED', actor);
    });
  }

  async requestExtension(
    actor: UserActor,
    contractId: string,
    input: { requestedDeadline: string; reason: string },
  ): Promise<ContractView> {
    await inTransaction(this.dataSource, async (manager) => {
      const contract = await this.contractsService.lockForStudent(manager, actor, contractId);
      this.assertExtendable(contract);
      const requestedDeadline = new Date(input.requestedDeadline);
      if (requestedDeadline <= contract.deadlineAt || requestedDeadline <= new Date()) {
        throw new BadRequestException('The new deadline must be later than the current one.');
      }
      await this.assertExtensionsLeft(manager, contractId);
      if (await manager.existsBy(DeadlineExtension, { contractId, status: 'PENDING' })) {
        throw new ConflictException('The client has not answered your last request yet.');
      }
      await manager.insert(DeadlineExtension, {
        contractId,
        requestedDeadline,
        reason: input.reason,
      });
      await this.contractsService.addEvent(manager, contractId, actor, 'EXTENSION_REQUESTED', {
        requestedDeadline,
      });
      await this.contractsService.notify(manager, contract, 'extension.requested', [
        contract.clientId,
      ]);
    });
    return this.contractsService.get(actor, contractId);
  }

  async answerExtension(
    actor: UserActor,
    contractId: string,
    extensionId: string,
    isApproved: boolean,
  ): Promise<ContractView> {
    await inTransaction(this.dataSource, async (manager) => {
      const contract = await this.contractsService.lockForClient(manager, actor, contractId);
      const extension = await lockRow(
        manager,
        DeadlineExtension,
        { id: extensionId, contractId },
        'Extension request',
      );
      if (extension.status !== 'PENDING') {
        throw new ConflictException(`This request was already ${extension.status}.`);
      }
      this.assertExtendable(contract);
      if (isApproved) await this.applyExtension(manager, contract, extension);
      const status = isApproved ? 'APPROVED' : 'REJECTED';
      await manager.update(DeadlineExtension, extensionId, { status, answeredAt: new Date() });
      await this.contractsService.addEvent(manager, contractId, actor, `EXTENSION_${status}`, {
        requestedDeadline: extension.requestedDeadline,
      });
      await this.contractsService.notify(
        manager,
        contract,
        isApproved ? 'extension.approved' : 'extension.rejected',
        [contract.studentId],
      );
    });
    return this.contractsService.get(actor, contractId);
  }

  private async applyExtension(
    manager: EntityManager,
    contract: Contract,
    extension: DeadlineExtension,
  ): Promise<void> {
    if (extension.requestedDeadline <= new Date()) {
      throw new ConflictException('The requested deadline has already passed. Ask for a new one.');
    }
    await this.assertExtensionsLeft(manager, contract.id);
    const changes = { deadlineAt: extension.requestedDeadline, deadlineReminderAt: null };
    if (contract.status === 'OVERDUE') {
      await this.contractsService.move(manager, contract, 'IN_PROGRESS', changes);
    } else {
      await manager.update(Contract, contract.id, changes);
    }
  }

  private assertExtendable(contract: Contract): void {
    if (!['IN_PROGRESS', 'OVERDUE'].includes(contract.status)) {
      throw new ConflictException(`The deadline of a ${contract.status} contract cannot change.`);
    }
  }

  private async assertExtensionsLeft(manager: EntityManager, contractId: string): Promise<void> {
    const approved = await manager.countBy(DeadlineExtension, { contractId, status: 'APPROVED' });
    if (approved >= MAX_EXTENSIONS) {
      throw new ConflictException(`A contract can be extended ${MAX_EXTENSIONS} times.`);
    }
  }

  private async countRevisions(manager: EntityManager, contractId: string): Promise<number> {
    const [row] = await sql<{ count: number }>(
      manager,
      `SELECT count(*) AS count FROM revision_requests r
       JOIN submissions s ON s.id = r.submission_id WHERE s.contract_id = $1`,
      [contractId],
    );
    return row.count;
  }

  private async loadSubmissions(condition: string, value: string): Promise<SubmissionView[]> {
    return sql<SubmissionView>(
      this.dataSource,
      `SELECT s.id, s.contract_id, s.version, s.message, s.created_at,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('fileId', f.id, 'name', f.original_name,
             'mimeType', f.mime_type, 'sizeBytes', f.size_bytes) ORDER BY f.created_at, f.id), '[]')
           FROM submission_files sf JOIN files f ON f.id = sf.file_id
           WHERE sf.submission_id = s.id) AS files,
         (SELECT jsonb_build_object('explanation', r.explanation, 'createdAt', r.created_at)
           FROM revision_requests r WHERE r.submission_id = s.id) AS revision
       FROM submissions s WHERE ${condition} ORDER BY s.version DESC`,
      [value],
    );
  }
}
