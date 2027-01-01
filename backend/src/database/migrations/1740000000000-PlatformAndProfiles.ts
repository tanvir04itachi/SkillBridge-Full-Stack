import { MigrationInterface, QueryRunner } from 'typeorm';

import { dropTables, serialId } from '@/database/migration-helpers';

const TABLES = {
  platform_settings: null,
  job_queue: 'queue',
  notifications: 'notification',
  notification_preferences: null,
  idempotency_keys: null,
  recovery_codes: null,
  user_blocks: null,
  skill_categories: 'skill_category',
  skills: 'skill',
  student_skills: null,
  skill_proposals: 'skill_proposal',
  skill_certificates: 'skill_certificate',
  skill_questions: 'skill_question',
  skill_attempts: 'skill_attempt',
  study_mode_windows: 'study_mode',
  alumni_access: null,
};

export class PlatformAndProfiles1740000000000 implements MigrationInterface {
  name = 'PlatformAndProfiles1740000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pg_trgm"');

    // Cursors carry milliseconds, so ordered columns must not store finer values.
    await queryRunner.query(`
      ALTER TABLE users
        ALTER COLUMN created_at TYPE timestamptz(3),
        ADD COLUMN totp_secret varchar(255),
        ADD COLUMN totp_enabled_at timestamptz,
        ADD COLUMN totp_last_step bigint NOT NULL DEFAULT 0,
        ADD COLUMN status_before_suspension varchar(30),
        ADD COLUMN anonymised_at timestamptz;
      ALTER TABLE audit_logs ALTER COLUMN created_at TYPE timestamptz(3);
      CREATE INDEX idx_audit_logs_created_at ON audit_logs (created_at DESC, id DESC);
      CREATE INDEX idx_audit_logs_actor_id ON audit_logs (actor_id);
      CREATE INDEX idx_users_created_at ON users (created_at DESC, id DESC);

      ALTER TABLE student_profiles
        ADD COLUMN withdrawn_contract_count integer NOT NULL DEFAULT 0,
        ADD COLUMN missed_deadline_count integer NOT NULL DEFAULT 0,
        ADD COLUMN contract_cap integer CHECK (contract_cap BETWEEN 1 AND 20),
        ADD COLUMN hidden_at timestamptz,
        ADD CONSTRAINT "CK_student_profiles_availability"
          CHECK (availability_status IN ('AVAILABLE', 'LIMITED', 'UNAVAILABLE'));
      ALTER TABLE client_profiles ADD COLUMN hidden_at timestamptz;
    `);

    await queryRunner.query(`
      CREATE FUNCTION skillbridge_refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION '% rows cannot be changed or deleted', TG_TABLE_NAME;
      END $$;
      CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION skillbridge_refuse_change();
    `);

    await queryRunner.query(`
      CREATE TABLE platform_settings (
        key varchar(60) PRIMARY KEY,
        value jsonb NOT NULL,
        updated_by_id varchar(20) REFERENCES users(id),
        updated_at timestamptz(3) NOT NULL DEFAULT now()
      );

      CREATE SEQUENCE skillbridge_queue_seq;
      CREATE TABLE job_queue (
        id ${serialId('QUE', 'queue')},
        type varchar(80) NOT NULL,
        payload jsonb NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DONE', 'DEAD')),
        run_at timestamptz NOT NULL DEFAULT now(),
        attempts integer NOT NULL DEFAULT 0,
        last_error text,
        finished_at timestamptz,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_job_queue_status_run_at ON job_queue (status, run_at);

      CREATE SEQUENCE skillbridge_notification_seq;
      CREATE TABLE notifications (
        id ${serialId('NTF', 'notification')},
        user_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type varchar(60) NOT NULL,
        data jsonb NOT NULL DEFAULT '{}',
        read_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_notifications_user_read ON notifications (user_id, read_at);
      CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at DESC, id DESC);

      CREATE TABLE notification_preferences (
        user_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category varchar(20) NOT NULL,
        in_app boolean NOT NULL,
        email boolean NOT NULL,
        PRIMARY KEY (user_id, category)
      );

      CREATE TABLE idempotency_keys (
        user_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key varchar(100) NOT NULL,
        operation varchar(200) NOT NULL,
        response jsonb,
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, key)
      );

      CREATE TABLE recovery_codes (
        user_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash varchar(64) NOT NULL,
        used_at timestamptz,
        PRIMARY KEY (user_id, code_hash)
      );

      CREATE TABLE user_blocks (
        blocker_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        blocked_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        PRIMARY KEY (blocker_id, blocked_id),
        CHECK (blocker_id <> blocked_id)
      );
      CREATE INDEX idx_user_blocks_blocked_id ON user_blocks (blocked_id);
    `);

    await queryRunner.query(`
      CREATE SEQUENCE skillbridge_skill_category_seq;
      CREATE TABLE skill_categories (
        id ${serialId('CAT', 'skill_category')},
        name varchar(80) NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_skill_categories_name ON skill_categories (LOWER(name));

      CREATE SEQUENCE skillbridge_skill_seq;
      CREATE TABLE skills (
        id ${serialId('SKL', 'skill')},
        category_id varchar(20) NOT NULL REFERENCES skill_categories(id),
        name varchar(80) NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_skills_name ON skills (LOWER(name));
      CREATE INDEX idx_skills_category_id ON skills (category_id);

      CREATE TABLE student_skills (
        student_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        skill_id varchar(20) NOT NULL REFERENCES skills(id),
        level varchar(20) NOT NULL CHECK (level IN ('BEGINNER', 'INTERMEDIATE', 'ADVANCED')),
        evidence_source varchar(20) NOT NULL DEFAULT 'SELF_DECLARED' CHECK (evidence_source IN
          ('SELF_DECLARED', 'QUIZ_ASSESSED', 'CERTIFICATE_BACKED', 'CONTRACT_PROVEN')),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        PRIMARY KEY (student_id, skill_id)
      );
      CREATE INDEX idx_student_skills_skill_id ON student_skills (skill_id);

      CREATE SEQUENCE skillbridge_skill_proposal_seq;
      CREATE TABLE skill_proposals (
        id ${serialId('SKP', 'skill_proposal')},
        student_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category_id varchar(20) NOT NULL REFERENCES skill_categories(id),
        name varchar(80) NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        rejection_reason varchar(500),
        reviewed_by_id varchar(20) REFERENCES users(id),
        reviewed_at timestamptz,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_skill_proposals_pending ON skill_proposals (student_id, LOWER(name))
        WHERE status = 'PENDING';
      CREATE INDEX idx_skill_proposals_status ON skill_proposals (status, created_at);

      CREATE SEQUENCE skillbridge_skill_certificate_seq;
      CREATE TABLE skill_certificates (
        id ${serialId('CRT', 'skill_certificate')},
        student_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        skill_id varchar(20) NOT NULL REFERENCES skills(id),
        file_id varchar(20) NOT NULL REFERENCES files(id),
        status varchar(10) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        rejection_reason varchar(500),
        reviewed_by_id varchar(20) REFERENCES users(id),
        reviewed_at timestamptz,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_skill_certificates_pending ON skill_certificates (student_id, skill_id)
        WHERE status = 'PENDING';
      CREATE INDEX idx_skill_certificates_status ON skill_certificates (status, created_at);
      CREATE INDEX idx_skill_certificates_file_id ON skill_certificates (file_id);

      CREATE SEQUENCE skillbridge_skill_question_seq;
      CREATE TABLE skill_questions (
        id ${serialId('QST', 'skill_question')},
        skill_id varchar(20) NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
        question varchar(500) NOT NULL,
        options jsonb NOT NULL CHECK (jsonb_array_length(options) BETWEEN 2 AND 6),
        correct_option integer NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        CHECK (correct_option >= 0 AND correct_option < jsonb_array_length(options))
      );
      CREATE INDEX idx_skill_questions_skill_id ON skill_questions (skill_id);

      CREATE SEQUENCE skillbridge_skill_attempt_seq;
      CREATE TABLE skill_attempts (
        id ${serialId('ATT', 'skill_attempt')},
        student_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        skill_id varchar(20) NOT NULL REFERENCES skills(id),
        question_ids jsonb NOT NULL,
        score integer CHECK (score BETWEEN 0 AND 100),
        started_at timestamptz(3) NOT NULL,
        expires_at timestamptz(3) NOT NULL,
        submitted_at timestamptz(3)
      );
      CREATE INDEX idx_skill_attempts_student_skill
        ON skill_attempts (student_id, skill_id, started_at DESC);

      CREATE SEQUENCE skillbridge_study_mode_seq;
      CREATE TABLE study_mode_windows (
        id ${serialId('STM', 'study_mode')},
        student_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        starts_on date NOT NULL,
        ends_on date NOT NULL,
        ended_at timestamptz,
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        CHECK (ends_on >= starts_on AND ends_on - starts_on < 60)
      );
      CREATE UNIQUE INDEX uq_study_mode_open ON study_mode_windows (student_id)
        WHERE ended_at IS NULL;

      CREATE TABLE alumni_access (
        user_id varchar(20) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        activated_at timestamptz NOT NULL,
        expires_at timestamptz NOT NULL,
        expiry_notice_at timestamptz
      );
      CREATE INDEX idx_alumni_access_expires_at ON alumni_access (expires_at);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await dropTables(queryRunner, TABLES);
    await queryRunner.query(`
      DROP TRIGGER audit_logs_immutable ON audit_logs;
      DROP FUNCTION skillbridge_refuse_change();
      ALTER TABLE client_profiles DROP COLUMN hidden_at;
      ALTER TABLE student_profiles
        DROP CONSTRAINT "CK_student_profiles_availability",
        DROP COLUMN hidden_at, DROP COLUMN contract_cap,
        DROP COLUMN missed_deadline_count, DROP COLUMN withdrawn_contract_count;
      DROP INDEX idx_users_created_at;
      DROP INDEX idx_audit_logs_actor_id;
      DROP INDEX idx_audit_logs_created_at;
      ALTER TABLE audit_logs ALTER COLUMN created_at TYPE timestamptz;
      ALTER TABLE users
        DROP COLUMN anonymised_at, DROP COLUMN status_before_suspension, DROP COLUMN totp_last_step,
        DROP COLUMN totp_enabled_at, DROP COLUMN totp_secret,
        ALTER COLUMN created_at TYPE timestamptz;
    `);
  }
}
