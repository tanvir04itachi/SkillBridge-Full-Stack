import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { sqlOne } from '@/common/database/sql';
import { addMs, DAY_MS, todayInDhaka } from '@/common/utils/dates';

const DEFAULT_DAYS = 30;
const MAX_DAYS = 731;

export interface Period {
  from?: string;
  to?: string;
}

/** Marketplace figures for a range of calendar days in Dhaka (FR-41). */
@Injectable()
export class AnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  async getMetrics(period: Period) {
    const to = period.to ?? todayInDhaka();
    const from =
      period.from ?? todayInDhaka(addMs(new Date(`${to}T00:00:00Z`), -DEFAULT_DAYS * DAY_MS));
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
    if (days < 1 || days > MAX_DAYS) {
      throw new BadRequestException('Choose a range of up to two years, with from before to.');
    }
    const metrics = await sqlOne<Record<string, number | null>>(
      this.dataSource,
      `WITH period AS (
         SELECT ($1 || ' 00:00 Asia/Dhaka')::timestamptz AS starts,
                ($2 || ' 00:00 Asia/Dhaka')::timestamptz + interval '1 day' AS ends),
       ended AS (
         SELECT c.* FROM contracts c, period WHERE c.funded_at IS NOT NULL
           AND c.ended_at >= starts AND c.ended_at < ends),
       funded AS (
         SELECT c.* FROM contracts c, period WHERE c.funded_at >= starts AND c.funded_at < ends)
       SELECT
         (SELECT count(*) FROM users, period WHERE role = 'STUDENT'
           AND created_at >= starts AND created_at < ends) AS registered_students,
         (SELECT count(*) FROM users, period WHERE role = 'CLIENT'
           AND created_at >= starts AND created_at < ends) AS registered_clients,
         (SELECT count(*) FROM verification_requests, period
           WHERE submitted_at >= starts AND submitted_at < ends) AS verifications_submitted,
         (SELECT count(*) FROM verification_requests, period
           WHERE reviewed_at >= starts AND reviewed_at < ends) AS verifications_decided,
         (SELECT round(avg(extract(epoch FROM reviewed_at - submitted_at)) / 3600, 1)
           FROM verification_requests, period
           WHERE reviewed_at >= starts AND reviewed_at < ends) AS average_verification_hours,
         (SELECT count(*) FROM jobs, period
           WHERE published_at >= starts AND published_at < ends) AS jobs_published,
         (SELECT count(*) FROM bids, period
           WHERE created_at >= starts AND created_at < ends) AS bids_placed,
         (SELECT count(*) FROM funded) AS contracts_funded,
         (SELECT COALESCE(sum(amount_poisha), 0) FROM funded) AS gross_value_poisha,
         (SELECT count(*) FROM ended WHERE status = 'COMPLETED') AS contracts_completed,
         (SELECT round(100.0 * count(*) FILTER (WHERE status = 'COMPLETED') / NULLIF(count(*), 0), 1)
           FROM ended) AS completion_rate_percent,
         (SELECT COALESCE(sum(CASE l.direction WHEN 'CREDIT' THEN l.amount_poisha
             ELSE -l.amount_poisha END), 0) FROM ledger_entries l, period
           WHERE l.system_account = 'PLATFORM_REVENUE'
             AND l.created_at >= starts AND l.created_at < ends) AS fee_revenue_poisha,
         (SELECT round(100.0 * count(d.id) / NULLIF(count(*), 0), 1)
           FROM funded f LEFT JOIN disputes d ON d.contract_id = f.id) AS dispute_rate_percent,
         (SELECT round(avg(extract(epoch FROM resolved_at - d.created_at)) / 3600, 1)
           FROM disputes d, period
           WHERE resolved_at >= starts AND resolved_at < ends) AS average_resolution_hours,
         (SELECT count(*) FROM disputes WHERE status <> 'RESOLVED'
           AND created_at <= now() - interval '7 days') AS disputes_overdue_now,
         (SELECT count(*) FROM verification_requests WHERE status = 'PENDING')
           AS verifications_pending_now`,
      [from, to],
    );
    return { from, to, metrics: metrics as Record<string, number | null> };
  }

  async exportCsv(period: Period): Promise<{ name: string; content: string }> {
    const { from, to, metrics } = await this.getMetrics(period);
    const rows = Object.entries(metrics).map(([name, value]) => `${name},${value ?? ''}`);
    const lines = ['metric,value', `from,${from}`, `to,${to}`, ...rows];
    return {
      name: `skillbridge-metrics-${from}-to-${to}.csv`,
      content: `${lines.join('\r\n')}\r\n`,
    };
  }
}
