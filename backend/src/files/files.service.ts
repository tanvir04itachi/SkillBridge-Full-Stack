import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { basename } from 'node:path';
import { Readable } from 'node:stream';
import { EntityManager, Repository } from 'typeorm';

import { StoredFile } from '@/database/entities/stored-file.entity';
import { detectFileType, detectUploadType, FileType } from '@/files/file-type';
import { STORAGE_PORT, StoragePort } from '@/files/ports/storage.port';

const MEGABYTE = 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * MEGABYTE;

export interface UploadLimits {
  maxFiles: number;
  maxTotalBytes: number;
}

export const SUBMISSION_LIMITS: UploadLimits = { maxFiles: 10, maxTotalBytes: 100 * MEGABYTE };
export const EVIDENCE_LIMITS: UploadLimits = { maxFiles: 5, maxTotalBytes: 50 * MEGABYTE };
export const ATTACHMENT_LIMITS: UploadLimits = { maxFiles: 1, maxTotalBytes: 20 * MEGABYTE };

export interface UploadedContent {
  originalname: string;
  buffer: Buffer;
  size: number;
}

export interface StoredContent extends FileType {
  storageKey: string;
  originalName: string;
  sizeBytes: number;
}

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    @InjectRepository(StoredFile) private readonly fileRepository: Repository<StoredFile>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  /** Checks an uploaded document and writes it to storage. Call `record` or `discard` next. */
  async storeDocument(file: UploadedContent | undefined): Promise<StoredContent> {
    if (!file || file.size === 0) {
      throw new BadRequestException('Attach a document as a JPEG, PNG or PDF file.');
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new PayloadTooLargeException('The document must not be larger than 10 MB.');
    }
    const type = detectFileType(file.buffer);
    if (!type) {
      throw new UnsupportedMediaTypeException('The document must be a JPEG, PNG or PDF file.');
    }
    return {
      ...type,
      storageKey: await this.storage.put(file.buffer, type.extension),
      originalName: this.cleanName(file, type),
      sizeBytes: file.size,
    };
  }

  /**
   * Checks and stores uploads, then runs the work that records them.
   * If the work fails, the stored content is removed again.
   */
  async withUploads<T>(
    files: UploadedContent[],
    limits: UploadLimits,
    work: (stored: StoredContent[]) => Promise<T>,
  ): Promise<T> {
    if (files.length > limits.maxFiles) {
      throw new BadRequestException(`Attach at most ${limits.maxFiles} file(s).`);
    }
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (total > limits.maxTotalBytes) {
      const megabytes = limits.maxTotalBytes / 1024 / 1024;
      throw new PayloadTooLargeException(`Files must not exceed ${megabytes} MB in total.`);
    }
    const checked = files.map((file) => {
      const type = detectUploadType(file.buffer, file.originalname);
      if (file.size === 0 || !type) {
        throw new UnsupportedMediaTypeException(
          `"${basename(file.originalname)}" is not an accepted file. Use an image, PDF, ` +
            'Office document, MP3, MP4 or plain text file. Archives, scripts and programs are refused.',
        );
      }
      return { file, type };
    });

    const stored: StoredContent[] = [];
    try {
      for (const { file, type } of checked) {
        stored.push({
          ...type,
          storageKey: await this.storage.put(file.buffer, type.extension),
          originalName: this.cleanName(file, type),
          sizeBytes: file.size,
        });
      }
      return await work(stored);
    } catch (error) {
      for (const content of stored) await this.discard(content);
      throw error;
    }
  }

  /** Creates the database record inside the caller's transaction. */
  async record(
    manager: EntityManager,
    ownerId: string,
    content: StoredContent,
  ): Promise<StoredFile> {
    const repository = manager.getRepository(StoredFile);
    return repository.save(
      repository.create({
        ownerId,
        storageKey: content.storageKey,
        originalName: content.originalName,
        mimeType: content.mimeType,
        sizeBytes: content.sizeBytes,
        deletedAt: null,
      }),
    );
  }

  /** Removes stored content whose database transaction did not complete. */
  async discard(content: StoredContent): Promise<void> {
    try {
      await this.storage.delete(content.storageKey);
    } catch (error) {
      this.logger.error('Could not remove an unused upload.', (error as Error).stack);
    }
  }

  async open(fileId: string): Promise<{ file: StoredFile; stream: Readable }> {
    const file = await this.fileRepository.findOne({ where: { id: fileId } });
    const stream = file && !file.deletedAt ? await this.storage.get(file.storageKey) : null;
    if (!file || !stream) throw new NotFoundException('The file is no longer available.');
    return { file, stream };
  }

  /** Multer reads names as Latin-1, so names in Bangla and other scripts are converted back. */
  private cleanName(file: UploadedContent, type: FileType): string {
    const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const name = decoded.includes('\uFFFD') ? file.originalname : decoded;
    // eslint-disable-next-line no-control-regex
    const safe = basename(name).replace(/[\u0000-\u001f\u007f]/g, '');
    return safe.slice(-200) || `file.${type.extension}`;
  }

  /** Permanently deletes the content and the original name; the record shows when it happened. */
  async purge(fileId: string): Promise<void> {
    const file = await this.fileRepository.findOne({ where: { id: fileId } });
    if (!file || file.deletedAt) return;
    await this.storage.delete(file.storageKey);
    await this.fileRepository.update(
      { id: file.id },
      { deletedAt: new Date(), originalName: 'deleted' },
    );
  }
}
