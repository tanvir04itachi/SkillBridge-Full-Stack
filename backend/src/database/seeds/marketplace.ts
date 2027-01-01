import { INestApplicationContext } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { ScheduledTasksService } from '@/admin/scheduled-tasks.service';
import { UserActor } from '@/common/types/actor.type';
import { addMs, DAY_MS } from '@/common/utils/dates';
import { ContractsService } from '@/contracts/contracts.service';
import { DeliveryService } from '@/contracts/delivery.service';
import { Skill, SkillCategory, SkillQuestion } from '@/database/entities/student.entities';
import { Job } from '@/database/entities/marketplace.entities';
import { User } from '@/database/entities/user.entity';
import { DEMO_CATALOGUE } from '@/database/seeds/catalogue';
import { BidsService } from '@/jobs/bids.service';
import { JobsService } from '@/jobs/jobs.service';
import { ConversationsService } from '@/messaging/conversations.service';
import { PaymentsService } from '@/payments/payments.service';
import { QueueService } from '@/platform/queue.service';
import { AssessmentsService } from '@/skills/assessments.service';
import { SkillsService } from '@/skills/skills.service';
import { DisputesService } from '@/trust/disputes.service';
import { ModerationService } from '@/trust/moderation.service';
import { ReviewsService } from '@/trust/reviews.service';
import { WithdrawalsService } from '@/wallet/withdrawals.service';

export interface DemoPeople {
  admin: User;
  moderator: User;
  students: User[];
  clients: User[];
}

interface DemoJob {
  client: UserActor;
  title: string;
  description: string;
  skill: string;
  budget: [number, number];
  days?: number;
}

const BDT = 100;
const PROPOSAL =
  'I have done similar work in my courses and personal projects. I will share a first version early and then improve it with your comments.';

const actorOf = ({ id, role }: User): UserActor => ({ id, role, ipAddress: null });

export async function seedCatalogue(dataSource: DataSource): Promise<void> {
  await dataSource.transaction(async (manager) => {
    for (const [categoryName, skills] of Object.entries(DEMO_CATALOGUE)) {
      const categories = manager.getRepository(SkillCategory);
      const category =
        (await categories.findOneBy({ name: categoryName })) ??
        (await categories.save({ name: categoryName }));
      for (const [name, questions] of Object.entries(skills)) {
        if (await manager.existsBy(Skill, { name })) continue;
        const skill = await manager.getRepository(Skill).save({ name, categoryId: category.id });
        for (const [question, options, correctOption] of questions) {
          await manager
            .getRepository(SkillQuestion)
            .save({ skillId: skill.id, question, options, correctOption });
        }
      }
    }
  });
}

/**
 * Builds the demo marketplace through the same services as the API, so every rating, balance
 * and ledger entry is real. Each story is skipped when its job already exists.
 */
