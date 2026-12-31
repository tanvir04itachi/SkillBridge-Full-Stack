import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';
import { UpdateUserDto } from '@/users/dto/update-user.dto';
import { UsersService } from '@/users/users.service';

@ApiTags('Account')
@ApiBearerAuth('access-token')
@Controller('me')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Get the authenticated user profile' })
  @ApiResponse({
    status: 200,
    description: 'Current user profile.',
    schema: {
      example: {
        data: {
          id: 'STU-01',
          email: 'student.one@aiub.demo',
          fullName: 'Demo Student One',
          role: 'STUDENT',
          status: 'ACTIVE',
          organizationName: null,
          emailConfirmedAt: '2026-09-18T08:00:00.000Z',
          verifiedAt: '2026-09-18T08:05:00.000Z',
          createdAt: '2026-09-18T08:00:00.000Z',
        },
      },
    },
  })
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    return { data: await this.usersService.getMe(user.id) };
  }

  @Patch()
  @ApiOperation({ summary: 'Update the authenticated user display name' })
  @ApiResponse({
    status: 200,
    description: 'Profile updated.',
    schema: {
      example: {
        data: {
          id: 'STU-01',
          email: 'student.one@aiub.demo',
          fullName: 'Updated Demo Name',
          role: 'STUDENT',
          status: 'ACTIVE',
          organizationName: null,
          emailConfirmedAt: '2026-09-18T08:00:00.000Z',
          verifiedAt: '2026-09-18T08:05:00.000Z',
          createdAt: '2026-09-18T08:00:00.000Z',
        },
      },
    },
  })
  async updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateUserDto) {
    const current = await this.usersService.findById(user.id);
    if (!current) {
      throw new Error('Authenticated user no longer exists.');
    }

    if (dto.fullName !== undefined) {
      current.fullName = dto.fullName.trim();
    }

    return { data: await this.usersService.toPublicUser(await this.usersService.save(current)) };
  }
}
