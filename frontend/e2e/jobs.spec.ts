import { expect, type Page, test } from '@playwright/test';

import { expectAccessible, expectNoSideways, logIn, SAMPLE_CARD } from './helpers';

const NEXT = 'Save and continue';
const DAY = '2035-06-30';

async function describeJob(page: Page, title: string, description: string): Promise<void> {
  await page.goto('/client/jobs/new');
  await page.getByLabel('Job title').fill(title);
  await page.getByLabel('Description').fill(description);
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByRole('heading', { name: 'Which skills does it take?' })).toBeFocused();
}

async function chooseSkills(page: Page): Promise<void> {
  await page.getByLabel('Category').selectOption({ label: 'Design' });
  await page.getByLabel('Add a skill').selectOption({ label: 'Figma' });
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByRole('heading', { name: 'What does it pay' })).toBeVisible();
}

async function setBudget(page: Page): Promise<void> {
  await page.getByLabel('Lowest price').fill('1,500');
  await page.getByLabel('Highest price').fill('২৫০০.৫');
  await page.getByLabel('Deadline').fill(DAY);
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByRole('heading', { name: 'Check your job' })).toBeVisible();
}

const publish = async (page: Page): Promise<void> => {
  await page.getByLabel('I confirm that my job follows this rule.').check();
  await page.getByRole('button', { name: 'Publish job' }).click();
};

test('a visitor searches, filters and opens a job', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'See open jobs' }).click();
  const jobs = page.getByRole('article');
  await expect(jobs.first()).toBeVisible();
  await expect(page.getByLabel('Sort by').getByRole('option')).toHaveCount(3);

  // A small spelling mistake still finds the job (FR-12.4).
  const words = page.getByLabel('What are you looking for?');
  await words.fill('a');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(words).toHaveAccessibleDescription(/2 characters/);
  await words.fill('school librarys');
  await page.getByText('More filters').click();
  await page.getByLabel('Pays at least').fill('lots');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByLabel('Pays at least')).toHaveAccessibleDescription(/amount in taka/);
  await page.getByLabel('Pays at least').fill('3000');
  await page.getByLabel('Skill', { exact: true }).selectOption({ label: 'Content Writing' });
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/q=school\+librarys.*min=3000/);
  await expect(jobs).toHaveCount(1);
  await expect(jobs).toContainText('৳ 1,000.00 to ৳ 3,500.00');

  // The address keeps the search, and damaged values in it do no harm.
  await page.reload();
  await expect(jobs).toHaveCount(1);
  await expect(page.getByLabel('Skill', { exact: true })).toHaveValue(/SKL-/);
  await expectAccessible(page);
  await page.getByLabel('Pays at least').fill('9000');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('No open job matches')).toBeVisible();
  await page.goBack();
  await expect(jobs).toHaveCount(1);
  await page.goto('/jobs?min=abc&sort=match_score&rating=9&before=x');
  await expect(jobs.first()).toBeVisible();

  await page.goto('/jobs?q=school+libraries');
  await jobs.getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/school libraries/);
  await expect(page.getByText('Email confirmed', { exact: true })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('@');
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.getByRole('main').getByRole('link', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/login\?next=%2Fjobs%2FJOB-/);
});

test('a student sorts jobs by fit and cannot post one', async ({ page }) => {
  await logIn(page, 'student.one@aiub.demo');
  await page.getByRole('navigation', { name: 'Your pages' }).getByText('Find jobs').click();
  await page.getByLabel('Sort by').selectOption('match_score');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText(/^Fits you \d+%\. Mostly because of/).first()).toBeVisible();
  await expectAccessible(page);
  await expectNoSideways(page);
  for (const path of ['/client/jobs', '/client/jobs/new']) {
    await page.goto(path);
    await expect(page.getByText('Your account is not allowed to do this')).toBeVisible();
  }
});

