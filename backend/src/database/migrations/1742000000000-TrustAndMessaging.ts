import { MigrationInterface, QueryRunner } from 'typeorm';

import { dropTables, serialId } from '@/database/migration-helpers';

const TABLES = {
  reviews: 'review',
  disputes: 'dispute',
  dispute_messages: 'dispute_message',
  content_reports: 'content_report',
  conversations: 'conversation',
  conversation_participants: null,
  messages: 'message',
};

export class TrustAndMessaging1742000000000 implements MigrationInterface {
  name = 'TrustAndMessaging1742000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE SEQUENCE skillbridge_review_seq;
      CREATE TABLE reviews (
        id ${serialId('RVW', 'review')},
        contract_id varchar(20) NOT NULL REFERENCES contracts(id),
        reviewer_id varchar(20) NOT NULL REFERENCES users(id),
        reviewee_id varchar(20) NOT NULL REFERENCES users(id),
        rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment varchar(1000),
        response varchar(1000),
        published_at timestamptz(3),
        hidden_at timestamptz,
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        UNIQUE (contract_id, reviewer_id),
        CHECK (reviewer_id <> reviewee_id)
      );
      CREATE INDEX idx_reviews_reviewee ON reviews (reviewee_id, published_at DESC);
      CREATE INDEX idx_reviews_reviewer_id ON reviews (reviewer_id);
      CREATE INDEX idx_reviews_unpublished ON reviews (created_at) WHERE published_at IS NULL;

      CREATE SEQUENCE skillbridge_dispute_seq;
      CREATE TABLE disputes (
        id ${serialId('DSP', 'dispute')},
        contract_id varchar(20) NOT NULL UNIQUE REFERENCES contracts(id),
        raised_by_id varchar(20) REFERENCES users(id),
        reason varchar(30) NOT NULL,
        statement varchar(5000) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'OPEN'
          CHECK (status IN ('OPEN', 'AWAITING_DECISION', 'RESOLVED')),
        response_due_at timestamptz(3) NOT NULL,
        responded_at timestamptz(3),
        escalated_at timestamptz(3),
        outcome varchar(20) CHECK (outcome IN ('RELEASE_FULL', 'REFUND_FULL', 'SPLIT')),
        released_poisha bigint,
        refunded_poisha bigint,
        work_owner varchar(10) CHECK (work_owner IN ('CLIENT', 'STUDENT')),
        rationale varchar(5000),
        resolved_by_id varchar(20) REFERENCES users(id),
        resolved_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        CHECK ((status = 'RESOLVED')
          = (num_nulls(outcome, rationale, resolved_by_id, resolved_at) = 0))
      );
      CREATE INDEX idx_disputes_status_created ON disputes (status, created_at);

      CREATE SEQUENCE skillbridge_dispute_message_seq;
      CREATE TABLE dispute_messages (
        id ${serialId('DMG', 'dispute_message')},
        dispute_id varchar(20) NOT NULL REFERENCES disputes(id),
        sender_id varchar(20) NOT NULL REFERENCES users(id),
        body varchar(5000) NOT NULL,
        file_id varchar(20) UNIQUE REFERENCES files(id),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_dispute_messages_dispute ON dispute_messages (dispute_id, created_at);

      CREATE SEQUENCE skillbridge_content_report_seq;
      CREATE TABLE content_reports (
        id ${serialId('RPT', 'content_report')},
        reporter_id varchar(20) REFERENCES users(id),
        target_type varchar(10) NOT NULL
          CHECK (target_type IN ('JOB', 'MESSAGE', 'PROFILE', 'REVIEW')),
        target_id varchar(20) NOT NULL,
        owner_id varchar(20) NOT NULL REFERENCES users(id),
        reason varchar(30) NOT NULL,
        details varchar(2000),
        status varchar(10) NOT NULL DEFAULT 'OPEN'
          CHECK (status IN ('OPEN', 'HIDDEN', 'UPHELD', 'DISMISSED')),
        resolution varchar(2000),
        resolved_by_id varchar(20) REFERENCES users(id),
        resolved_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_content_reports_open
        ON content_reports (COALESCE(reporter_id, 'SYSTEM'), target_type, target_id)
        WHERE status IN ('OPEN', 'HIDDEN');
      CREATE INDEX idx_content_reports_status ON content_reports (status, created_at);
      CREATE INDEX idx_content_reports_target ON content_reports (target_type, target_id);

      CREATE SEQUENCE skillbridge_conversation_seq;
      CREATE TABLE conversations (
        id ${serialId('CNV', 'conversation')},
        bid_id varchar(20) NOT NULL UNIQUE REFERENCES bids(id),
        contract_id varchar(20) UNIQUE REFERENCES contracts(id),
        last_message_at timestamptz(3) NOT NULL DEFAULT now(),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );

      CREATE TABLE conversation_participants (
        conversation_id varchar(20) NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        user_id varchar(20) NOT NULL REFERENCES users(id),
        last_read_at timestamptz(3),
        PRIMARY KEY (conversation_id, user_id)
      );
      CREATE INDEX idx_conversation_participants_user_id ON conversation_participants (user_id);

      CREATE SEQUENCE skillbridge_message_seq;
      CREATE TABLE messages (
        id ${serialId('MSG', 'message')},
        conversation_id varchar(20) NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        sender_id varchar(20) NOT NULL REFERENCES users(id),
        body varchar(4000) NOT NULL,
        file_id varchar(20) UNIQUE REFERENCES files(id),
        hidden_at timestamptz,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_messages_conversation ON messages (conversation_id, created_at DESC, id DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await dropTables(queryRunner, TABLES);
  }
}
