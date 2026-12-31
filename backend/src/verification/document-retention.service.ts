import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { FilesService } from '@/files/files.service';

/** One day before the 30-day limit, so a short outage does not break the promise (FR-03.6). */
const RETENTION_DAYS = 29;
const BATCH_SIZE = 100;

@Injectable()
export class DocumentRetentionService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DocumentRetentionService.name);

  constructor(
    @InjectRepository(VerificationRequest)
    private readonly verificationRepository: Repository<VerificationRequest>,
    private readonly filesService: FilesService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.run();
  }

  @Cron(CronExpression.EVERY_HOUR)
  async run(): Promise<void> {
    try {
      const count = await this.purgeExpired();
      if (count > 0) this.logger.log(`Deleted ${count} expired identity document(s).`);
    } catch (error) {
      this.logger.error('Identity document clean-up failed.', (error as Error).stack);
    }
  }

  async purgeExpired(now: Date = new Date()): Promise<number> {
    const decidedBefore = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const due = await this.verificationRepository
      .createQueryBuilder('request')
      .innerJoin('request.documentFile', 'file', 'file.deleted_at IS NULL')
      .select('request.document_file_id', 'fileId')
      .where('request.reviewed_at <= :decidedBefore', { decidedBefore })
      .orderBy('request.reviewed_at', 'ASC')
      .limit(BATCH_SIZE)
      .getRawMany<{ fileId: string }>();

    let deleted = 0;
    for (const { fileId } of due) {
      try {
        await this.filesService.purge(fileId);
        deleted += 1;
      } catch (error) {
        this.logger.error(`Could not delete document ${fileId}.`, (error as Error).stack);
      }
    }
    return deleted;
  }
}
