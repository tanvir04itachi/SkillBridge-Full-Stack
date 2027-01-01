import { expect, test } from '@playwright/test';

import {
  createAccount,
  expectAccessible,
  expectNoSideways,
  logIn,
  logInAsStaff,
  newEmail,
  PASSWORD,
  SAMPLE_CARD,
} from './helpers';

test('goes from registration to login, password reset and verification', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The administrator code works only once.');
  test.setTimeout(90_000); // It may have to wait for a new two-factor code.
  const email = newEmail();
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Browser Student');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(`We sent a message to ${email}`)).toBeVisible();

  await logIn(page, email);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('confirm your email first');

  // The administrator opens the message in the simulated inbox.
  await logInAsStaff(page, 'admin');
  await page.getByRole('link', { name: 'Simulated inbox' }).click();
  const message = (subject: RegExp) =>
    page.getByRole('listitem').filter({ hasText: email }).filter({ hasText: subject });
  await message(/Confirm your/)
    .locator('summary')
    .click();
  await expectAccessible(page);
  await expectNoSideways(page);
  const confirmation = message(/Confirm your/).getByRole('link');
  await expect(confirmation).toHaveAttribute('href', /^\/confirm-email\?token=/);
  const inbox = await page.context().newPage();
  await inbox.goto('/dev/mail-inbox');
  await expect(inbox.getByRole('button', { name: 'Refresh' })).toBeVisible();
  await confirmation.click();
  await page.getByRole('button', { name: 'Confirm my email' }).click();
  await expect(page.getByText('Your email is confirmed')).toBeVisible();

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByText('Check your inbox')).toBeVisible();
  await inbox.getByRole('button', { name: 'Refresh' }).click();
  const resetMail = inbox.getByRole('listitem').filter({ hasText: email }).first();
  await resetMail.locator('summary').click();
  const reset = (await resetMail.getByRole('link').getAttribute('href'))!;
  expect(reset).toMatch(/^\/reset-password\?token=/);
  await inbox.goto('/dashboard');
  await inbox.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(inbox).toHaveURL('/');
  await inbox.close();
  await page.goto(reset);
  await page.getByLabel('New password').fill('NewDemoPass!456');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Your new password is saved')).toBeVisible();

  // The link works once.
  await page.goto(reset);
  await page.getByLabel('New password').fill('NewDemoPass!457');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('This link is not valid')).toBeVisible();

  await logIn(page, email, 'NewDemoPass!456');
  await expect(page.getByRole('heading', { name: 'Hello, Browser Student' })).toBeVisible();
  await page.getByRole('link', { name: 'Open verification' }).click();
  await page.getByLabel('University').selectOption({ index: 1 });
  await page.getByLabel('Student ID number').fill('DEMO-BROWSER-0001');
  await page.getByLabel('Expected graduation date').fill('2035-12-31');
  await page.getByLabel('Picture of the ID card').setInputFiles(SAMPLE_CARD);
  await page.getByRole('button', { name: 'Send for checking' }).click();
  await expect(page.getByText('You sent student ID DEMO-BROWSER-0001')).toBeVisible();
});

test('explains mistakes beside the field', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByLabel('Full name')).toHaveAccessibleDescription('Fill in this field.');
  await expect(page.getByLabel('Full name')).toBeFocused();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAccessibleDescription(
    /Use at least 10 characters\.$/,
  );

  await page.getByLabel('Full name').fill('Test Student');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password', { exact: true }).fill('Password123!');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('This password is too common')).toBeVisible();
});

test('refuses an email that is already used', async ({ page, request }) => {
  const email = newEmail();
  await createAccount(request, email);
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Second Person');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('An account could not be created')).toBeVisible();
});

test('protects the account page and returns to it after login', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL('/login?next=%2Fdashboard');
  await logIn(page, 'student.one@aiub.demo');
  await expect(page.getByRole('heading', { name: 'Hello, Ayesha Rahman' })).toBeVisible();

  // The session survives a page load, also in two tabs that start together.
  const second = await page.context().newPage();
  await Promise.all([page.reload(), second.goto('/dashboard')]);
  for (const tab of [page, second]) {
    await expect(tab.getByRole('heading', { name: 'Hello, Ayesha Rahman' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect(second).toHaveURL('/login?next=%2Fdashboard');
});

test('never follows a link to another website after login', async ({ page }) => {
  await page.goto('/login?next=//example.com');
  await page.getByLabel('Email').fill('client.one@skillbridge.demo');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL('/dashboard');
});

test('ends another session after a confirmation', async ({ page, browser }, info) => {
  const email =
    info.project.name === 'phone' ? 'student.two@sbit.demo' : 'student.three@example.test';
  const other = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) Firefox/140.0',
  });
  const otherPage = await other.newPage();
  await logIn(otherPage, email);
  await expect(otherPage).toHaveURL('/dashboard');

  await logIn(page, email);
  await page.getByRole('button', { name: 'End session on Firefox on Windows' }).click();
  const dialog = page.getByRole('dialog', { name: 'End this session?' });
  await expect(dialog).toContainText('Firefox on Windows will be logged out.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'End session on Firefox on Windows' }).click();
  await dialog.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByRole('button', { name: /End session on Firefox/ })).toHaveCount(0);
  await otherPage.reload();
  await expect(otherPage).toHaveURL(/\/login/);
  await other.close();
});

test('says what to do when the backend does not answer', async ({ page }) => {
  await page.route('**/api/v1/auth/login', (route) => route.abort());
  await logIn(page, 'client.one@skillbridge.demo');
  await expect(page.getByText('The server did not answer')).toBeVisible();
});

test('keeps the session when the backend is busy or unreachable', async ({ page }) => {
  await logIn(page, 'student.two@sbit.demo');
  await expect(page).toHaveURL('/dashboard');
  const refresh = '**/api/v1/auth/refresh';
  const retry = page.getByRole('button', { name: 'Try again' });
  await page.route(refresh, (route) => route.fulfill({ status: 429, json: {} }));
  await page.reload();
  await expect(retry).toBeVisible();
  await expect(page).toHaveURL('/dashboard');
  await page.unroute(refresh);
  await page.route(refresh, (route) => route.abort());
  await retry.click();
  await expect(page.getByText('The server did not answer')).toBeVisible();
  await page.unroute(refresh);
  await retry.click();
  await expect(page.getByRole('link', { name: 'My skills' })).toBeVisible();
});
