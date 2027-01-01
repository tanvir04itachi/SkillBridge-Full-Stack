import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { sqlOne } from '@/common/database/sql';
import { isStaff, UserActor } from '@/common/types/actor.type';
import { StoredFile } from '@/database/entities/stored-file.entity';
import { FilesService } from '@/files/files.service';

interface FileLinks {
  ownerId: string;
  isIdentityDocument: boolean;
  isMember: boolean;
  isAttached: boolean;
  isRemovable: boolean;
}

/** Decides who may open a file from the place where it is used (FR-31.3). */
@Injectable()
export class FileAccessService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly filesService: FilesService,
  ) {}

  async open(actor: UserActor, fileId: string) {
    const links = await this.getLinks(actor, fileId);
    const mayOpen = links.isMember || isStaff(actor) || links.ownerId === actor.id;
    if (!mayOpen) throw new NotFoundException('File not found.');
    return this.filesService.open(fileId);
  }

  /** Evidence and delivered work can never be removed, only drafts of a job. */
  async remove(actor: UserActor, fileId: string): Promise<void> {
    const links = await this.getLinks(actor, fileId);
    if (links.ownerId !== actor.id && !isStaff(actor)) {
      throw new NotFoundException('File not found.');
    }
    if (links.isAttached && !links.isRemovable) {
      throw new ConflictException('This file is part of a record and cannot be removed.');
    }
    await this.filesService.purge(fileId);
    await this.dataSource.query('DELETE FROM job_attachments WHERE file_id = $1', [fileId]);
  }

  private async getLinks(actor: UserActor, fileId: string): Promise<FileLinks> {
    const file = await this.dataSource.getRepository(StoredFile).findOneBy({ id: fileId });
    const links = await sqlOne<FileLinks>(
      this.dataSource,
      `SELECT f.owner_id,
         EXISTS (SELECT 1 FROM verification_requests v WHERE v.document_file_id = f.id)
           AS is_identity_document,
         (EXISTS (SELECT 1 FROM job_attachments a JOIN jobs j ON j.id = a.job_id
             WHERE a.file_id = f.id AND j.published_at IS NOT NULL AND j.hidden_at IS NULL)
           OR EXISTS (SELECT 1 FROM submission_files sf JOIN submissions s ON s.id = sf.submission_id
             JOIN contracts c ON c.id = s.contract_id
             WHERE sf.file_id = f.id AND $2 IN (c.client_id, c.student_id))
           OR EXISTS (SELECT 1 FROM messages m JOIN conversation_participants p
             ON p.conversation_id = m.conversation_id AND p.user_id = $2
             WHERE m.file_id = f.id AND m.hidden_at IS NULL)
           OR EXISTS (SELECT 1 FROM dispute_messages dm JOIN disputes d ON d.id = dm.dispute_id
             JOIN contracts c ON c.id = d.contract_id
             WHERE dm.file_id = f.id AND $2 IN (c.client_id, c.student_id))) AS is_member,
         (EXISTS (SELECT 1 FROM job_attachments WHERE file_id = f.id)
           OR EXISTS (SELECT 1 FROM submission_files WHERE file_id = f.id)
           OR EXISTS (SELECT 1 FROM messages WHERE file_id = f.id)
           OR EXISTS (SELECT 1 FROM dispute_messages WHERE file_id = f.id)
           OR EXISTS (SELECT 1 FROM skill_certificates WHERE file_id = f.id)) AS is_attached,
         EXISTS (SELECT 1 FROM job_attachments a JOIN jobs j ON j.id = a.job_id
           WHERE a.file_id = f.id AND j.status IN ('DRAFT', 'OPEN')
             AND j.moderation_status IS DISTINCT FROM 'PENDING'
             AND NOT EXISTS (SELECT 1 FROM bids b WHERE b.job_id = j.id)) AS is_removable
       FROM files f WHERE f.id = $1`,
      [fileId, actor.id],
    );
    // Identity documents are served only by the audited verification endpoint.
    if (!file || file.deletedAt || !links || links.isIdentityDocument) {
      throw new NotFoundException('File not found.');
    }
    return links;
  }
}
