import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { Role } from '@/common/enums/role.enum';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';
import { CreateVerificationRequestDto } from '@/verification/dto/create-verification-request.dto';
import { RejectVerificationDto } from '@/verification/dto/reject-verification.dto';
import { VerificationService } from '@/verification/verification.service';

@ApiTags('Verification')
@ApiBearerAuth('access-token')
@Controller()
@UseGuards(JwtAuthGuard)
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  @Post('me/verification-requests')
  @ApiOperation({ summary: 'Submit a student verification request using fake demo data' })
  @ApiResponse({
    status: 201,
    description: 'Verification request created.',
    schema: {
      example: {
        data: {
          id: 'VER-01',
          userId: 'STU-01',
          universityId: 'UNI-01',
          studentIdNumber: 'DEMO-PENDING-0001',
          documentReference: 'demo-document-reference',
          domainMatch: true,
          status: 'PENDING',
          rejectionReason: null,
          reviewedById: null,
          attemptNumber: 1,
          submittedAt: '2026-09-18T08:10:00.000Z',
          reviewedAt: null,
          createdAt: '2026-09-18T08:10:00.000Z',
          updatedAt: '2026-09-18T08:10:00.000Z',
        },
      },
    },
  })
  @Roles(Role.STUDENT)
  @UseGuards(RolesGuard)
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateVerificationRequestDto) {
    return { data: await this.verificationService.create(user.id, dto) };
  }

  @Get('me/verification-requests/current')
  @ApiOperation({ summary: 'Get the authenticated student current verification request' })
  @ApiResponse({
    status: 200,
    description: 'Current request or null when none exists.',
    schema: {
      example: {
        data: {
          id: 'VER-01',
          status: 'PENDING',
          studentIdNumber: 'DEMO-PENDING-0001',
          rejectionReason: null,
        },
      },
    },
  })
  @Roles(Role.STUDENT)
  @UseGuards(RolesGuard)
  async current(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.verificationService.current(user.id) };
  }

  @Post('me/verification-requests/:id/resubmit')
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiOperation({ summary: 'Resubmit a rejected verification request' })
  @ApiResponse({
    status: 201,
    description: 'Resubmission created with an incremented attempt number.',
    schema: { example: { data: { ...{}, status: 'PENDING', attemptNumber: 2 } } },
  })
  @Roles(Role.STUDENT)
  @UseGuards(RolesGuard)
  async resubmit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') requestId: string,
    @Body() dto: CreateVerificationRequestDto,
  ) {
    return { data: await this.verificationService.resubmit(user.id, requestId, dto) };
  }

  @Get('admin/verification-requests')
  @ApiOperation({ summary: 'List pending verification requests for moderators and admins' })
  @ApiResponse({
    status: 200,
    description: 'Pending verification queue.',
    schema: {
      example: {
        data: [
          {
            id: 'VER-01',
            userId: 'STU-01',
            universityId: 'UNI-01',
            studentIdNumber: 'DEMO-PENDING-0001',
            status: 'PENDING',
          },
        ],
      },
    },
  })
  @Roles(Role.MODERATOR, Role.ADMIN)
  @UseGuards(RolesGuard)
  async queue() {
    return { data: await this.verificationService.listQueue() };
  }

  @Post('admin/verification-requests/:id/approve')
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiOperation({ summary: 'Approve a pending student verification request' })
  @ApiResponse({
    status: 201,
    description: 'Student account becomes verified and active.',
    schema: {
      example: {
        data: {
          id: 'VER-01',
          status: 'APPROVED',
          reviewedById: 'ADM-01',
          reviewedAt: '2026-09-18T08:20:00.000Z',
        },
      },
    },
  })
  @Roles(Role.MODERATOR, Role.ADMIN)
  @UseGuards(RolesGuard)
  async approve(@CurrentUser() user: AuthenticatedUser, @Param('id') requestId: string) {
    return { data: await this.verificationService.approve(requestId, user.id) };
  }

  @Post('admin/verification-requests/:id/reject')
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiOperation({ summary: 'Reject a pending verification request with a required reason' })
  @ApiResponse({
    status: 201,
    description: 'Verification request rejected.',
    schema: {
      example: {
        data: {
          id: 'VER-01',
          status: 'REJECTED',
          rejectionReason: 'The demo student ID could not be verified.',
        },
      },
    },
  })
  @Roles(Role.MODERATOR, Role.ADMIN)
  @UseGuards(RolesGuard)
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') requestId: string,
    @Body() dto: RejectVerificationDto,
  ) {
    return { data: await this.verificationService.reject(requestId, user.id, dto.reason) };
  }
}
