import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, open, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';

import { StoragePort } from '@/files/ports/storage.port';

const KEY_PATTERN = /^[0-9a-f-]{36}\.[a-z]{3,4}$/;

@Injectable()
export class LocalStorageAdapter implements StoragePort {
  private readonly directory: string;

  constructor(configService: ConfigService) {
    this.directory = resolve(configService.get<string>('uploads.directory') ?? './uploads');
  }

  async put(content: Buffer, extension: string): Promise<string> {
    const key = `${randomUUID()}.${extension}`;
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.pathFor(key), content, { flag: 'wx' });
    return key;
  }

  async get(key: string): Promise<Readable | null> {
    try {
      const handle = await open(this.pathFor(key), 'r');
      return handle.createReadStream();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  private pathFor(key: string): string {
    if (!KEY_PATTERN.test(key)) throw new Error('Invalid storage key.');
    return join(this.directory, key);
  }
}
