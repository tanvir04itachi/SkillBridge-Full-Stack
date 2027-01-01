import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { AuthRateLimitGuard } from '@/auth/auth-rate-limit.guard';
import { TwoFactorService } from '@/auth/two-factor.service';
import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { UserActor } from '@/common/types/actor.type';
import { StringField } from '@/common/validators/fields';

class TwoFactorCodeDto {
  @StringField({ min: 6, max: 7, pattern: /^\d{3}\s?\d{3}$/, example: '123456' })
  code!: string;
}

@ApiTags('Two-factor login')
@Auth()
@UseGuards(AuthRateLimitGuard)
@Controller('auth/2fa')
export class TwoFactorController {
  constructor(private readonly twoFactorService: TwoFactorService) {}

  @Post('setup')
  @HttpCode(200)
  @ApiOperation({ summary: 'Create a secret to add to an authenticator app' })
  async setup(@CurrentActor() actor: UserActor) {
    return { data: await this.twoFactorService.setup(actor.id) };
  }

  @Post('enable')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn on two-factor login and get ten recovery codes, shown once' })
  async enable(@CurrentActor() actor: UserActor, @Body() dto: TwoFactorCodeDto) {
    return { data: { recoveryCodes: await this.twoFactorService.enable(actor, dto.code) } };
  }

  @Post('disable')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn off two-factor login. Not available to staff' })
  async disable(@CurrentActor() actor: UserActor, @Body() dto: TwoFactorCodeDto) {
    await this.twoFactorService.disable(actor, dto.code);
    return { data: { message: 'Two-factor login is off.' } };
  }

  @Post('recovery-codes')
  @HttpCode(200)
  @ApiOperation({ summary: 'Replace all recovery codes' })
  async recoveryCodes(@CurrentActor() actor: UserActor, @Body() dto: TwoFactorCodeDto) {
    const recoveryCodes = await this.twoFactorService.regenerateRecoveryCodes(actor, dto.code);
    return { data: { recoveryCodes } };
  }
}
