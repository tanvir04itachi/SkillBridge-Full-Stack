import { MigrationInterface, QueryRunner } from 'typeorm';

import { dropTables, serialId } from '@/database/migration-helpers';

const TABLES = {
  jobs: 'job',
  job_skills: null,
  job_attachments: null,
  job_invitations: 'job_invitation',
  bids: 'bid',
  contracts: 'contract',
  contract_events: 'contract_event',
  deadline_extensions: 'deadline_extension',
  contract_cancellation_requests: 'cancellation_request',
  submissions: 'submission',
  submission_files: null,
  revision_requests: 'revision_request',
  wallets: 'wallet',
  system_accounts: null,
  transactions: 'transaction',
  ledger_entries: 'ledger_entry',
  escrows: 'escrow',
  payments: 'payment',
  gateway_events: 'gateway_event',
  payout_accounts: 'payout_account',
  payouts: 'payout',
};

export class MarketplaceAndMoney1741000000000 implements MigrationInterface {
  name = 'MarketplaceAndMoney1741000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE SEQUENCE skillbridge_job_seq;
      CREATE TABLE jobs (
        id ${serialId('JOB', 'job')},
        client_id varchar(20) NOT NULL REFERENCES users(id),
        title varchar(120) NOT NULL,
        description varchar(5000),
        category_id varchar(20) REFERENCES skill_categories(id),
        budget_min_poisha bigint CHECK (budget_min_poisha > 0),
        budget_max_poisha bigint,
        deadline_at timestamptz(3),
        status varchar(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN
          ('DRAFT', 'OPEN', 'BIDDING_CLOSED', 'AWARDED', 'CLOSED', 'EXPIRED', 'CANCELLED')),
        moderation_status varchar(10)
          CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
        integrity_confirmed_at timestamptz,
        published_at timestamptz(3),
        hidden_at timestamptz,
        search_vector tsvector GENERATED ALWAYS AS (
          setweight(to_tsvector('english', title), 'A') ||
          setweight(to_tsvector('english', COALESCE(description, '')), 'B')
        ) STORED,
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        updated_at timestamptz(3) NOT NULL DEFAULT now(),
        CHECK (budget_max_poisha >= budget_min_poisha),
        CHECK (status IN ('DRAFT', 'CANCELLED') OR num_nulls(description, category_id,
          budget_min_poisha, budget_max_poisha, deadline_at, integrity_confirmed_at, published_at) = 0)
      );
      CREATE INDEX idx_jobs_status_created ON jobs (status, created_at DESC);
      CREATE INDEX idx_jobs_open_published ON jobs (published_at DESC, id DESC) WHERE status = 'OPEN';
      CREATE INDEX idx_jobs_open_budget ON jobs (budget_max_poisha DESC, id DESC) WHERE status = 'OPEN';
      CREATE INDEX idx_jobs_status_deadline ON jobs (status, deadline_at, id);
      CREATE INDEX idx_jobs_client_id ON jobs (client_id, created_at DESC);
      CREATE INDEX idx_jobs_category_id ON jobs (category_id);
      CREATE INDEX idx_jobs_search_vector ON jobs USING gin (search_vector);
      CREATE INDEX idx_jobs_title_trigram ON jobs USING gin (title gin_trgm_ops);

