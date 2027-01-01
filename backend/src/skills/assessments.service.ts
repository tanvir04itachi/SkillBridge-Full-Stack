import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { lockRow, sql } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { addMs, DAY_MS, todayInDhaka } from '@/common/utils/dates';
import { SkillAttempt, SkillQuestion, StudentSkill } from '@/database/entities/student.entities';
import { User } from '@/database/entities/user.entity';
import { SkillsService } from '@/skills/skills.service';

const COOLING_OFF_DAYS = 14;
const MAX_QUESTIONS = 10;
const SECONDS_PER_QUESTION = 60;
/** Allows for a slow connection at the end of the quiz. */
const GRACE_MS = 10_000;
const PASS_SCORE = 70;

export interface QuizAnswer {
  questionId: string;
  option: number;
}

/** Timed multiple-choice quizzes (FR-10). Correct answers never leave the server. */
@Injectable()
export class AssessmentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly skillsService: SkillsService,
  ) {}

  /** Starts an attempt, or returns the one that is still running. */
  async start(studentId: string, skillId: string) {
    return inTransaction(this.dataSource, async (manager) => {
      await lockRow(manager, User, { id: studentId }, 'Account');
      if (!(await manager.existsBy(StudentSkill, { studentId, skillId }))) {
        throw new NotFoundException('Add this skill to your profile first.');
      }
      const now = new Date();
      const last = await manager.findOne(SkillAttempt, {
        where: { studentId, skillId },
        order: { startedAt: 'DESC' },
      });
      if (last && !last.submittedAt && last.expiresAt > now) return this.view(manager, last);
      if (last && addMs(last.startedAt, COOLING_OFF_DAYS * DAY_MS) > now) {
        const next = todayInDhaka(addMs(last.startedAt, COOLING_OFF_DAYS * DAY_MS));
        throw new ConflictException(`You can take this quiz again on ${next}.`);
      }

      const questions = await sql<{ id: string }>(
        manager,
        `SELECT id FROM skill_questions WHERE skill_id = $1 AND is_active
         ORDER BY random() LIMIT $2`,
        [skillId, MAX_QUESTIONS],
      );
      if (questions.length === 0) {
        throw new NotFoundException('There is no quiz for this skill yet.');
      }
      const attempt = await manager.getRepository(SkillAttempt).save({
        studentId,
        skillId,
        questionIds: questions.map((question) => question.id),
        startedAt: now,
        expiresAt: addMs(now, questions.length * SECONDS_PER_QUESTION * 1000),
        submittedAt: null,
        score: null,
      });
      return this.view(manager, attempt);
    });
  }

  async submit(studentId: string, skillId: string, answers: QuizAnswer[]) {
    return inTransaction(this.dataSource, async (manager) => {
      await lockRow(manager, User, { id: studentId }, 'Account');
      const attempt = await manager.findOne(SkillAttempt, {
        where: { studentId, skillId },
        order: { startedAt: 'DESC' },
      });
      if (!attempt || attempt.submittedAt) {
        throw new ConflictException('Start the quiz before you submit answers.');
      }
      if (addMs(attempt.expiresAt, GRACE_MS) < new Date()) {
        throw new ConflictException(
          `The time for this quiz has ended. You can try again ${COOLING_OFF_DAYS} days after you started.`,
        );
      }
      if (answers.some((answer) => !attempt.questionIds.includes(answer.questionId))) {
        throw new BadRequestException('An answer does not belong to this quiz.');
      }
      const questions = await manager.findBy(SkillQuestion, { id: In(attempt.questionIds) });
      const correct = questions.filter((question) =>
        answers.some(
          (answer) => answer.questionId === question.id && answer.option === question.correctOption,
        ),
      ).length;
      const score = Math.round((correct / attempt.questionIds.length) * 100);
      await manager.update(SkillAttempt, attempt.id, { score, submittedAt: new Date() });
      const passed = score >= PASS_SCORE;
      if (passed) await this.skillsService.promote(manager, studentId, skillId, 'QUIZ_ASSESSED');
      return { attemptId: attempt.id, score, passed, passScore: PASS_SCORE };
    });
  }

  private async view(manager: EntityManager, attempt: SkillAttempt) {
    const questions = await manager.findBy(SkillQuestion, { id: In(attempt.questionIds) });
    return {
      attemptId: attempt.id,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      questions: attempt.questionIds.flatMap((id) => {
        const item = questions.find((question) => question.id === id);
        return item ? [{ id, question: item.question, options: item.options }] : [];
      }),
    };
  }
}
