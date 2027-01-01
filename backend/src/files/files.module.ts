import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { StoredFile } from '@/database/entities/stored-file.entity';
import { FileAccessService } from '@/files/file-access.service';
import { FilesController } from '@/files/files.controller';
import { FilesService } from '@/files/files.service';
import { LocalStorageAdapter } from '@/files/local-storage.adapter';
import { STORAGE_PORT } from '@/files/ports/storage.port';

@Module({
  imports: [TypeOrmModule.forFeature([StoredFile])],
  controllers: [FilesController],
  providers: [
    FileAccessService,
    FilesService,
    LocalStorageAdapter,
    { provide: STORAGE_PORT, useExisting: LocalStorageAdapter },
  ],
  exports: [FilesService],
})
export class FilesModule {}