export async function seedMarketplace(
  app: INestApplicationContext,
  people: DemoPeople,
): Promise<void> {
  const dataSource = app.get(DataSource);
  const jobs = app.get(JobsService);
  const bids = app.get(BidsService);
  const contracts = app.get(ContractsService);
  const delivery = app.get(DeliveryService);
  const payments = app.get(PaymentsService);
  const disputes = app.get(DisputesService);
  const reviews = app.get(ReviewsService);
  const conversations = app.get(ConversationsService);

  const admin = actorOf(people.admin);
  const [ayesha, nafis, tasnim] = people.students.map(actorOf);
  const [studio, foundation] = people.clients.map(actorOf);

  const draft = async (input: DemoJob): Promise<string> => {
    const skill = await dataSource.getRepository(Skill).findOneByOrFail({ name: input.skill });
    const job = await jobs.create(input.client, {
      title: input.title,
      description: input.description,
      categoryId: skill.categoryId,
      skills: [{ skillId: skill.id, weight: 4 }],
      budgetMinPoisha: input.budget[0] * BDT,
      budgetMaxPoisha: input.budget[1] * BDT,
      deadlineAt: addMs(new Date(), (input.days ?? 30) * DAY_MS).toISOString(),
    });
    return job.id;
  };
  const open = async (input: DemoJob): Promise<string> => {
    const id = await draft(input);
    await jobs.publish(input.client, id);
    return id;
  };
  const bid = async (student: UserActor, jobId: string, taka: number, deliveryDays = 7) =>
    bids.create(student, jobId, { amountPoisha: taka * BDT, deliveryDays, proposal: PROPOSAL });
  const award = async (input: DemoJob, student: UserActor, taka: number): Promise<string> => {
    const jobId = await open(input);
    const { id } = await bid(student, jobId, taka);
    return (await contracts.award(input.client, jobId, id)).id;
  };
  const start = async (input: DemoJob, student: UserActor, taka: number): Promise<string> => {
    const contractId = await award(input, student, taka);
    await payments.fund(input.client, randomUUID(), contractId, 'SUCCESS');
    return contractId;
  };
  const submit = async (student: UserActor, contractId: string): Promise<void> => {
    const buffer = Buffer.from('Demo result file. A real student would upload the finished work.');
    await delivery.submit(student, contractId, 'The work is ready. Please check the file.', [
      { originalname: 'result.txt', buffer, size: buffer.length },
    ]);
  };
  const complete = async (
    input: DemoJob,
    student: UserActor,
    taka: number,
    review: { rating: number; comment: string; clientRating: number },
  ): Promise<void> => {
    const contractId = await start(input, student, taka);
    await submit(student, contractId);
    await delivery.approve(input.client, randomUUID(), contractId, true);
    const { rating, comment, clientRating } = review;
    await reviews.create(input.client, contractId, { rating, comment });
    await reviews.create(student, contractId, {
      rating: clientRating,
      comment: 'Clear instructions and quick answers.',
    });
  };

  /** Runs one story unless its job is already there. */
  const story = async (input: DemoJob, run: (input: DemoJob) => Promise<unknown>) => {
    const { title, client } = input;
    if (await dataSource.manager.existsBy(Job, { title, clientId: client.id })) return;
    await run(input);
  };

  await seedSkills(app, [
    [ayesha, { React: 'ADVANCED', Figma: 'INTERMEDIATE' }],
    [nafis, { NestJS: 'ADVANCED', PostgreSQL: 'INTERMEDIATE', Python: 'INTERMEDIATE' }],
    [tasnim, { Figma: 'ADVANCED', Illustration: 'ADVANCED', 'Bangla Translation': 'BEGINNER' }],
  ]);

  // Completed contracts with reviews from both sides.
  await story(
    {
      client: studio,
      title: 'Build a landing page for a photo studio',
      description:
        'We need one responsive page that shows our services, prices and a contact section.',
      skill: 'React',
      budget: [2000, 6000],
    },
    (input) =>
      complete(input, ayesha, 5000, {
        rating: 5,
        comment: 'Clean work, delivered before the deadline.',
        clientRating: 5,
      }),
  );
  await story(
    {
      client: foundation,
      title: 'Fix accessibility problems on our website',
      description:
        'Our pages need better contrast, labels for forms and full keyboard support for all visitors.',
      skill: 'React',
      budget: [1500, 4000],
    },
    (input) =>
      complete(input, ayesha, 3000, {
        rating: 4,
        comment: 'Good result. One page needed a second look.',
        clientRating: 5,
      }),
  );
  await story(
    {
      client: studio,
      title: 'Create a booking API for studio sessions',
      description:
        'A small REST API that stores sessions, checks for double bookings and lists free times.',
      skill: 'NestJS',
      budget: [3000, 9000],
    },
    (input) =>
      complete(input, nafis, 8000, {
        rating: 4,
        comment: 'Works well and has clear documentation.',
        clientRating: 4,
      }),
  );
  await story(
    {
      client: foundation,
      title: 'Design icons for a reading app',
      description:
        'We need twelve simple icons in one style for a free reading app that is used by children.',
      skill: 'Illustration',
      budget: [1000, 3000],
    },
    (input) =>
      complete(input, tasnim, 2500, {
        rating: 5,
        comment: 'Lovely icons, exactly what we hoped for.',
        clientRating: 4,
      }),
  );

  // A closed dispute, in which the payment was split.
  await story(
    {
      client: foundation,
      title: 'Translate a health leaflet into Bangla',
      description:
        'Please translate a two-page leaflet about clean water into simple Bangla for rural readers.',
      skill: 'Bangla Translation',
      budget: [500, 1500],
    },
    async (input) => {
      const contractId = await start(input, tasnim, 1000);
      await submit(tasnim, contractId);
      const dispute = await disputes.raise(
        input.client,
        contractId,
        {
          reason: 'WORK_NOT_AS_AGREED',
          statement: 'The second page of the leaflet was not translated.',
        },
        [],
      );
      await disputes.addMessage(
        tasnim,
        String(dispute.id),
        'I misunderstood the scope and finished only the first page.',
        [],
      );
      await disputes.resolve(admin, randomUUID(), String(dispute.id), {
        outcome: 'SPLIT',
        releasedAmountPoisha: 500 * BDT,
        refundedAmountPoisha: 500 * BDT,
        workOwner: 'CLIENT',
        rationale: 'One of two pages was delivered, so half of the amount is paid.',
      });
    },
  );

  // Contracts that are still running, one for each state.
  await story(
    {
      client: studio,
      title: 'Add a photo gallery to our website',
      description:
        'The gallery should load quickly, work on phones and let visitors filter photos by event.',
      skill: 'React',
      budget: [2000, 5000],
    },
    async (input) => {
      const contractId = await start(input, ayesha, 4000);
      const { bidId } = await dataSource.manager
        .query(`SELECT bid_id AS "bidId" FROM contracts WHERE id = $1`, [contractId])
        .then((rows: { bidId: string }[]) => rows[0]);
      const conversation = await conversations.getForBid(ayesha, bidId);
      await conversations.send(ayesha, conversation.id, 'Hello! How many photos will there be?');
      await conversations.send(studio, conversation.id, 'About 200, in six groups.');
    },
  );
  await story(
    {
      client: foundation,
      title: 'Design a poster for a book donation day',
      description:
        'A colourful A3 poster in Bangla and English that invites families to donate used books.',
      skill: 'Figma',
      budget: [800, 2500],
    },
    async (input) => submit(tasnim, await start(input, tasnim, 2000)),
  );
  await story(
    {
      client: foundation,
      title: 'Build a donation report with Python',
      description:
        'A script that reads our monthly donation table and creates a clear summary with totals.',
      skill: 'Python',
      budget: [1000, 4000],
    },
    async (input) => {
      const contractId = await start(input, nafis, 3000);
      await dataSource.query(
        `UPDATE contracts SET deadline_at = now() - interval '1 hour' WHERE id = $1`,
        [contractId],
      );
    },
  );
  await story(
    {
      client: studio,
      title: 'Move customer records to PostgreSQL',
      description:
        'Move our customer list from a spreadsheet to a database and remove the double entries.',
      skill: 'PostgreSQL',
      budget: [2000, 7000],
    },
    async (input) => {
      const contractId = await start(input, nafis, 6000);
      await submit(nafis, contractId);
      await disputes.raise(
        input.client,
        contractId,
        {
          reason: 'WORK_NOT_AS_AGREED',
          statement: 'Many customers still appear twice in the new table.',
        },
        [],
      );
    },
  );
  await story(
    {
      client: studio,
      title: 'Design a price list for the studio',
      description:
        'One printable page with our packages and prices that follows the colours of our brand.',
      skill: 'Figma',
      budget: [500, 2000],
    },
    (input) => award(input, tasnim, 1500),
  );

  // Jobs without a contract, one for each state.
  await story(
    {
      client: studio,
      title: 'Create a mobile prototype for bookings',
      description:
        'A clickable prototype with five screens that shows how a customer books a photo session.',
      skill: 'Figma',
      budget: [1500, 5000],
    },
    async (input) => {
      const jobId = await open(input);
      await bid(ayesha, jobId, 4500);
      await bid(tasnim, jobId, 4000, 10);
    },
  );
  await story(
    {
      client: foundation,
      title: 'Write short articles about school libraries',
      description:
        'Five articles of about 400 words for our website, based on interviews that we provide.',
      skill: 'Content Writing',
      budget: [1000, 3500],
      days: 20,
    },
    open,
  );
  await story(
    {
      client: foundation,
      title: 'Create a search page for book lists',
      description:
        'Visitors should find books by title, age group and language on a fast and simple page.',
      skill: 'React',
      budget: [2000, 6000],
    },
    async (input) => {
      const jobId = await open(input);
      await bid(nafis, jobId, 5500);
      await jobs.closeBidding(input.client, jobId);
    },
  );
  await story(
    {
      client: studio,
      title: 'Draft: photo retouching for an album',
      description: 'We are still collecting the photos and will finish this description later on.',
      skill: 'Illustration',
      budget: [500, 1500],
    },
    draft,
  );
  await story(
    {
      client: studio,
      title: 'Enter old invoices into a table',
      description:
        'About 150 paper invoices need to be typed into a table with the date, name and amount.',
      skill: 'Data Entry',
      budget: [500, 1500],
    },
    async (input) => jobs.cancel(input.client, await open(input)),
  );
  await story(
    {
      client: foundation,
      title: 'Translate posters for a winter campaign',
      description:
        'Three short posters about warm clothes need a friendly translation into simple Bangla.',
      skill: 'Bangla Translation',
      budget: [500, 1200],
    },
    async (input) => {
      const jobId = await open(input);
      await dataSource.query(
        `UPDATE jobs SET deadline_at = now() - interval '1 minute' WHERE id = $1`,
        [jobId],
      );
    },
  );
  await story(
    {
      client: studio,
      title: 'Logo work that is waiting for a check',
      description:
        'This text says that we pay outside the platform, so a moderator has to check the job first.',
      skill: 'Figma',
      budget: [500, 1500],
    },
    async (input) => {
      await open(input);
      await seedWithdrawalsAndReport(app, admin, [ayesha, nafis]);
    },
  );

  // Applies due deadlines (expired job, overdue contract), then delivers all notifications.
  await app.get(ScheduledTasksService).runAll();
  while ((await app.get(QueueService).drain()) > 0);
}

