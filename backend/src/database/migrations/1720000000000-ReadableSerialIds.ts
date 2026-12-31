import { MigrationInterface, QueryRunner } from 'typeorm';

export class ReadableSerialIds1720000000000 implements MigrationInterface {
  name = 'ReadableSerialIds1720000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "refresh_tokens" DROP CONSTRAINT "FK_refresh_tokens_user";
      ALTER TABLE "student_profiles" DROP CONSTRAINT "FK_student_profiles_user";
      ALTER TABLE "student_profiles" DROP CONSTRAINT "FK_student_profiles_university";
      ALTER TABLE "client_profiles" DROP CONSTRAINT "FK_client_profiles_user";
      ALTER TABLE "verification_requests" DROP CONSTRAINT "FK_verification_requests_user";
      ALTER TABLE "verification_requests" DROP CONSTRAINT "FK_verification_requests_university";
      ALTER TABLE "verification_requests" DROP CONSTRAINT "FK_verification_requests_reviewer";
      ALTER TABLE "emails" DROP CONSTRAINT "FK_emails_user";
      ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_audit_logs_actor";
    `);

    await queryRunner.query(`
      CREATE TEMP TABLE user_id_map ON COMMIT DROP AS
      SELECT id AS old_id,
             CASE role
               WHEN 'STUDENT' THEN 'STU'
               WHEN 'CLIENT' THEN 'CLI'
               WHEN 'MODERATOR' THEN 'MOD'
               WHEN 'ADMIN' THEN 'ADM'
               ELSE 'USR'
             END || '-' || LPAD(
               ROW_NUMBER() OVER (PARTITION BY role ORDER BY created_at, id)::text,
               2,
               '0'
             ) AS new_id
      FROM "users";

      CREATE TEMP TABLE university_id_map ON COMMIT DROP AS
      SELECT id AS old_id,
             'UNI-' || LPAD(ROW_NUMBER() OVER (ORDER BY created_at, id)::text, 2, '0') AS new_id
      FROM "universities";

      CREATE TEMP TABLE session_id_map ON COMMIT DROP AS
      SELECT id AS old_id,
             'SES-' || LPAD(ROW_NUMBER() OVER (ORDER BY created_at, id)::text, 2, '0') AS new_id
      FROM "refresh_tokens";

      CREATE TEMP TABLE family_id_map ON COMMIT DROP AS
      SELECT family_id AS old_id,
             'FAM-' || LPAD(ROW_NUMBER() OVER (ORDER BY MIN(created_at), family_id)::text, 2, '0') AS new_id
      FROM "refresh_tokens"
      GROUP BY family_id;

      CREATE TEMP TABLE verification_id_map ON COMMIT DROP AS
      SELECT id AS old_id,
             'VER-' || LPAD(ROW_NUMBER() OVER (ORDER BY created_at, id)::text, 2, '0') AS new_id
      FROM "verification_requests";

      CREATE TEMP TABLE email_id_map ON COMMIT DROP AS
      SELECT id AS old_id,
             'EML-' || LPAD(ROW_NUMBER() OVER (ORDER BY created_at, id)::text, 2, '0') AS new_id
      FROM "emails";

      CREATE TEMP TABLE audit_id_map ON COMMIT DROP AS
      SELECT id AS old_id,
             'AUD-' || LPAD(ROW_NUMBER() OVER (ORDER BY created_at, id)::text, 2, '0') AS new_id
      FROM "audit_logs";
    `);

    await queryRunner.query(`
      ALTER TABLE "users" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "users" ALTER COLUMN "id" TYPE varchar(50) USING "id"::text;
      ALTER TABLE "universities" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "universities" ALTER COLUMN "id" TYPE varchar(50) USING "id"::text;

      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" TYPE varchar(50) USING "id"::text;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "user_id" TYPE varchar(50) USING "user_id"::text;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "family_id" TYPE varchar(50) USING "family_id"::text;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "replaced_by_token_id" TYPE varchar(50) USING "replaced_by_token_id"::text;

