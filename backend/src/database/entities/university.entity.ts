import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

import { StudentProfile } from '@/database/entities/student-profile.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';

@Entity({ name: 'universities' })
export class University {
  @PrimaryColumn({
    type: 'varchar',
    length: 20,
    default: () => "skillbridge_next_id('UNI', 'skillbridge_university_seq'::regclass)",
  })
  id!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  domains!: string[];

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => StudentProfile, (profile) => profile.university)
  studentProfiles?: StudentProfile[];

  @OneToMany(() => VerificationRequest, (request) => request.university)
  verificationRequests?: VerificationRequest[];
}
