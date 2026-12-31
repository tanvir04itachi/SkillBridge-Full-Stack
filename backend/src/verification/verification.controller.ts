import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Request, Response } from 'express';

import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { Role } from '@/common/enums/role.enum';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { swaggerExamples } from '@/common/swagger/swagger-examples';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';
import { MAX_DOCUMENT_BYTES, UploadedContent } from '@/files/files.service';
import {
  CreateVerificationRequestDto,
  VerificationUploadDto,
} from '@/verification/dto/create-verification-request.dto';
import { RejectVerificationDto } from '@/verification/dto/reject-verification.dto';
import { VerificationService } from '@/verification/verification.service';

const documentUpload = () =>
  FileInterceptor('document', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } });

@ApiTags('Verification')
@ApiBearerAuth('access-token')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  @Post('me/verification-requests')
  @Roles(Role.STUDENT)
  @UseInterceptors(documentUpload())
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: VerificationUploadDto })
  @ApiOperation({ summary: 'Submit student verification with a fake demo document' })
  @ApiResponse({
    status: 201,
    description: 'Verification request created.',
    schema: { example: { data: swaggerExamples.verificationRequest } },
  })
  @ApiResponse({ status: 409, description: 'Already pending, or the student ID is in use.' })
  @ApiResponse({ status: 413, description: 'The document is larger than 10 MB.' })
  @ApiResponse({ status: 415, description: 'The document is not a JPEG, PNG or PDF file.' })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateVerificationRequestDto,
    @UploadedFile() document?: UploadedContent,
  ) {
    return { data: await this.verificationService.create(user.id, dto, document) };
  }

  @Get('me/verification-requests/current')
  @Roles(Role.STUDENT)
  @ApiOperation({ summary: 'Get my latest verification request' })
  @ApiResponse({
    status: 200,
    description: 'Latest request, or null when none exists.',
    schema: { example: { data: swaggerExamples.verificationRequest } },
  })
  async current(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.verificationService.current(user.id) };
  }

  @Post('me/verification-requests/:id/resubmit')
  @Roles(Role.STUDENT)
  @UseInterceptors(documentUpload())
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: VerificationUploadDto })
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiOperation({ summary: 'Resubmit my latest rejected request with a new document' })
  @ApiResponse({
    status: 201,
    description: 'New request created with the next attempt number.',
    schema: { example: { data: { ...swaggerExamples.verificationRequest, attemptNumber: 2 } } },
  })
  async resubmit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') requestId: string,
    @Body() dto: CreateVerificationRequestDto,
    @UploadedFile() document?: UploadedContent,
  ) {
    return { data: await this.verificationService.resubmit(user.id, requestId, dto, document) };
  }

  @Get('admin/verification-requests')
  @Roles(Role.MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'List pending requests, oldest first' })
  @ApiResponse({
    status: 200,
    description: 'One page of the verification queue.',
    schema: {
      example: {
        data: [swaggerExamples.staffVerificationRequest],
        meta: { nextCursor: null, hasMore: false },
      },
    },
  })
  async queue(@Query() query: CursorPageQueryDto) {
    return this.verificationService.listQueue(query);
  }

  @Get('admin/verification-requests/:id')
  @Roles(Role.MODERATOR, Role.ADMIN)
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiOperation({ summary: 'View one verification request' })
  @ApiResponse({
    status: 200,
    schema: { example: { data: swaggerExamples.staffVerificationRequest } },
  })
  async details(@Param('id') requestId: string) {
    return { data: await this.verificationService.getForStaff(requestId) };
  }

  @Get('admin/verification-requests/:id/document')
  @Roles(Role.MODERATOR, Role.ADMIN)
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiProduces('image/jpeg', 'image/png', 'application/pdf')
  @ApiOperation({ summary: 'View the submitted document. Every access is audit-logged' })
  async document(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') requestId: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { file, stream } = await this.verificationService.openDocument(requestId, {
      id: user.id,
      ipAddress: request.ip ?? null,
    });
    response.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(stream, {
      type: file.mimeType,
      length: file.sizeBytes,
      disposition: `inline; filename="${requestId}.${file.storageKey.split('.')[1]}"`,
    });
  }

  @Post('admin/verification-requests/:id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.MODERATOR, Role.ADMIN)
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiOperation({ summary: 'Approve a pending request' })
  @ApiResponse({
    status: 200,
    description: 'The student is verified until the graduation date.',
    schema: {
      example: { data: { ...swaggerExamples.staffVerificationRequest, status: 'APPROVED' } },
    },
  })
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') requestId: string,
    @Req() request: Request,
  ) {
    return {
      data: await this.verificationService.approve(requestId, {
        id: user.id,
        ipAddress: request.ip ?? null,
      }),
    };
  }

  @Post('admin/verification-requests/:id/reject')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.MODERATOR, Role.ADMIN)
  @ApiParam({ name: 'id', example: 'VER-01' })
  @ApiOperation({ summary: 'Reject a pending request with a reason' })
  @ApiResponse({
    status: 200,
    description: 'The student can correct the details and resubmit.',
    schema: {
      example: { data: { ...swaggerExamples.staffVerificationRequest, status: 'REJECTED' } },
    },
  })
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') requestId: string,
    @Req() request: Request,
    @Body() dto: RejectVerificationDto,
  ) {
    return {
      data: await this.verificationService.reject(
        requestId,
        { id: user.id, ipAddress: request.ip ?? null },
        dto.reason,
      ),
    };
  }
}