async function seedSkills(
  app: INestApplicationContext,
  plan: [UserActor, Record<string, 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'>][],
): Promise<void> {
  const skillsService = app.get(SkillsService);
  const assessments = app.get(AssessmentsService);
  const dataSource = app.get(DataSource);
  for (const [student, skills] of plan) {
    if ((await skillsService.listForStudent(student.id)).length > 0) continue;
    for (const [index, [name, level]] of Object.entries(skills).entries()) {
      const skill = await dataSource.getRepository(Skill).findOneByOrFail({ name });
      await skillsService.add(student.id, skill.id, level);
      const questions = await dataSource
        .getRepository(SkillQuestion)
        .findBy({ skillId: skill.id, isActive: true });
      if (index > 0 || questions.length === 0) continue;
      await assessments.start(student.id, skill.id);
      await assessments.submit(
        student.id,
        skill.id,
        questions.map(({ id, correctOption }) => ({ questionId: id, option: correctOption })),
      );
    }
  }
}

async function seedWithdrawalsAndReport(
  app: INestApplicationContext,
  admin: UserActor,
  [first, second]: UserActor[],
): Promise<void> {
  const withdrawals = app.get(WithdrawalsService);
  const account = { provider: 'MOCK_MFS', accountNumber: '01000000000' };
  const paid = await withdrawals.request(first, randomUUID(), {
    ...account,
    amountPoisha: 1000 * BDT,
  });
  await withdrawals.approve(admin, randomUUID(), paid.id);
  await withdrawals.request(second, randomUUID(), { ...account, amountPoisha: 2000 * BDT });

  const [job] = await app
    .get(DataSource)
    .query(`SELECT id FROM jobs WHERE title = 'Write short articles about school libraries'`);
  await app.get(ModerationService).report(first, {
    targetType: 'JOB',
    targetId: job.id,
    reason: 'OTHER',
    details: 'The job does not say who owns the finished articles.',
  });
}
