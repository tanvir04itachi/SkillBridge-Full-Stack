import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { sqlOne, SqlParams } from '@/common/database/sql';
import { todayInDhaka } from '@/common/utils/dates';
import { ACTIVE_CONTRACT_STATUSES } from '@/contracts/states';
import { SettingsService } from '@/platform/settings.service';

interface Flags {
  isVerified: boolean;
  isStudying: boolean;
  isBelowCap: boolean;
}

/** SQL for each part of BR-11, for a query that has users as `u` and student_profiles as `sp`. */
export interface EligibilitySql {
  isVerified: string;
  isStudying: string;
  isBelowCap: string;
}

/** Decides whether a student may bid or be awarded work (BR-11). */
@Injectable()
export class EligibilityService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settingsService: SettingsService,
  ) {}

  async conditions(params: SqlParams, manager?: EntityManager): Promise<EligibilitySql> {
    const settings = await this.settingsService.get(manager);
    const today = params.add(todayInDhaka());
    const statuses = params.add(ACTIVE_CONTRACT_STATUSES);
    const studentCap = params.add(settings.studentContractCap);
    const alumniCap = params.add(settings.alumniContractCap);
    return {
      isVerified: `(u.role = 'STUDENT' AND u.deleted_at IS NULL AND (
        (u.status = 'ACTIVE' AND u.verified_at IS NOT NULL
          AND COALESCE(sp.graduation_date >= ${today}::date, false))
        OR (u.status = 'ALUMNI' AND EXISTS (
          SELECT 1 FROM alumni_access aa WHERE aa.user_id = u.id AND aa.expires_at > now()))))`,
      isStudying: `EXISTS (SELECT 1 FROM study_mode_windows sm WHERE sm.student_id = u.id
        AND sm.ended_at IS NULL AND ${today}::date BETWEEN sm.starts_on AND sm.ends_on)`,
      isBelowCap: `((SELECT count(*) FROM contracts ec WHERE ec.student_id = u.id
        AND ec.status = ANY(${statuses}::varchar[]))
        < CASE WHEN u.status = 'ALUMNI' THEN ${alumniCap}::int
               ELSE COALESCE(sp.contract_cap, ${studentCap}::int) END)`,
    };
  }

  /** Returns why the student cannot take new work, or null when they can. */
  async findProblem(
    studentId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<string | null> {
    const params = new SqlParams();
    const { isVerified, isStudying, isBelowCap } = await this.conditions(params, manager);
    const flags = await sqlOne<Flags>(
      manager,
      `SELECT ${isVerified} AS is_verified, ${isStudying} AS is_studying, ${isBelowCap} AS is_below_cap
       FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = ${params.add(studentId)}`,
      params.values,
    );
    if (!flags?.isVerified) {
      return 'Current student verification or active alumni access is required.';
    }
    if (flags.isStudying) return 'Study-break mode is on. End it to take new work.';
    if (!flags.isBelowCap) return 'The limit of active contracts has been reached.';
    return null;
  }

  async assertEligible(studentId: string, manager?: EntityManager): Promise<void> {
    const problem = await this.findProblem(studentId, manager);
    if (problem) throw new ForbiddenException(problem);
  }

  async countActiveContracts(studentId: string, manager?: EntityManager): Promise<number> {
    const row = await sqlOne<{ count: number }>(
      manager ?? this.dataSource,
      `SELECT count(*) AS count FROM contracts
       WHERE student_id = $1 AND status = ANY($2::varchar[])`,
      [studentId, ACTIVE_CONTRACT_STATUSES],
    );
    return row?.count ?? 0;
  }
}
