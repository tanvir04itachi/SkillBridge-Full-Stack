import { Readable } from 'node:stream';

export const STORAGE_PORT = Symbol('STORAGE_PORT');

export interface StoragePort {
  /** Saves the content and returns a generated, non-guessable key. */
  put(content: Buffer, extension: string): Promise<string>;
  /** Opens the stored content, or returns null when it no longer exists. */
  get(key: string): Promise<Readable | null>;
  /** Removes the content. Deleting a missing key is not an error. */
  delete(key: string): Promise<void>;
}
