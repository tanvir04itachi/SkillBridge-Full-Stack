import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';

import { createTotpSecret, matchTotpStep } from '@/auth/totp';
import { sqlOne } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { isStaff, UserActor } from '@/common/types/actor.type';
import { AuditService } from '@/platform/audit.service';
import { CryptoService } from '@/platform/crypto.service';

const RECOVERY_CODES = 10;
const WRONG_CODE = 'The code is not correct. Enter the current code from your authenticator app.';

interface TwoFactorRow {
  email: string;
  totpSecret: string | null;
  totpEnabledAt: Date | null;
}

/** Time-based one-time codes and recovery codes (FR-05). */
@Injectable()
export class TwoFactorService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cryptoService: CryptoService,
    private readonly auditService: AuditService,
  ) {}

  /** Creates a secret that becomes active only after `enable` proves the app is set up. */
  async setup(userId: string): Promise<{ secret: string; otpauthUrl: string }> {
    return inTransaction(this.dataSource, async (manager) => {
      const user = await this.lock(manager, userId);
      if (user.totpEnabledAt) {
        throw new ConflictException('Two-factor login is already on. Turn it off first.');
      }
      const secret = createTotpSecret();
      await manager.query('UPDATE users SET totp_secret = $2, totp_last_step = 0 WHERE id = $1', [
        userId,
        this.cryptoService.encrypt(secret, this.context(userId)),
      ]);
      const label = encodeURIComponent(`SkillBridge Demo:${user.email}`);
      return {
        secret,
        otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=SkillBridge%20Demo`,
      };
    });
  }

  /** Turns two-factor login on and returns the recovery codes, which are shown only once. */
  async enable(actor: UserActor, code: string): Promise<string[]> {
    return inTransaction(this.dataSource, async (manager) => {
      const user = await this.lock(manager, actor.id);
      if (user.totpEnabledAt) throw new ConflictException('Two-factor login is already on.');
      if (!user.totpSecret) throw new ConflictException('Start the two-factor setup first.');
      if (!(await this.useTotp(manager, actor.id, user, code))) {
        throw new BadRequestException(WRONG_CODE);
      }
      await manager.query('UPDATE users SET totp_enabled_at = now() WHERE id = $1', [actor.id]);
      await this.audit(manager, actor, 'TWO_FACTOR_ENABLED');
      return this.replaceRecoveryCodes(manager, actor.id);
    });
  }

  async disable(actor: UserActor, code: string): Promise<void> {
    if (isStaff(actor)) {
      throw new ForbiddenException('Staff accounts must keep two-factor login on.');
    }
    await inTransaction(this.dataSource, async (manager) => {
      await this.requireCode(manager, actor.id, code);
      await manager.query(
        'UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL WHERE id = $1',
        [actor.id],
      );
      await manager.query('DELETE FROM recovery_codes WHERE user_id = $1', [actor.id]);
      await this.audit(manager, actor, 'TWO_FACTOR_DISABLED');
    });
  }

  async regenerateRecoveryCodes(actor: UserActor, code: string): Promise<string[]> {
    return inTransaction(this.dataSource, async (manager) => {
      await this.requireCode(manager, actor.id, code);
      await this.audit(manager, actor, 'RECOVERY_CODES_REPLACED');
      return this.replaceRecoveryCodes(manager, actor.id);
    });
  }

  /** Checks a login code. Each authenticator code and each recovery code works only once. */
  async verifyLogin(userId: string, code: string): Promise<boolean> {
    return inTransaction(this.dataSource, async (manager) => {
      const user = await this.lock(manager, userId);
      if (await this.useTotp(manager, userId, user, code)) return true;
      const used = await sqlOne(
        manager,
        `UPDATE recovery_codes SET used_at = now()
         WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING user_id`,
        [userId, this.hashRecoveryCode(code)],
      );
      return used !== null;
    });
  }

  private async requireCode(manager: EntityManager, userId: string, code: string): Promise<void> {
    const user = await this.lock(manager, userId);
    if (!user.totpEnabledAt) throw new ConflictException('Two-factor login is not on.');
    if (!(await this.useTotp(manager, userId, user, code))) {
      throw new BadRequestException(WRONG_CODE);
    }
  }

  private async useTotp(
    manager: EntityManager,
    userId: string,
    user: TwoFactorRow,
    code: string,
  ): Promise<boolean> {
    if (!user.totpSecret) return false;
    const secret = this.cryptoService.decrypt(user.totpSecret, this.context(userId));
    const step = matchTotpStep(secret, code.replace(/\s/g, ''));
    if (step === null) return false;
    const accepted = await sqlOne(
      manager,
      `UPDATE users SET totp_last_step = $2 WHERE id = $1 AND totp_last_step < $2 RETURNING id`,
      [userId, step],
    );
    return accepted !== null;
  }

  private async replaceRecoveryCodes(manager: EntityManager, userId: string): Promise<string[]> {
    const codes = Array.from({ length: RECOVERY_CODES }, () => {
      const value = randomBytes(5).toString('hex').toUpperCase();
      return `${value.slice(0, 5)}-${value.slice(5)}`;
    });
    await manager.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
    await manager.query(
      'INSERT INTO recovery_codes (user_id, code_hash) SELECT $1, unnest($2::varchar[])',
      [userId, codes.map((code) => this.hashRecoveryCode(code))],
    );
    return codes;
  }

  private hashRecoveryCode(code: string): string {
    return createHash('sha256')
      .update(code.toUpperCase().replace(/[^0-9A-F]/g, ''))
      .digest('hex');
  }

  private async lock(manager: EntityManager, userId: string): Promise<TwoFactorRow> {
    const row = await sqlOne<TwoFactorRow>(
      manager,
      'SELECT email, totp_secret, totp_enabled_at FROM users WHERE id = $1 FOR UPDATE',
      [userId],
    );
    return row as TwoFactorRow;
  }

  private async audit(manager: EntityManager, actor: UserActor, action: string): Promise<void> {
    await this.auditService.record(manager, actor, {
      action,
      entityType: 'user',
      entityId: actor.id,
    });
  }

  private context(userId: string): string {
    return `totp:${userId}`;
  }
}