      CREATE TABLE job_skills (
        job_id varchar(20) NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        skill_id varchar(20) NOT NULL REFERENCES skills(id),
        weight integer NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 5),
        PRIMARY KEY (job_id, skill_id)
      );
      CREATE INDEX idx_job_skills_skill_id ON job_skills (skill_id);

      CREATE TABLE job_attachments (
        job_id varchar(20) NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        file_id varchar(20) NOT NULL UNIQUE REFERENCES files(id) ON DELETE CASCADE,
        PRIMARY KEY (job_id, file_id)
      );

      CREATE SEQUENCE skillbridge_job_invitation_seq;
      CREATE TABLE job_invitations (
        id ${serialId('INV', 'job_invitation')},
        job_id varchar(20) NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        student_id varchar(20) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        UNIQUE (job_id, student_id)
      );
      CREATE INDEX idx_job_invitations_student_id ON job_invitations (student_id);

      CREATE SEQUENCE skillbridge_bid_seq;
      CREATE TABLE bids (
        id ${serialId('BID', 'bid')},
        job_id varchar(20) NOT NULL REFERENCES jobs(id),
        student_id varchar(20) NOT NULL REFERENCES users(id),
        amount_poisha bigint NOT NULL CHECK (amount_poisha > 0),
        delivery_days integer NOT NULL CHECK (delivery_days > 0),
        proposal varchar(2000) NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'ACTIVE'
          CHECK (status IN ('ACTIVE', 'STANDBY', 'AWARDED', 'REJECTED', 'WITHDRAWN')),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        updated_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_bids_live ON bids (job_id, student_id)
        WHERE status IN ('ACTIVE', 'STANDBY', 'AWARDED');
      CREATE INDEX idx_bids_job_status ON bids (job_id, status);
      CREATE INDEX idx_bids_student_status ON bids (student_id, status);
      CREATE INDEX idx_bids_student_created ON bids (student_id, created_at DESC);
    `);

    await queryRunner.query(`
      CREATE SEQUENCE skillbridge_contract_seq;
      CREATE TABLE contracts (
        id ${serialId('CON', 'contract')},
        job_id varchar(20) NOT NULL REFERENCES jobs(id),
        bid_id varchar(20) NOT NULL REFERENCES bids(id),
        client_id varchar(20) NOT NULL REFERENCES users(id),
        student_id varchar(20) NOT NULL REFERENCES users(id),
        amount_poisha bigint NOT NULL CHECK (amount_poisha > 0),
        fee_percent numeric(5, 2) NOT NULL CHECK (fee_percent BETWEEN 0 AND 100),
        fee_poisha bigint NOT NULL,
        scope jsonb NOT NULL,
        delivery_days integer NOT NULL,
        deadline_at timestamptz(3) NOT NULL,
        funding_due_at timestamptz(3) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'AWAITING_ESCROW' CHECK (status IN
          ('AWAITING_ESCROW', 'IN_PROGRESS', 'OVERDUE', 'IN_REVIEW', 'COMPLETED', 'DISPUTED',
           'CANCELLED', 'REFUNDED', 'PART_REFUNDED')),
        funded_at timestamptz(3),
        review_due_at timestamptz(3),
        review_reminders integer NOT NULL DEFAULT 0,
        deadline_reminder_at timestamptz(3),
        portfolio_consent boolean NOT NULL DEFAULT false,
        end_reason varchar(30) CHECK (end_reason IN
          ('APPROVED', 'AUTO_APPROVED', 'UNFUNDED', 'CANCELLED_BEFORE_FUNDING', 'MISSED_DEADLINE',
           'MUTUAL_CANCELLATION', 'STUDENT_WITHDREW', 'DISPUTE_RESOLVED')),
        ended_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        CHECK (fee_poisha BETWEEN 0 AND amount_poisha),
        CHECK ((status IN ('COMPLETED', 'CANCELLED', 'REFUNDED', 'PART_REFUNDED'))
          = (end_reason IS NOT NULL AND ended_at IS NOT NULL))
      );
      CREATE UNIQUE INDEX uq_contracts_live ON contracts (job_id) WHERE status <> 'CANCELLED';
      CREATE INDEX idx_contracts_bid_id ON contracts (bid_id);
      CREATE INDEX idx_contracts_student_status ON contracts (student_id, status);
      CREATE INDEX idx_contracts_client_status ON contracts (client_id, status);
      CREATE INDEX idx_contracts_status_deadline ON contracts (status, deadline_at);

      CREATE SEQUENCE skillbridge_contract_event_seq;
      CREATE TABLE contract_events (
        id ${serialId('CEV', 'contract_event')},
        contract_id varchar(20) NOT NULL REFERENCES contracts(id),
        actor_id varchar(20) REFERENCES users(id),
        type varchar(60) NOT NULL,
        data jsonb NOT NULL DEFAULT '{}',
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_contract_events_contract_id ON contract_events (contract_id, created_at);

      CREATE SEQUENCE skillbridge_deadline_extension_seq;
      CREATE TABLE deadline_extensions (
        id ${serialId('EXT', 'deadline_extension')},
        contract_id varchar(20) NOT NULL REFERENCES contracts(id),
        requested_deadline timestamptz(3) NOT NULL,
        reason varchar(1000) NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        answered_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_deadline_extensions_contract_id ON deadline_extensions (contract_id);
      CREATE UNIQUE INDEX uq_deadline_extensions_pending ON deadline_extensions (contract_id)
        WHERE status = 'PENDING';

      CREATE SEQUENCE skillbridge_cancellation_request_seq;
      CREATE TABLE contract_cancellation_requests (
        id ${serialId('CAN', 'cancellation_request')},
        contract_id varchar(20) NOT NULL REFERENCES contracts(id),
        requested_by_id varchar(20) NOT NULL REFERENCES users(id),
        reason varchar(1000) NOT NULL,
        status varchar(10) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
        answered_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_cancellation_requests_contract_id
        ON contract_cancellation_requests (contract_id);
      CREATE UNIQUE INDEX uq_cancellation_requests_pending
        ON contract_cancellation_requests (contract_id) WHERE status = 'PENDING';

      CREATE SEQUENCE skillbridge_submission_seq;
      CREATE TABLE submissions (
        id ${serialId('SUB', 'submission')},
        contract_id varchar(20) NOT NULL REFERENCES contracts(id),
        version integer NOT NULL CHECK (version > 0),
        message varchar(5000) NOT NULL,
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        UNIQUE (contract_id, version)
      );

      CREATE TABLE submission_files (
        submission_id varchar(20) NOT NULL REFERENCES submissions(id),
        file_id varchar(20) NOT NULL UNIQUE REFERENCES files(id),
        PRIMARY KEY (submission_id, file_id)
      );

      CREATE SEQUENCE skillbridge_revision_request_seq;
      CREATE TABLE revision_requests (
        id ${serialId('REV', 'revision_request')},
        submission_id varchar(20) NOT NULL UNIQUE REFERENCES submissions(id),
        explanation varchar(3000) NOT NULL,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE SEQUENCE skillbridge_wallet_seq;
      CREATE TABLE wallets (
        id ${serialId('WAL', 'wallet')},
        user_id varchar(20) NOT NULL REFERENCES users(id),
        currency char(3) NOT NULL DEFAULT 'BDT',
        available_poisha bigint NOT NULL DEFAULT 0 CHECK (available_poisha >= 0),
        locked_poisha bigint NOT NULL DEFAULT 0 CHECK (locked_poisha >= 0),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        UNIQUE (user_id, currency)
      );

      CREATE TABLE system_accounts (code varchar(30) PRIMARY KEY);
      INSERT INTO system_accounts (code) VALUES ('PLATFORM_REVENUE'), ('GATEWAY_CLEARING');

      CREATE SEQUENCE skillbridge_transaction_seq;
      CREATE TABLE transactions (
        id ${serialId('TXN', 'transaction')},
        type varchar(30) NOT NULL,
        idempotency_key varchar(120) NOT NULL UNIQUE,
        contract_id varchar(20) REFERENCES contracts(id),
        actor_id varchar(20) REFERENCES users(id),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_transactions_contract_id ON transactions (contract_id);

      CREATE SEQUENCE skillbridge_ledger_entry_seq;
      CREATE TABLE ledger_entries (
        id ${serialId('LED', 'ledger_entry')},
        transaction_id varchar(20) NOT NULL REFERENCES transactions(id),
        wallet_id varchar(20) REFERENCES wallets(id),
        system_account varchar(30) REFERENCES system_accounts(code),
        bucket varchar(10) CHECK (bucket IN ('AVAILABLE', 'LOCKED')),
        direction varchar(6) NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
        amount_poisha bigint NOT NULL CHECK (amount_poisha > 0),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        CONSTRAINT "CK_ledger_one_account" CHECK (num_nonnulls(wallet_id, system_account) = 1),
        CHECK ((wallet_id IS NULL) = (bucket IS NULL))
      );
      CREATE INDEX idx_ledger_entries_transaction_id ON ledger_entries (transaction_id);
      CREATE INDEX idx_ledger_entries_wallet ON ledger_entries (wallet_id, created_at DESC, id DESC);
      CREATE INDEX idx_ledger_entries_system ON ledger_entries (system_account)
        WHERE system_account IS NOT NULL;

      CREATE TRIGGER ledger_entries_immutable BEFORE UPDATE OR DELETE ON ledger_entries
        FOR EACH ROW EXECUTE FUNCTION skillbridge_refuse_change();
      CREATE TRIGGER transactions_immutable BEFORE UPDATE OR DELETE ON transactions
        FOR EACH ROW EXECUTE FUNCTION skillbridge_refuse_change();

      CREATE FUNCTION skillbridge_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (SELECT SUM(CASE direction WHEN 'DEBIT' THEN amount_poisha ELSE -amount_poisha END)
            FROM ledger_entries WHERE transaction_id = NEW.transaction_id) <> 0 THEN
          RAISE EXCEPTION 'Ledger transaction % is not balanced', NEW.transaction_id;
        END IF;
        RETURN NULL;
      END $$;
      CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION skillbridge_check_balanced();

      CREATE SEQUENCE skillbridge_escrow_seq;
      CREATE TABLE escrows (
        id ${serialId('ESC', 'escrow')},
        contract_id varchar(20) NOT NULL UNIQUE REFERENCES contracts(id),
        amount_poisha bigint NOT NULL CHECK (amount_poisha > 0),
        released_poisha bigint NOT NULL DEFAULT 0 CHECK (released_poisha >= 0),
        refunded_poisha bigint NOT NULL DEFAULT 0 CHECK (refunded_poisha >= 0),
        fee_poisha bigint NOT NULL DEFAULT 0 CHECK (fee_poisha >= 0),
        status varchar(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN
          ('PENDING', 'FUNDED', 'HELD', 'RELEASED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
        updated_at timestamptz(3) NOT NULL DEFAULT now(),
        CONSTRAINT "CK_escrow_total" CHECK (released_poisha + refunded_poisha <= amount_poisha)
      );

      CREATE SEQUENCE skillbridge_payment_seq;
      CREATE TABLE payments (
        id ${serialId('PAY', 'payment')},
        user_id varchar(20) NOT NULL REFERENCES users(id),
        contract_id varchar(20) NOT NULL REFERENCES contracts(id),
        amount_poisha bigint NOT NULL CHECK (amount_poisha > 0),
        status varchar(10) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'TIMED_OUT')),
        gateway_reference varchar(100),
        failure_reason varchar(500),
        created_at timestamptz(3) NOT NULL DEFAULT now(),
        updated_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_payments_pending ON payments (contract_id) WHERE status = 'PENDING';
      CREATE INDEX idx_payments_contract_id ON payments (contract_id);
      CREATE INDEX idx_payments_user_id ON payments (user_id);

      CREATE SEQUENCE skillbridge_gateway_event_seq;
      CREATE TABLE gateway_events (
        id ${serialId('GEV', 'gateway_event')},
        event_id varchar(100),
        payload text,
        signature_valid boolean NOT NULL,
        result varchar(200),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX uq_gateway_events_event_id ON gateway_events (event_id)
        WHERE signature_valid;
      CREATE INDEX idx_gateway_events_created_at ON gateway_events (created_at);

      CREATE SEQUENCE skillbridge_payout_account_seq;
      CREATE TABLE payout_accounts (
        id ${serialId('ACC', 'payout_account')},
        user_id varchar(20) NOT NULL REFERENCES users(id),
        provider varchar(30) NOT NULL,
        account_encrypted varchar(500),
        last_four varchar(4) NOT NULL,
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_payout_accounts_user_id ON payout_accounts (user_id);

      CREATE SEQUENCE skillbridge_payout_seq;
      CREATE TABLE payouts (
        id ${serialId('WDR', 'payout')},
        user_id varchar(20) NOT NULL REFERENCES users(id),
        payout_account_id varchar(20) NOT NULL REFERENCES payout_accounts(id),
        amount_poisha bigint NOT NULL CHECK (amount_poisha > 0),
        status varchar(10) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
        rejection_reason varchar(500),
        reviewed_by_id varchar(20) REFERENCES users(id),
        reviewed_at timestamptz(3),
        created_at timestamptz(3) NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_payouts_user_id ON payouts (user_id, created_at DESC);
      CREATE INDEX idx_payouts_status ON payouts (status, created_at);
      CREATE INDEX idx_payouts_account_id ON payouts (payout_account_id);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await dropTables(queryRunner, TABLES);
    await queryRunner.query('DROP FUNCTION skillbridge_check_balanced()');
  }
}
