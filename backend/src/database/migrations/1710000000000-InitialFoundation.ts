import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialFoundation1710000000000 implements MigrationInterface {
  name = 'InitialFoundation1710000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "citext"');

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" varchar(320) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "full_name" varchar(160) NOT NULL,
        "role" varchar(20) NOT NULL,
        "status" varchar(30) NOT NULL,
        "organization_name" varchar(200),
        "email_confirmed_at" TIMESTAMPTZ,
        "verified_at" TIMESTAMPTZ,
        "failed_login_count" integer NOT NULL DEFAULT 0,
        "locked_until" TIMESTAMPTZ,
        "email_confirmation_token_hash" varchar(128),
        "email_confirmation_expires_at" TIMESTAMPTZ,
        "password_reset_token_hash" varchar(128),
        "password_reset_expires_at" TIMESTAMPTZ,
        "last_login_at" TIMESTAMPTZ,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMPTZ,
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      'CREATE UNIQUE INDEX "uq_users_email_lower" ON "users" (LOWER("email"))',
    );

    await queryRunner.query(`
      CREATE TABLE "refresh_tokens" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "token_hash" varchar(255) NOT NULL,
        "family_id" uuid NOT NULL,
        "expires_at" TIMESTAMPTZ NOT NULL,
        "revoked_at" TIMESTAMPTZ,
        "replaced_by_token_id" uuid,
        "user_agent" varchar(500),
        "ip_address" varchar(64),
        "last_used_at" TIMESTAMPTZ,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_refresh_tokens_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_refresh_tokens_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "idx_refresh_tokens_user_id" ON "refresh_tokens" ("user_id")',
    );

    await queryRunner.query(`
      CREATE TABLE "universities" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(200) NOT NULL,
        "domains" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_universities_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "student_profiles" (
        "user_id" uuid NOT NULL,
        "university_id" uuid,
        "programme" varchar(160),
        "batch" varchar(40),
        "biography" varchar(1000),
        "portfolio_url" varchar(500),
        "availability_status" varchar(30) NOT NULL DEFAULT 'AVAILABLE',
        "rating_average" numeric(3,2) NOT NULL DEFAULT 0,
        "rating_count" integer NOT NULL DEFAULT 0,
        "completed_contract_count" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_student_profiles_user_id" PRIMARY KEY ("user_id"),
        CONSTRAINT "FK_student_profiles_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_student_profiles_university" FOREIGN KEY ("university_id") REFERENCES "universities"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "client_profiles" (
        "user_id" uuid NOT NULL,
        "organization_name" varchar(200) NOT NULL,
        "organization_type" varchar(80),
        "website" varchar(500),
        "contact_person" varchar(160),
        "biography" varchar(1000),
        "rating_average" numeric(3,2) NOT NULL DEFAULT 0,
        "rating_count" integer NOT NULL DEFAULT 0,
        "completed_contract_count" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_client_profiles_user_id" PRIMARY KEY ("user_id"),
        CONSTRAINT "FK_client_profiles_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "verification_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "university_id" uuid NOT NULL,
        "student_id_number" varchar(100) NOT NULL,
        "document_reference" varchar(255),
        "domain_match" boolean NOT NULL DEFAULT false,
        "status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "rejection_reason" varchar(1000),
        "reviewed_by_id" uuid,
        "attempt_number" integer NOT NULL DEFAULT 1,
        "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "reviewed_at" TIMESTAMPTZ,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_verification_requests_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_verification_requests_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_verification_requests_university" FOREIGN KEY ("university_id") REFERENCES "universities"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_verification_requests_reviewer" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "idx_verification_requests_status_submitted" ON "verification_requests" ("status", "submitted_at")',
    );

    await queryRunner.query(`
      CREATE TABLE "emails" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid,
        "recipient_email" varchar(320) NOT NULL,
        "subject" varchar(200) NOT NULL,
        "template" varchar(100) NOT NULL,
        "body" text NOT NULL,
        "sent_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_emails_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_emails_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query('CREATE INDEX "idx_emails_created_at" ON "emails" ("created_at")');

    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "actor_id" uuid,
        "action" varchar(100) NOT NULL,
        "entity_type" varchar(100) NOT NULL,
        "entity_id" varchar(100) NOT NULL,
        "before_values" jsonb,
        "after_values" jsonb,
        "ip_address" varchar(64),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_logs_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "idx_audit_logs_entity" ON "audit_logs" ("entity_type", "entity_id", "created_at")',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "audit_logs"');
    await queryRunner.query('DROP TABLE IF EXISTS "emails"');
    await queryRunner.query('DROP TABLE IF EXISTS "verification_requests"');
    await queryRunner.query('DROP TABLE IF EXISTS "client_profiles"');
    await queryRunner.query('DROP TABLE IF EXISTS "student_profiles"');
    await queryRunner.query('DROP TABLE IF EXISTS "universities"');
    await queryRunner.query('DROP TABLE IF EXISTS "refresh_tokens"');
    await queryRunner.query('DROP INDEX IF EXISTS "uq_users_email_lower"');
    await queryRunner.query('DROP TABLE IF EXISTS "users"');
  }
}