      ALTER TABLE "student_profiles" ALTER COLUMN "user_id" TYPE varchar(50) USING "user_id"::text;
      ALTER TABLE "student_profiles" ALTER COLUMN "university_id" TYPE varchar(50) USING "university_id"::text;
      ALTER TABLE "client_profiles" ALTER COLUMN "user_id" TYPE varchar(50) USING "user_id"::text;

      ALTER TABLE "verification_requests" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "verification_requests" ALTER COLUMN "id" TYPE varchar(50) USING "id"::text;
      ALTER TABLE "verification_requests" ALTER COLUMN "user_id" TYPE varchar(50) USING "user_id"::text;
      ALTER TABLE "verification_requests" ALTER COLUMN "university_id" TYPE varchar(50) USING "university_id"::text;
      ALTER TABLE "verification_requests" ALTER COLUMN "reviewed_by_id" TYPE varchar(50) USING "reviewed_by_id"::text;

      ALTER TABLE "emails" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "emails" ALTER COLUMN "id" TYPE varchar(50) USING "id"::text;
      ALTER TABLE "emails" ALTER COLUMN "user_id" TYPE varchar(50) USING "user_id"::text;

      ALTER TABLE "audit_logs" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "audit_logs" ALTER COLUMN "id" TYPE varchar(50) USING "id"::text;
      ALTER TABLE "audit_logs" ALTER COLUMN "actor_id" TYPE varchar(50) USING "actor_id"::text;
    `);

    await queryRunner.query(`
      UPDATE "users" target SET "id" = map.new_id
      FROM user_id_map map WHERE target."id" = map.old_id::text;
      UPDATE "universities" target SET "id" = map.new_id
      FROM university_id_map map WHERE target."id" = map.old_id::text;

      UPDATE "refresh_tokens" target SET "id" = map.new_id
      FROM session_id_map map WHERE target."id" = map.old_id::text;
      UPDATE "refresh_tokens" target SET "user_id" = map.new_id
      FROM user_id_map map WHERE target."user_id" = map.old_id::text;
      UPDATE "refresh_tokens" target SET "family_id" = map.new_id
      FROM family_id_map map WHERE target."family_id" = map.old_id::text;
      UPDATE "refresh_tokens" target SET "replaced_by_token_id" = map.new_id
      FROM session_id_map map WHERE target."replaced_by_token_id" = map.old_id::text;

      UPDATE "student_profiles" target SET "user_id" = map.new_id
      FROM user_id_map map WHERE target."user_id" = map.old_id::text;
      UPDATE "student_profiles" target SET "university_id" = map.new_id
      FROM university_id_map map WHERE target."university_id" = map.old_id::text;
      UPDATE "client_profiles" target SET "user_id" = map.new_id
      FROM user_id_map map WHERE target."user_id" = map.old_id::text;

      UPDATE "verification_requests" target SET "id" = map.new_id
      FROM verification_id_map map WHERE target."id" = map.old_id::text;
      UPDATE "verification_requests" target SET "user_id" = map.new_id
      FROM user_id_map map WHERE target."user_id" = map.old_id::text;
      UPDATE "verification_requests" target SET "university_id" = map.new_id
      FROM university_id_map map WHERE target."university_id" = map.old_id::text;
      UPDATE "verification_requests" target SET "reviewed_by_id" = map.new_id
      FROM user_id_map map WHERE target."reviewed_by_id" = map.old_id::text;

      UPDATE "emails" target SET "id" = map.new_id
      FROM email_id_map map WHERE target."id" = map.old_id::text;
      UPDATE "emails" target SET "user_id" = map.new_id
      FROM user_id_map map WHERE target."user_id" = map.old_id::text;

