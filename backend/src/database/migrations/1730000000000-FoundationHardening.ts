import { MigrationInterface, QueryRunner } from 'typeorm';

export class FoundationHardening1730000000000 implements MigrationInterface {
  name = 'FoundationHardening1730000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "btree_gist"');

    // LPAD(value, 2) truncates 100 to "10", so the pad width must grow with the number.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION skillbridge_next_id(prefix text, sequence_name regclass)
      RETURNS varchar
      LANGUAGE sql
      VOLATILE
      AS $$
        SELECT prefix || '-' || LPAD(serial::text, GREATEST(2, LENGTH(serial::text)), '0')
        FROM nextval(sequence_name) AS serial
      $$;
    `);

    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN "first_failed_login_at" TIMESTAMPTZ,
        ADD COLUMN "token_version" integer NOT NULL DEFAULT 0,
        ADD CONSTRAINT "CK_users_role"
          CHECK ("role" IN ('STUDENT', 'CLIENT', 'MODERATOR', 'ADMIN')),
        ADD CONSTRAINT "CK_users_status"
          CHECK ("status" IN ('PENDING_EMAIL', 'PENDING_VERIFICATION', 'ACTIVE', 'REJECTED',
                              'SUSPENDED', 'ALUMNI', 'ARCHIVED', 'DELETED'));
    `);

    await queryRunner.query(`
      CREATE TABLE "policy_acceptances" (
        "user_id" varchar(20) NOT NULL,
        "policy" varchar(20) NOT NULL,
        "version" varchar(20) NOT NULL,
        "accepted_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_policy_acceptances" PRIMARY KEY ("user_id", "policy", "version"),
        CONSTRAINT "CK_policy_acceptances_policy" CHECK ("policy" IN ('TERMS', 'PRIVACY')),
        CONSTRAINT "FK_policy_acceptances_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      );
    `);

    await queryRunner.query(`
      CREATE SEQUENCE skillbridge_file_seq;
      CREATE TABLE "files" (
        "id" varchar(20) NOT NULL
          DEFAULT skillbridge_next_id('FIL', 'skillbridge_file_seq'::regclass),
        "owner_id" varchar(20) NOT NULL,
        "storage_key" varchar(100) NOT NULL,
        "original_name" varchar(255) NOT NULL,
        "mime_type" varchar(100) NOT NULL,
        "size_bytes" integer NOT NULL,
        "deleted_at" TIMESTAMPTZ,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_files_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_files_storage_key" UNIQUE ("storage_key"),
        CONSTRAINT "CK_files_size" CHECK ("size_bytes" > 0),
        CONSTRAINT "FK_files_owner"
          FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE
      );
      CREATE INDEX "idx_files_owner_id" ON "files" ("owner_id");
    `);

    await queryRunner.query(`
      ALTER TABLE "student_profiles" ADD COLUMN "graduation_date" date;
      CREATE INDEX "idx_student_profiles_university_id" ON "student_profiles" ("university_id");

      ALTER TABLE "verification_requests"
        ADD COLUMN "graduation_date" date,
        ADD COLUMN "document_file_id" varchar(20),
        DROP COLUMN "document_reference",
        ADD CONSTRAINT "CK_verification_requests_status"
          CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED')),
        ADD CONSTRAINT "FK_verification_requests_document"
          FOREIGN KEY ("document_file_id") REFERENCES "files"("id") ON DELETE SET NULL,
        ADD CONSTRAINT "EX_verification_requests_student_id"
          EXCLUDE USING gist (
            "university_id" WITH =,
            (LOWER("student_id_number")) WITH =,
            "user_id" WITH <>
          ) WHERE ("status" IN ('PENDING', 'APPROVED'));
      CREATE UNIQUE INDEX "uq_verification_requests_pending_user"
        ON "verification_requests" ("user_id") WHERE "status" = 'PENDING';
      CREATE INDEX "idx_verification_requests_user_id" ON "verification_requests" ("user_id");
      CREATE INDEX "idx_verification_requests_document_reviewed"
        ON "verification_requests" ("reviewed_at") WHERE "document_file_id" IS NOT NULL;

      CREATE INDEX "idx_refresh_tokens_family_id" ON "refresh_tokens" ("family_id");
      CREATE INDEX "idx_emails_user_template_sent" ON "emails" ("user_id", "template", "sent_at");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "idx_emails_user_template_sent";
      DROP INDEX "idx_refresh_tokens_family_id";
      DROP INDEX "idx_verification_requests_document_reviewed";
      DROP INDEX "idx_verification_requests_user_id";
      DROP INDEX "uq_verification_requests_pending_user";
      ALTER TABLE "verification_requests"
        DROP CONSTRAINT "EX_verification_requests_student_id",
        DROP CONSTRAINT "FK_verification_requests_document",
        DROP CONSTRAINT "CK_verification_requests_status",
        DROP COLUMN "document_file_id",
        DROP COLUMN "graduation_date",
        ADD COLUMN "document_reference" varchar(255);
      DROP INDEX "idx_student_profiles_university_id";
      ALTER TABLE "student_profiles" DROP COLUMN "graduation_date";
      DROP TABLE "files";
      DROP SEQUENCE skillbridge_file_seq;
      DROP TABLE "policy_acceptances";
      ALTER TABLE "users"
        DROP CONSTRAINT "CK_users_status",
        DROP CONSTRAINT "CK_users_role",
        DROP COLUMN "token_version",
        DROP COLUMN "first_failed_login_at";
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION skillbridge_next_id(prefix text, sequence_name regclass)
      RETURNS varchar
      LANGUAGE sql
      VOLATILE
      AS $$
        SELECT prefix || '-' || LPAD(nextval(sequence_name)::text, 2, '0')
      $$;
    `);
    await queryRunner.query('DROP EXTENSION IF EXISTS "btree_gist"');
  }
}
