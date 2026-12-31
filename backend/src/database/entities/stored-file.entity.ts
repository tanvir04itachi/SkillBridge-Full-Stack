import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

import { User } from '@/database/entities/user.entity';

@Entity({ name: 'files' })
export class StoredFile {
  @PrimaryColumn({
    type: 'varchar',
    length: 20,
    default: () => "skillbridge_next_id('FIL', 'skillbridge_file_seq'::regclass)",
  })
  id!: string;

  @Column({ name: 'owner_id', type: 'varchar', length: 20 })
  ownerId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'owner_id' })
  owner?: User;

  @Column({ name: 'storage_key', type: 'varchar', length: 100, unique: true })
  storageKey!: string;

  @Column({ name: 'original_name', type: 'varchar', length: 255 })
  originalName!: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 100 })
  mimeType!: string;

  @Column({ name: 'size_bytes', type: 'integer' })
  sizeBytes!: number;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
