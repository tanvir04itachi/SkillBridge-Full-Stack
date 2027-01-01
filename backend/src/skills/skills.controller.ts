import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Auth, CurrentActor, Staff } from '@/common/decorators/auth.decorator';
import { ReasonDto } from '@/common/dto/reason.dto';
import { Role } from '@/common/enums/role.enum';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { MAX_DOCUMENT_BYTES, UploadedContent } from '@/files/files.service';
import { AssessmentsService } from '@/skills/assessments.service';
import {
  AddSkillDto,
  NewCategoryDto,
  NewSkillDto,
  SubmitQuizDto,
  UpdateCategoryDto,
  UpdateSkillDto,
  UpdateSkillLevelDto,
} from '@/skills/skills.dto';
import { SkillsService } from '@/skills/skills.service';

@ApiTags('Skills')
@Controller()
export class SkillsController {
  constructor(
    private readonly skillsService: SkillsService,
    private readonly assessmentsService: AssessmentsService,
  ) {}

  @Get('skills')
  @ApiOperation({ summary: 'List categories with their skills' })
  async list() {
    return { data: await this.skillsService.listTaxonomy() };
  }

  @Post('me/student-skills')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Add a skill to my profile, up to 20' })
  async add(@CurrentActor() actor: UserActor, @Body() dto: AddSkillDto) {
    return { data: await this.skillsService.add(actor.id, dto.skillId, dto.level) };
  }

  @Patch('me/student-skills/:skillId')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Change my level for a skill' })
  async update(
    @CurrentActor() actor: UserActor,
    @Param('skillId') skillId: string,
    @Body() dto: UpdateSkillLevelDto,
  ) {
    return { data: await this.skillsService.updateLevel(actor.id, skillId, dto.level) };
  }

  @Delete('me/student-skills/:skillId')
  @Auth(Role.STUDENT)
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a skill from my profile' })
  async remove(@CurrentActor() actor: UserActor, @Param('skillId') skillId: string) {
    await this.skillsService.remove(actor.id, skillId);
  }

  @Post('me/student-skills/:skillId/certificate')
  @Auth(Role.STUDENT)
  @UseInterceptors(
    FileInterceptor('document', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { document: { type: 'string', format: 'binary' } } },
  })
  @ApiOperation({ summary: 'Upload a fake demo certificate for review' })
  async certificate(
    @CurrentActor() actor: UserActor,
    @Param('skillId') skillId: string,
    @UploadedFile() document?: UploadedContent,
  ) {
    return { data: await this.skillsService.uploadCertificate(actor.id, skillId, document) };
  }

  @Post('me/skill-proposals')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Propose a skill that is not in the list' })
  async propose(@CurrentActor() actor: UserActor, @Body() dto: NewSkillDto) {
    return { data: await this.skillsService.propose(actor.id, dto) };
  }

  @Get('skill-assessments/:skillId')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Start a timed quiz, or continue the one that is running' })
  async startQuiz(@CurrentActor() actor: UserActor, @Param('skillId') skillId: string) {
    return { data: await this.assessmentsService.start(actor.id, skillId) };
  }

  @Post('me/skill-assessments/:skillId/attempts')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Submit my quiz answers and get the score' })
  async submitQuiz(
    @CurrentActor() actor: UserActor,
    @Param('skillId') skillId: string,
    @Body() dto: SubmitQuizDto,
  ) {
    return { data: await this.assessmentsService.submit(actor.id, skillId, dto.answers) };
  }
}

@ApiTags('Skill administration')
@Controller('admin')
export class SkillsAdminController {
  constructor(private readonly skillsService: SkillsService) {}

  @Post('skills')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'Add a skill' })
  async createSkill(@CurrentActor() actor: UserActor, @Body() dto: NewSkillDto) {
    return { data: await this.skillsService.createSkill(dto, actor) };
  }

  @Patch('skills/:skillId')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'Rename, move or deactivate a skill' })
  async updateSkill(
    @CurrentActor() actor: UserActor,
    @Param('skillId') id: string,
    @Body() dto: UpdateSkillDto,
  ) {
    return { data: await this.skillsService.updateSkill(id, dto, actor) };
  }

  @Get('skill-categories')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'List all categories and skills, hidden ones too' })
  async taxonomy() {
    return { data: await this.skillsService.listTaxonomyForStaff() };
  }

  @Post('skill-categories')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'Add a skill category' })
  async createCategory(@CurrentActor() actor: UserActor, @Body() dto: NewCategoryDto) {
    return { data: await this.skillsService.createCategory(dto.name, actor) };
  }

  @Patch('skill-categories/:categoryId')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'Rename or deactivate a category' })
  async updateCategory(
    @CurrentActor() actor: UserActor,
    @Param('categoryId') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return { data: await this.skillsService.updateCategory(id, dto, actor) };
  }

  @Get('skill-proposals')
  @Staff()
  @ApiOperation({ summary: 'List proposed skills waiting for review' })
  async proposals(@Query() page: CursorPageQueryDto) {
    return this.skillsService.listProposals(page);
  }

  @Post('skill-proposals/:proposalId/approve')
  @Staff()
  @HttpCode(204)
  @ApiOperation({ summary: 'Approve a proposal and add the skill to the list' })
  async approveProposal(@CurrentActor() actor: UserActor, @Param('proposalId') id: string) {
    await this.skillsService.decideProposal(id, { approved: true }, actor);
  }

  @Post('skill-proposals/:proposalId/reject')
  @Staff()
  @HttpCode(204)
  @ApiOperation({ summary: 'Reject a proposal with a reason' })
  async rejectProposal(
    @CurrentActor() actor: UserActor,
    @Param('proposalId') id: string,
    @Body() dto: ReasonDto,
  ) {
    await this.skillsService.decideProposal(id, { approved: false, reason: dto.reason }, actor);
  }

  @Get('skill-certificates')
  @Staff()
  @ApiOperation({ summary: 'List certificates waiting for review. Open them through /files' })
  async certificates(@Query() page: CursorPageQueryDto) {
    return this.skillsService.listCertificates(page);
  }

  @Post('skill-certificates/:certificateId/approve')
  @Staff()
  @HttpCode(204)
  @ApiOperation({ summary: 'Approve a certificate' })
  async approveCertificate(@CurrentActor() actor: UserActor, @Param('certificateId') id: string) {
    await this.skillsService.decideCertificate(id, { approved: true }, actor);
  }

  @Post('skill-certificates/:certificateId/reject')
  @Staff()
  @HttpCode(204)
  @ApiOperation({ summary: 'Reject a certificate with a reason' })
  async rejectCertificate(
    @CurrentActor() actor: UserActor,
    @Param('certificateId') id: string,
    @Body() dto: ReasonDto,
  ) {
    await this.skillsService.decideCertificate(id, { approved: false, reason: dto.reason }, actor);
  }
}
