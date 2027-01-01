import { expect, test } from '@playwright/test';

import { expectAccessible, expectNoSideways, logIn, logInAsStaff, SAMPLE_CARD } from './helpers';

test('a client edits the organisation profile', async ({ page }, info) => {
  const email = `client.${info.project.name === 'phone' ? 'two' : 'one'}@skillbridge.demo`;
  await logIn(page, email);
  await page.getByRole('link', { name: 'Organisation profile' }).click();
  await page.getByLabel('Website').fill('example.test');
  await page.getByLabel('About the organisation').fill('We print posters.\nSince 2020.');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByLabel('Website')).toHaveAccessibleDescription(/starts with https/);
  await expectAccessible(page);
  await page.getByLabel('Website').fill('https://example.test/shop');
  await page.getByLabel('Contact person').fill('Private Person');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Your profile is saved')).toBeVisible();

  await page.getByRole('link', { name: 'See it as a student' }).click();
  await expect(page.getByText('We print posters.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'https://example.test/shop' })).toHaveAttribute(
    'rel',
    /noopener/,
  );
  // A client is never called verified, and private details stay private.
  await expect(page.getByText('Email confirmed', { exact: true })).toBeVisible();
  await expect(page.getByText(/verified/i)).toHaveCount(0);
  await expect(page.getByText('Private Person')).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  await expectAccessible(page);
  await expectNoSideways(page);
});

test('visitors see a student profile without private details', async ({ page }) => {
  await page.goto('/students/STU-01');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Verified student', { exact: true })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('@');
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.goto('/students/STU-9999');
  await expect(page.getByText('This was not found.')).toBeVisible();
});

test('a student edits the profile and skills, and an administrator reviews them', async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'It changes the same demo student.');
  test.setTimeout(150_000);
  await logIn(page, 'student.three@example.test');
  await page.getByRole('link', { name: 'My skills' }).click();
  await expect(page.getByRole('heading', { name: /On your profile/ })).toBeVisible();

  // Adds a skill, changes its level and sends a certificate.
  const choose = page.getByLabel('Skill', { exact: true });
  await choose.selectOption({ label: 'Python' });
  await page.getByRole('button', { name: 'Add skill' }).click();
  const level = page.getByLabel('Level in Python');
  await expect(level).toHaveValue('BEGINNER');
  await expect(choose.getByRole('option', { name: 'Python' })).toHaveCount(0);
  await level.selectOption('ADVANCED');
  await page.getByRole('button', { name: 'Add a certificate for Python' }).click();
  await page.getByLabel('Certificate for Python', { exact: true }).setInputFiles(SAMPLE_CARD);
  await page.getByRole('button', { name: 'Send for checking' }).click();
  await expect(page.getByText('A moderator is checking your certificate.')).toBeVisible();

  // Proposes two skills.
  for (const name of ['Juggling', 'Podcast Editing']) {
    await page.getByLabel('Skill name').fill(name);
    await page.getByLabel('Category').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Propose skill' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Waiting');
  }
  await page.reload();
  await expect(level).toHaveValue('ADVANCED');
  await expectAccessible(page);
  await expectNoSideways(page);

  // The administrator decides about all three.
  const admin = await (await browser.newContext()).newPage();
  await logInAsStaff(admin, 'admin');
  await admin.getByRole('link', { name: 'Certificates and new skills' }).click();
  const item = (name: string) => admin.getByRole('listitem').filter({ hasText: name });
  await item('Python').locator('summary').click();
  await item('Python').getByRole('button', { name: 'Show the certificate' }).click();
  await expect(item('Python').getByRole('img')).toHaveJSProperty('naturalWidth', 860);
  await expectAccessible(admin);
  await expectNoSideways(admin);
  await item('Python').getByRole('button', { name: 'Approve' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByText('No certificates are waiting')).toBeVisible();
  await item('Juggling').locator('summary').click();
  await item('Juggling').getByLabel('Reason').fill('This is not a digital skill.');
  await item('Juggling').getByRole('button', { name: 'Reject' }).click();
  await expect(item('Juggling')).toHaveCount(0);
  await item('Podcast Editing').locator('summary').click();
  await item('Podcast Editing').getByRole('button', { name: 'Approve' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByText('No skills are proposed')).toBeVisible();

  // The administrator manages the list. A hidden skill can be shown again.
  await admin.goto('/admin/skills');
  await admin.getByRole('button', { name: 'Edit Podcast Editing' }).click();
  const edited = admin.getByRole('listitem').filter({ hasText: 'Podcast Editing' });
  await edited.getByLabel('Skill name').fill('Python');
  await edited.getByRole('button', { name: 'Save' }).click();
  await expect(edited.getByText('This name is already in the list')).toBeVisible();
  await expectAccessible(admin);
  await expectNoSideways(admin);
  await edited.getByLabel('Skill name').fill('Audio Editing');
  await edited.getByRole('button', { name: 'Save' }).click();
  await admin.getByRole('button', { name: 'Hide Audio Editing' }).click();
  await expect(admin.getByRole('listitem').filter({ hasText: 'Audio Editing' })).toContainText(
    'Hidden',
  );
  await page.reload();
  await expect(page.getByText('Not accepted. Reason: This is not a digital skill.')).toBeVisible();
  await expect(choose.getByRole('option', { name: 'Audio Editing' })).toHaveCount(0);
  await admin.getByRole('button', { name: 'Show Audio Editing again' }).click();
  await expect(admin.getByRole('button', { name: 'Hide Audio Editing' })).toBeVisible();
  await admin.getByLabel('Category name').fill('Music');
  await admin.getByRole('button', { name: 'Add category' }).click();
  await expect(admin.getByRole('heading', { name: 'Music' })).toBeVisible();

  // The public profile shows the checked certificate.
  await page.goto('/student/profile');
  await page.getByLabel('About you').fill('I design posters.');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Your profile is saved')).toBeVisible();
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.getByRole('link', { name: 'See it as a client' }).click();
  await expect(page.getByText('I design posters.')).toBeVisible();
  await expect(page.getByText('Advanced, certificate checked')).toBeVisible();

  // Removing asks first.
  await page.goto('/student/skills');
  await page.getByRole('button', { name: 'Remove Python' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(level).toHaveCount(0);

  // A new graduation date needs a new verification, and says so first.
  await page.goto('/student/profile');
  const date = page.getByLabel('Expected graduation date');
  await date.fill('2020-01-01');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(date).toHaveAccessibleDescription(/Choose a date after today\.$/);
  await date.fill('2036-06-30');
  await page.getByRole('button', { name: 'Save profile' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save and verify again?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await dialog.getByRole('button', { name: 'Save and verify again' }).click();
  await expect(page.getByText('come from your verification')).toBeVisible();
  await page.goto('/student/verification');
  await expect(page.getByText('Verify your details again')).toBeVisible();
});
