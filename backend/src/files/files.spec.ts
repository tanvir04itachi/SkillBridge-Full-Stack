import { ConfigService } from '@nestjs/config';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { detectFileType } from '@/files/file-type';
import { LocalStorageAdapter } from '@/files/local-storage.adapter';

describe('File handling', () => {
  it('identifies files by content and refuses everything else', () => {
    expect(detectFileType(Buffer.from('%PDF-1.7'))?.mimeType).toBe('application/pdf');
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mimeType).toBe('image/jpeg');
    expect(detectFileType(Buffer.from('MZ executable'))).toBeNull();
    expect(detectFileType(Buffer.from('<script>'))).toBeNull();
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });

  it('stores, reads and deletes content, and refuses paths outside its folder', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'skillbridge-files-'));
    try {
      const storage = new LocalStorageAdapter(new ConfigService({ uploads: { directory } }));
      const key = await storage.put(Buffer.from('content'), 'pdf');
      const chunks: Buffer[] = [];
      for await (const chunk of (await storage.get(key))!) chunks.push(chunk as Buffer);
      expect(Buffer.concat(chunks).toString()).toBe('content');

      await storage.delete(key);
      await storage.delete(key);
      expect(await storage.get(key)).toBeNull();
      expect(await readdir(directory)).toEqual([]);
      await expect(storage.get('../../.env')).rejects.toThrow('Invalid storage key.');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