      UPDATE "audit_logs" target SET "id" = map.new_id
      FROM audit_id_map map WHERE target."id" = map.old_id::text;
      UPDATE "audit_logs" target SET "actor_id" = map.new_id
      FROM user_id_map map WHERE target."actor_id" = map.old_id::text;
      UPDATE "audit_logs" target SET "entity_id" = map.new_id
      FROM user_id_map map WHERE target."entity_id" = map.old_id::text;
      UPDATE "audit_logs" target SET "entity_id" = map.new_id
      FROM university_id_map map WHERE target."entity_id" = map.old_id::text;
      UPDATE "audit_logs" target SET "entity_id" = map.new_id
      FROM session_id_map map WHERE target."entity_id" = map.old_id::text;
      UPDATE "audit_logs" target SET "entity_id" = map.new_id
      FROM verification_id_map map WHERE target."entity_id" = map.old_id::text;
      UPDATE "audit_logs" target SET "entity_id" = map.new_id
      FROM email_id_map map WHERE target."entity_id" = map.old_id::text;

      ALTER TABLE "users" ALTER COLUMN "id" TYPE varchar(20);
      ALTER TABLE "universities" ALTER COLUMN "id" TYPE varchar(20);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" TYPE varchar(20);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "user_id" TYPE varchar(20);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "family_id" TYPE varchar(20);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "replaced_by_token_id" TYPE varchar(20);
      ALTER TABLE "student_profiles" ALTER COLUMN "user_id" TYPE varchar(20);
      ALTER TABLE "student_profiles" ALTER COLUMN "university_id" TYPE varchar(20);
      ALTER TABLE "client_profiles" ALTER COLUMN "user_id" TYPE varchar(20);
      ALTER TABLE "verification_requests" ALTER COLUMN "id" TYPE varchar(20);
      ALTER TABLE "verification_requests" ALTER COLUMN "user_id" TYPE varchar(20);
      ALTER TABLE "verification_requests" ALTER COLUMN "university_id" TYPE varchar(20);
      ALTER TABLE "verification_requests" ALTER COLUMN "reviewed_by_id" TYPE varchar(20);
      ALTER TABLE "emails" ALTER COLUMN "id" TYPE varchar(20);
      ALTER TABLE "emails" ALTER COLUMN "user_id" TYPE varchar(20);
      ALTER TABLE "audit_logs" ALTER COLUMN "id" TYPE varchar(20);
      ALTER TABLE "audit_logs" ALTER COLUMN "actor_id" TYPE varchar(20);
    `);

    await queryRunner.query(`
      CREATE SEQUENCE skillbridge_user_student_seq;
      CREATE SEQUENCE skillbridge_user_client_seq;
      CREATE SEQUENCE skillbridge_user_moderator_seq;
      CREATE SEQUENCE skillbridge_user_admin_seq;
      CREATE SEQUENCE skillbridge_university_seq;
      CREATE SEQUENCE skillbridge_session_seq;
      CREATE SEQUENCE skillbridge_session_family_seq;
      CREATE SEQUENCE skillbridge_verification_seq;
      CREATE SEQUENCE skillbridge_email_seq;
      CREATE SEQUENCE skillbridge_audit_log_seq;

