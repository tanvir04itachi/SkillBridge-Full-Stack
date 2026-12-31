import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { StoredFile } from '@/database/entities/stored-file.entity';
import { FilesService } from '@/files/files.service';
import { LocalStorageAdapter } from '@/files/local-storage.adapter';
import { STORAGE_PORT } from '@/files/ports/storage.port';

@Module({
  imports: [TypeOrmModule.forFeature([StoredFile])],
  providers: [
    FilesService,
    LocalStorageAdapter,
    { provide: STORAGE_PORT, useExisting: LocalStorageAdapter },
  ],
  exports: [FilesService],
})
export class FilesModule {}