test('a client posts a job in four steps, changes it and cancels it', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(90_000);
  const isPhone = info.project.name === 'phone';
  const title = `Draw a map of the campus for ${isPhone ? 'phones' : 'desktops'}`;
  await logIn(page, `client.${isPhone ? 'two' : 'one'}@skillbridge.demo`);
  await page.getByRole('link', { name: 'Post a job' }).click();
  await page.getByLabel('Job title').fill('Short');
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByLabel('Job title')).toHaveAccessibleDescription(/at least 10/);
  await expectAccessible(page);
  await describeJob(
    page,
    title,
    'A friendly map with the library, the canteen and every gate.\nWe provide photos.',
  );

  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByLabel('Category')).toHaveAccessibleDescription(/Fill in/);
  await page.getByLabel('Category').selectOption({ label: 'Design' });
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByLabel('Add a skill')).toHaveAccessibleDescription(/at least one skill/);
  await page.getByLabel('Add a skill').selectOption({ label: 'Python' });
  await page.getByLabel('Add a skill').selectOption({ label: 'Illustration' });
  await page.getByLabel('Illustration: how important?').selectOption('5');
  await page.getByRole('button', { name: 'Remove Python' }).click();
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.getByRole('button', { name: NEXT }).click();

  // The draft opens again where it was left.
  await page.goto('/client/jobs');
  await page.getByLabel('Show').selectOption('DRAFT');
  await page.getByRole('link', { name: title }).click();
  await page.waitForURL(/JOB-/);
  const address = page.url();
  await page.getByRole('link', { name: 'Finish and publish' }).click();
  await page.getByLabel('Lowest price').fill('3000');
  await page.getByLabel('Highest price').fill('2000');
  await page.getByLabel('Deadline').fill('2020-01-01');
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByLabel('Deadline')).toHaveAccessibleDescription(/after today\.$/);
  await page.getByLabel('Deadline').fill(DAY);
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByLabel('Highest price')).toHaveAccessibleDescription(/not be lower/);
  await expectAccessible(page);
  await setBudget(page);

  // Visitors cannot open a draft.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(address);
  await expect(visitor.getByText('This was not found.')).toBeVisible();

  await page.getByLabel('Add a file').setInputFiles({
    name: 'run.exe',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('MZ no'),
  });
  await expect(page.getByText('This file type is not accepted.')).toBeVisible();
  await page.getByLabel('Add a file').setInputFiles(SAMPLE_CARD);
  await page.getByRole('button', { name: 'Remove sample-student-card.png' }).click();
  await expect(page.getByText('sample-student-card.png')).toHaveCount(0);
  await page.getByLabel('Add a file').setInputFiles(SAMPLE_CARD);
  await expect(page.getByText('sample-student-card.png')).toBeVisible();
  await page.getByRole('button', { name: 'Publish job' }).click();
  await expect(page.getByText('Confirm this rule to publish the job.')).toBeVisible();
  await expectAccessible(page);
  await expectNoSideways(page);
  await publish(page);
  await expect(page).toHaveURL(address);
  await expect(page.getByText('Your job is open for bids.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download sample-student-card.png' }).click();
  expect((await download).suggestedFilename()).toBe('sample-student-card.png');
  await expectAccessible(page);
  await expectNoSideways(page);

  await visitor.goto(`/jobs?q=${encodeURIComponent(title)}`);
  await visitor.getByRole('link', { name: title }).click();
  await expect(visitor.getByText('৳ 1,500.00 to ৳ 2,500.50')).toBeVisible();
  await expect(visitor.getByText('June 30, 2035')).toBeVisible();
  await expect(visitor.getByText('Log in to download the files.')).toBeVisible();

  // An open job can be changed, but not with words that need a check.
  await page.getByRole('link', { name: 'Edit job' }).click();
  await page.getByRole('link', { name: '1. Describe' }).click();
  await page.getByLabel('Description').fill('We pay outside the platform for this map. '.repeat(2));
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByText('These words are not allowed in an open job')).toBeVisible();
  await page.getByLabel('Description').fill('A simple map that shows the library and the gates.');
  await page.getByRole('button', { name: NEXT }).click();
  await expect(page.getByRole('heading', { name: 'Which skills' })).toBeVisible();

  await page.goto(address);
  await page.getByRole('button', { name: 'Stop taking bids' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Stop taking bids' }).click();
  await expect(page.getByText('Your job takes no more bids.')).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText('This job takes no more bids')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel job' }).click();
  await expect(page.getByRole('dialog')).toContainText(title);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel job' }).click();
  await expect(page.getByText('You cancelled this job.')).toBeVisible();
});

test('a job with forbidden words waits for a moderator', async ({ page }, info) => {
  const isPhone = info.project.name === 'phone';
  await logIn(page, `client.${isPhone ? 'two' : 'one'}@skillbridge.demo`);
  await expect(page).toHaveURL('/dashboard');
  await describeJob(
    page,
    'A poster with private payment',
    'We need one poster, and we pay outside the platform after the work is done.',
  );
  await chooseSkills(page);
  await setBudget(page);
  await publish(page);
  await expect(page.getByText('A moderator is checking the text.')).toBeVisible();
  const address = page.url();
  await page.goto(`/client${new URL(address).pathname}/edit`);
  await expect(page.getByText('This job cannot be changed.')).toBeVisible();

  if (!isPhone) {
    await page.goto('/jobs?q=mobile+prototype');
    await page.getByRole('article').getByRole('link').click();
    await expect(page.getByText('it already has bids')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit job' })).toHaveCount(0);
  }

  // Somebody else's open job cannot be changed either.
  await page.goto('/jobs?q=school+libraries');
  await page.getByRole('article').getByRole('link').click();
  await page.waitForURL(/JOB-/);
  await page.goto(`/client${new URL(page.url()).pathname}/edit`);
  if (!isPhone) await expect(page.getByText('This job cannot be changed.')).toBeVisible();
  await page.goto(address);
  await page.getByRole('button', { name: 'Cancel job' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel job' }).click();
  await expect(page.getByText('You cancelled this job.')).toBeVisible();
});
