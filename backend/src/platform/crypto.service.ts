import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const VERSION = 'v1';

/** Encrypts sensitive fields with AES-256-GCM (NFR-17). */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;

  constructor(configService: ConfigService) {
    this.key = createHash('sha256')
      .update(configService.getOrThrow<string>('encryptionKey'))
      .digest();
  }

  /** `context` ties the result to its owner, so it cannot be copied to another record. */
  encrypt(plain: string, context: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv).setAAD(Buffer.from(context));
    const content = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [VERSION, iv, cipher.getAuthTag(), content]
      .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
      .join('.');
  }

  /** Throws when the value was changed, or belongs to another context or key. */
  decrypt(encrypted: string, context: string): string {
    const [version, iv, tag, content] = encrypted.split('.');
    if (version !== VERSION || !iv || !tag || content === undefined) {
      throw new Error('Unknown encrypted value format.');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'))
      .setAAD(Buffer.from(context))
      .setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(content, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