      SELECT setval('skillbridge_user_student_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "users" WHERE role = 'STUDENT';
      SELECT setval('skillbridge_user_client_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "users" WHERE role = 'CLIENT';
      SELECT setval('skillbridge_user_moderator_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "users" WHERE role = 'MODERATOR';
      SELECT setval('skillbridge_user_admin_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "users" WHERE role = 'ADMIN';
      SELECT setval('skillbridge_university_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "universities";
      SELECT setval('skillbridge_session_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "refresh_tokens";
      SELECT setval('skillbridge_session_family_seq', GREATEST(COUNT(DISTINCT family_id), 1), COUNT(DISTINCT family_id) > 0) FROM "refresh_tokens";
      SELECT setval('skillbridge_verification_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "verification_requests";
      SELECT setval('skillbridge_email_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "emails";
      SELECT setval('skillbridge_audit_log_seq', GREATEST(COUNT(*), 1), COUNT(*) > 0) FROM "audit_logs";

      CREATE FUNCTION skillbridge_next_id(prefix text, sequence_name regclass)
      RETURNS varchar
      LANGUAGE sql
      VOLATILE
      AS $$
        SELECT prefix || '-' || LPAD(nextval(sequence_name)::text, 2, '0')
      $$;

      CREATE FUNCTION skillbridge_set_user_id()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF NEW.id IS NULL OR NEW.id = 'AUTO' THEN
          IF NEW.role = 'STUDENT' THEN
            NEW.id := skillbridge_next_id('STU', 'skillbridge_user_student_seq'::regclass);
          ELSIF NEW.role = 'CLIENT' THEN
            NEW.id := skillbridge_next_id('CLI', 'skillbridge_user_client_seq'::regclass);
          ELSIF NEW.role = 'MODERATOR' THEN
            NEW.id := skillbridge_next_id('MOD', 'skillbridge_user_moderator_seq'::regclass);
          ELSIF NEW.role = 'ADMIN' THEN
            NEW.id := skillbridge_next_id('ADM', 'skillbridge_user_admin_seq'::regclass);
          ELSE
            RAISE EXCEPTION 'Unsupported user role: %', NEW.role;
          END IF;
        END IF;
        RETURN NEW;
      END
      $$;

      CREATE FUNCTION skillbridge_set_session_family_id()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF NEW.family_id IS NULL OR NEW.family_id = 'AUTO' THEN
          NEW.family_id := skillbridge_next_id('FAM', 'skillbridge_session_family_seq'::regclass);
        END IF;
        RETURN NEW;
      END
      $$;

      ALTER TABLE "users" ALTER COLUMN "id" SET DEFAULT 'AUTO';
      ALTER TABLE "universities" ALTER COLUMN "id" SET DEFAULT skillbridge_next_id('UNI', 'skillbridge_university_seq'::regclass);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" SET DEFAULT skillbridge_next_id('SES', 'skillbridge_session_seq'::regclass);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "family_id" SET DEFAULT 'AUTO';
      ALTER TABLE "verification_requests" ALTER COLUMN "id" SET DEFAULT skillbridge_next_id('VER', 'skillbridge_verification_seq'::regclass);
      ALTER TABLE "emails" ALTER COLUMN "id" SET DEFAULT skillbridge_next_id('EML', 'skillbridge_email_seq'::regclass);
      ALTER TABLE "audit_logs" ALTER COLUMN "id" SET DEFAULT skillbridge_next_id('AUD', 'skillbridge_audit_log_seq'::regclass);

      CREATE TRIGGER trg_skillbridge_user_id
      BEFORE INSERT ON "users"
      FOR EACH ROW EXECUTE FUNCTION skillbridge_set_user_id();

      CREATE TRIGGER trg_skillbridge_session_family_id
      BEFORE INSERT ON "refresh_tokens"
      FOR EACH ROW EXECUTE FUNCTION skillbridge_set_session_family_id();

      ALTER TABLE "users" ADD CONSTRAINT "CK_users_role_id_prefix" CHECK (
        (role = 'STUDENT' AND id ~ '^STU-[0-9]+$') OR
        (role = 'CLIENT' AND id ~ '^CLI-[0-9]+$') OR
        (role = 'MODERATOR' AND id ~ '^MOD-[0-9]+$') OR
        (role = 'ADMIN' AND id ~ '^ADM-[0-9]+$')
      );
      ALTER TABLE "universities" ADD CONSTRAINT "CK_universities_id_prefix" CHECK (id ~ '^UNI-[0-9]+$');
      ALTER TABLE "refresh_tokens" ADD CONSTRAINT "CK_refresh_tokens_id_prefix" CHECK (id ~ '^SES-[0-9]+$');
      ALTER TABLE "refresh_tokens" ADD CONSTRAINT "CK_refresh_tokens_family_id_prefix" CHECK (family_id ~ '^FAM-[0-9]+$');
      ALTER TABLE "verification_requests" ADD CONSTRAINT "CK_verification_requests_id_prefix" CHECK (id ~ '^VER-[0-9]+$');
      ALTER TABLE "emails" ADD CONSTRAINT "CK_emails_id_prefix" CHECK (id ~ '^EML-[0-9]+$');
      ALTER TABLE "audit_logs" ADD CONSTRAINT "CK_audit_logs_id_prefix" CHECK (id ~ '^AUD-[0-9]+$');
    `);

    await this.addForeignKeys(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "refresh_tokens" DROP CONSTRAINT "FK_refresh_tokens_user";
      ALTER TABLE "student_profiles" DROP CONSTRAINT "FK_student_profiles_user";
      ALTER TABLE "student_profiles" DROP CONSTRAINT "FK_student_profiles_university";
      ALTER TABLE "client_profiles" DROP CONSTRAINT "FK_client_profiles_user";
      ALTER TABLE "verification_requests" DROP CONSTRAINT "FK_verification_requests_user";
      ALTER TABLE "verification_requests" DROP CONSTRAINT "FK_verification_requests_university";
      ALTER TABLE "verification_requests" DROP CONSTRAINT "FK_verification_requests_reviewer";
      ALTER TABLE "emails" DROP CONSTRAINT "FK_emails_user";
      ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_audit_logs_actor";

      ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "CK_users_role_id_prefix";
      ALTER TABLE "universities" DROP CONSTRAINT IF EXISTS "CK_universities_id_prefix";
      ALTER TABLE "refresh_tokens" DROP CONSTRAINT IF EXISTS "CK_refresh_tokens_id_prefix";
      ALTER TABLE "refresh_tokens" DROP CONSTRAINT IF EXISTS "CK_refresh_tokens_family_id_prefix";
      ALTER TABLE "verification_requests" DROP CONSTRAINT IF EXISTS "CK_verification_requests_id_prefix";
      ALTER TABLE "emails" DROP CONSTRAINT IF EXISTS "CK_emails_id_prefix";
      ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "CK_audit_logs_id_prefix";

      DROP TRIGGER trg_skillbridge_user_id ON "users";
      DROP TRIGGER trg_skillbridge_session_family_id ON "refresh_tokens";

      ALTER TABLE "users" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "universities" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "family_id" DROP DEFAULT;
      ALTER TABLE "verification_requests" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "emails" ALTER COLUMN "id" DROP DEFAULT;
      ALTER TABLE "audit_logs" ALTER COLUMN "id" DROP DEFAULT;

      ALTER TABLE "users" ALTER COLUMN "id" TYPE varchar(50);
      ALTER TABLE "universities" ALTER COLUMN "id" TYPE varchar(50);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" TYPE varchar(50);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "user_id" TYPE varchar(50);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "family_id" TYPE varchar(50);
      ALTER TABLE "refresh_tokens" ALTER COLUMN "replaced_by_token_id" TYPE varchar(50);
      ALTER TABLE "student_profiles" ALTER COLUMN "user_id" TYPE varchar(50);
      ALTER TABLE "student_profiles" ALTER COLUMN "university_id" TYPE varchar(50);
      ALTER TABLE "client_profiles" ALTER COLUMN "user_id" TYPE varchar(50);
      ALTER TABLE "verification_requests" ALTER COLUMN "id" TYPE varchar(50);
      ALTER TABLE "verification_requests" ALTER COLUMN "user_id" TYPE varchar(50);
      ALTER TABLE "verification_requests" ALTER COLUMN "university_id" TYPE varchar(50);
      ALTER TABLE "verification_requests" ALTER COLUMN "reviewed_by_id" TYPE varchar(50);
      ALTER TABLE "emails" ALTER COLUMN "id" TYPE varchar(50);
      ALTER TABLE "emails" ALTER COLUMN "user_id" TYPE varchar(50);
      ALTER TABLE "audit_logs" ALTER COLUMN "id" TYPE varchar(50);
      ALTER TABLE "audit_logs" ALTER COLUMN "actor_id" TYPE varchar(50);
    `);

    await queryRunner.query(`
      CREATE TEMP TABLE user_id_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM "users";
      CREATE TEMP TABLE university_id_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM "universities";
      CREATE TEMP TABLE session_id_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM "refresh_tokens";
      CREATE TEMP TABLE family_id_map ON COMMIT DROP AS SELECT family_id AS old_id, gen_random_uuid() AS new_id FROM "refresh_tokens" GROUP BY family_id;
      CREATE TEMP TABLE verification_id_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM "verification_requests";
      CREATE TEMP TABLE email_id_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM "emails";
      CREATE TEMP TABLE audit_id_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM "audit_logs";

      UPDATE "users" target SET id = map.new_id::text FROM user_id_map map WHERE target.id = map.old_id;
      UPDATE "universities" target SET id = map.new_id::text FROM university_id_map map WHERE target.id = map.old_id;
      UPDATE "refresh_tokens" target SET id = map.new_id::text FROM session_id_map map WHERE target.id = map.old_id;
      UPDATE "refresh_tokens" target SET user_id = map.new_id::text FROM user_id_map map WHERE target.user_id = map.old_id;
      UPDATE "refresh_tokens" target SET family_id = map.new_id::text FROM family_id_map map WHERE target.family_id = map.old_id;
      UPDATE "refresh_tokens" target SET replaced_by_token_id = map.new_id::text FROM session_id_map map WHERE target.replaced_by_token_id = map.old_id;
      UPDATE "student_profiles" target SET user_id = map.new_id::text FROM user_id_map map WHERE target.user_id = map.old_id;
      UPDATE "student_profiles" target SET university_id = map.new_id::text FROM university_id_map map WHERE target.university_id = map.old_id;
      UPDATE "client_profiles" target SET user_id = map.new_id::text FROM user_id_map map WHERE target.user_id = map.old_id;
      UPDATE "verification_requests" target SET id = map.new_id::text FROM verification_id_map map WHERE target.id = map.old_id;
      UPDATE "verification_requests" target SET user_id = map.new_id::text FROM user_id_map map WHERE target.user_id = map.old_id;
      UPDATE "verification_requests" target SET university_id = map.new_id::text FROM university_id_map map WHERE target.university_id = map.old_id;
      UPDATE "verification_requests" target SET reviewed_by_id = map.new_id::text FROM user_id_map map WHERE target.reviewed_by_id = map.old_id;
      UPDATE "emails" target SET id = map.new_id::text FROM email_id_map map WHERE target.id = map.old_id;
      UPDATE "emails" target SET user_id = map.new_id::text FROM user_id_map map WHERE target.user_id = map.old_id;
      UPDATE "audit_logs" target SET id = map.new_id::text FROM audit_id_map map WHERE target.id = map.old_id;
      UPDATE "audit_logs" target SET actor_id = map.new_id::text FROM user_id_map map WHERE target.actor_id = map.old_id;
      UPDATE "audit_logs" target SET entity_id = map.new_id::text FROM user_id_map map WHERE target.entity_id = map.old_id;
      UPDATE "audit_logs" target SET entity_id = map.new_id::text FROM university_id_map map WHERE target.entity_id = map.old_id;
      UPDATE "audit_logs" target SET entity_id = map.new_id::text FROM session_id_map map WHERE target.entity_id = map.old_id;
      UPDATE "audit_logs" target SET entity_id = map.new_id::text FROM verification_id_map map WHERE target.entity_id = map.old_id;
      UPDATE "audit_logs" target SET entity_id = map.new_id::text FROM email_id_map map WHERE target.entity_id = map.old_id;
    `);

    await queryRunner.query(`
      ALTER TABLE "users" ALTER COLUMN "id" TYPE uuid USING "id"::uuid;
      ALTER TABLE "universities" ALTER COLUMN "id" TYPE uuid USING "id"::uuid;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" TYPE uuid USING "id"::uuid;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "family_id" TYPE uuid USING "family_id"::uuid;
      ALTER TABLE "refresh_tokens" ALTER COLUMN "replaced_by_token_id" TYPE uuid USING "replaced_by_token_id"::uuid;
      ALTER TABLE "student_profiles" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
      ALTER TABLE "student_profiles" ALTER COLUMN "university_id" TYPE uuid USING "university_id"::uuid;
      ALTER TABLE "client_profiles" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
      ALTER TABLE "verification_requests" ALTER COLUMN "id" TYPE uuid USING "id"::uuid;
      ALTER TABLE "verification_requests" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
      ALTER TABLE "verification_requests" ALTER COLUMN "university_id" TYPE uuid USING "university_id"::uuid;
      ALTER TABLE "verification_requests" ALTER COLUMN "reviewed_by_id" TYPE uuid USING "reviewed_by_id"::uuid;
      ALTER TABLE "emails" ALTER COLUMN "id" TYPE uuid USING "id"::uuid;
      ALTER TABLE "emails" ALTER COLUMN "user_id" TYPE uuid USING "user_id"::uuid;
      ALTER TABLE "audit_logs" ALTER COLUMN "id" TYPE uuid USING "id"::uuid;
      ALTER TABLE "audit_logs" ALTER COLUMN "actor_id" TYPE uuid USING "actor_id"::uuid;

      ALTER TABLE "users" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
      ALTER TABLE "universities" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
      ALTER TABLE "refresh_tokens" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
      ALTER TABLE "verification_requests" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
      ALTER TABLE "emails" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
      ALTER TABLE "audit_logs" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
    `);

    await this.addForeignKeys(queryRunner);

    await queryRunner.query(`
      DROP FUNCTION skillbridge_set_user_id();
      DROP FUNCTION skillbridge_set_session_family_id();
      DROP FUNCTION skillbridge_next_id(text, regclass);
      DROP SEQUENCE skillbridge_user_student_seq;
      DROP SEQUENCE skillbridge_user_client_seq;
      DROP SEQUENCE skillbridge_user_moderator_seq;
      DROP SEQUENCE skillbridge_user_admin_seq;
      DROP SEQUENCE skillbridge_university_seq;
      DROP SEQUENCE skillbridge_session_seq;
      DROP SEQUENCE skillbridge_session_family_seq;
      DROP SEQUENCE skillbridge_verification_seq;
      DROP SEQUENCE skillbridge_email_seq;
      DROP SEQUENCE skillbridge_audit_log_seq;
    `);
  }

  private async addForeignKeys(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "refresh_tokens" ADD CONSTRAINT "FK_refresh_tokens_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
      ALTER TABLE "student_profiles" ADD CONSTRAINT "FK_student_profiles_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
      ALTER TABLE "student_profiles" ADD CONSTRAINT "FK_student_profiles_university" FOREIGN KEY ("university_id") REFERENCES "universities"("id") ON DELETE SET NULL;
      ALTER TABLE "client_profiles" ADD CONSTRAINT "FK_client_profiles_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
      ALTER TABLE "verification_requests" ADD CONSTRAINT "FK_verification_requests_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
      ALTER TABLE "verification_requests" ADD CONSTRAINT "FK_verification_requests_university" FOREIGN KEY ("university_id") REFERENCES "universities"("id") ON DELETE RESTRICT;
      ALTER TABLE "verification_requests" ADD CONSTRAINT "FK_verification_requests_reviewer" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL;
      ALTER TABLE "emails" ADD CONSTRAINT "FK_emails_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL;
      ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_audit_logs_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL;
    `);
  }
}
