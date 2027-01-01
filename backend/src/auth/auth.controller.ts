import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';

import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';
import { ConfirmEmailDto } from '@/auth/dto/confirm-email.dto';
import { ForgotPasswordDto } from '@/auth/dto/forgot-password.dto';
import { LoginDto } from '@/auth/dto/login.dto';
import { RegisterDto } from '@/auth/dto/register.dto';
import { ResendConfirmationDto } from '@/auth/dto/resend-confirmation.dto';
import { ResetPasswordDto } from '@/auth/dto/reset-password.dto';
import { AuthRateLimitGuard } from '@/auth/auth-rate-limit.guard';
import { AuthService } from '@/auth/auth.service';
import { swaggerExamples } from '@/common/swagger/swagger-examples';

/** Every page load refreshes once, so this needs more room than a login. */
const refreshLimit = (): number => Math.max(30, Number(process.env.AUTH_RATE_LIMIT) || 0);

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('register')
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({ summary: 'Register a demo student or client account' })
  @ApiBody({
    type: RegisterDto,
    examples: {
      student: {
        value: {
          role: 'STUDENT',
          email: 'new.student@aiub.demo',
          password: 'DemoPass!123',
          fullName: 'New Demo Student',
          acceptedPolicies: true,
        },
      },
      client: {
        value: {
          role: 'CLIENT',
          email: 'new.client@skillbridge.demo',
          password: 'DemoPass!123',
          fullName: 'New Demo Client',
          organizationName: 'Demo Startup Ltd.',
          acceptedPolicies: true,
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Account created and confirmation mail sent.',
    schema: { example: swaggerExamples.registrationResponse },
  })
  async register(@Body() dto: RegisterDto) {
    return { data: await this.authService.register(dto) };
  }

  @Post('confirm-email')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({ summary: 'Confirm an email using the token from the mail message' })
  @ApiResponse({
    status: 200,
    description: 'Email confirmed.',
    schema: {
      example: {
        data: { message: 'Email confirmed successfully.', user: swaggerExamples.publicUser },
      },
    },
  })
  async confirmEmail(@Body() dto: ConfirmEmailDto) {
    return { data: await this.authService.confirmEmail(dto) };
  }

  @Post('resend-confirmation')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({ summary: 'Resend the demo email confirmation message' })
  @ApiResponse({
    status: 200,
    description: 'A generic response prevents account enumeration.',
    schema: {
      example: {
        data: { message: 'If the account is eligible, a confirmation message has been created.' },
      },
    },
  })
  async resendConfirmation(@Body() dto: ResendConfirmationDto) {
    return { data: await this.authService.resendConfirmation(dto.email) };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({ summary: 'Log in and receive an access token' })
  @ApiResponse({
    status: 200,
    description: 'Access token returned; refresh token is set as an HttpOnly cookie.',
    schema: { example: swaggerExamples.authResponse },
  })
  async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(dto, request.get('user-agent'), request.ip);
    this.setRefreshCookie(response, result.refreshToken);
    return { data: { accessToken: result.accessToken, user: result.user } };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @Throttle({ ip: { limit: refreshLimit, ttl: 60_000 } })
  @ApiCookieAuth('refresh-cookie')
  @ApiOperation({ summary: 'Rotate the refresh token cookie and issue a new access token' })
  @ApiResponse({
    status: 200,
    description: 'Tokens rotated successfully.',
    schema: { example: swaggerExamples.authResponse },
  })
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = this.readRefreshCookie(request);
    if (!token) throw new UnauthorizedException('Refresh token is required.');

    const result = await this.authService.refresh(token, request.get('user-agent'), request.ip);
    this.setRefreshCookie(response, result.refreshToken);
    return { data: { accessToken: result.accessToken, user: result.user } };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refresh-cookie')
  @ApiOperation({ summary: 'Revoke the current refresh session' })
  @ApiResponse({
    status: 200,
    description: 'Refresh cookie cleared.',
    schema: { example: { data: { message: 'Logged out successfully.' } } },
  })
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.authService.logout(this.readRefreshCookie(request));
    this.clearRefreshCookie(response);
    return { data: { message: 'Logged out successfully.' } };
  }

  @Get('sessions')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'List active sessions of the current user' })
  @ApiResponse({
    status: 200,
    description: 'Sessions belonging only to the authenticated user.',
    schema: {
      example: {
        data: [
          {
            id: 'SES-01',
            current: true,
            userAgent: 'Swagger UI',
            ipAddress: '127.0.0.1',
            createdAt: '2026-09-18T08:00:00.000Z',
            lastUsedAt: '2026-09-18T08:00:00.000Z',
            expiresAt: '2026-09-25T08:00:00.000Z',
          },
        ],
      },
    },
  })
  @UseGuards(JwtAuthGuard)
  async sessions(@CurrentUser() user: AuthenticatedUser, @Req() request: Request) {
    return {
      data: await this.authService.listSessions(user.id, this.readRefreshCookie(request)),
    };
  }

  @Delete('sessions')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Log out everywhere, including this device' })
  @ApiResponse({
    status: 200,
    description: 'Every session and access token is revoked.',
    schema: { example: { data: { message: 'All sessions revoked successfully.' } } },
  })
  @UseGuards(JwtAuthGuard)
  async revokeAllSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.revokeAllSessions(user.id);
    this.clearRefreshCookie(response);
    return { data: { message: 'All sessions revoked successfully.' } };
  }

  @Delete('sessions/:sessionId')
  @ApiBearerAuth('access-token')
  @ApiParam({ name: 'sessionId', example: 'SES-01' })
  @ApiOperation({ summary: 'Revoke one of the current user sessions' })
  @ApiResponse({
    status: 200,
    description: 'Session revoked.',
    schema: { example: { data: { message: 'Session revoked successfully.' } } },
  })
  @UseGuards(JwtAuthGuard)
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ) {
    await this.authService.revokeSession(user.id, sessionId);
    return { data: { message: 'Session revoked successfully.' } };
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({ summary: 'Create a password-reset message' })
  @ApiResponse({
    status: 200,
    description:
      'In SMTP mode Nodemailer sends the message; in mock mode it is stored in the development inbox.',
    schema: {
      example: {
        data: { message: 'If the account exists, a password reset message has been created.' },
      },
    },
  })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return { data: await this.authService.forgotPassword(dto) };
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @ApiOperation({ summary: 'Reset the password with a 15-minute token' })
  @ApiResponse({
    status: 200,
    description: 'Password reset and all existing sessions revoked.',
    schema: { example: { data: { message: 'Password reset successfully.' } } },
  })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return { data: await this.authService.resetPassword(dto) };
  }

  private readRefreshCookie(request: Request): string | undefined {
    const cookieName = this.configService.get<string>('cookie.name') ?? 'skillbridge_refresh_token';
    return request.cookies?.[cookieName] as string | undefined;
  }

  private setRefreshCookie(response: Response, token: string): void {
    const cookieName = this.configService.get<string>('cookie.name') ?? 'skillbridge_refresh_token';
    response.cookie(cookieName, token, {
      httpOnly: true,
      secure: this.configService.get<boolean>('cookie.secure') ?? false,
      sameSite: 'strict',
      domain: this.configService.get<string>('cookie.domain'),
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
  }

  private clearRefreshCookie(response: Response): void {
    const cookieName = this.configService.get<string>('cookie.name') ?? 'skillbridge_refresh_token';
    response.clearCookie(cookieName, {
      path: '/api/v1/auth',
      domain: this.configService.get<string>('cookie.domain'),
    });
  }
}
