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
import { detectFileType, FileType } from '@/files/file-type';
import { STORAGE_PORT, StoragePort } from '@/files/ports/storage.port';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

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
      originalName: basename(file.originalname).slice(0, 255) || `document.${type.extension}`,
      sizeBytes: file.size,
    };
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
