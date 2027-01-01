import { expect, test } from '@playwright/test';

import { adminCode, API, createAccount, logIn, newEmail, PASSWORD } from './helpers';

test('goes from registration to login and password reset', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The administrator code works only once.');
  const email = newEmail();
  await page.goto('/register');
  await page.getByRole('radio', { name: /Hire a student/ }).check();
  await page.getByLabel('Full name').fill('Browser Client');
  await page.getByLabel('Organisation name').fill('Browser Shop');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(`We sent a message to ${email}`)).toBeVisible();

  await logIn(page, email);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('confirm your email first');

  // The administrator signs in with a second step, and reads the simulated inbox.
  await logIn(page, 'admin@skillbridge.demo');
  const answer = page.waitForResponse((r) => r.url().endsWith('/auth/login') && r.ok());
  await page.getByLabel('Two-factor code').fill(adminCode());
  await page.getByRole('button', { name: 'Log in' }).click();
  const token = (await (await answer).json()).data.accessToken as string;
  await expect(page.getByText('Administrator', { exact: true })).toBeVisible();
  const linkFor = async (path: string): Promise<string> => {
    const inbox = await page.request.get(`${API}/dev/mail-inbox?limit=100`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const { data } = (await inbox.json()) as { data: { recipientEmail: string; body: string }[] };
    const mail = data.find((item) => item.recipientEmail === email && item.body.includes(path));
    return mail?.body.match(/http\S+/)?.[0] ?? '';
  };
  const confirmation = await linkFor('/confirm-email');
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page).toHaveURL('/');

  await page.goto(confirmation);
  await page.getByRole('button', { name: 'Confirm my email' }).click();
  await expect(page.getByText('Your email is confirmed')).toBeVisible();

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByText('Check your inbox')).toBeVisible();
  const reset = await linkFor('/reset-password');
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
  await expect(page.getByRole('heading', { name: 'Hello, Browser Client' })).toBeVisible();
  await expect(page.getByText('Email confirmed', { exact: true })).toBeVisible();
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
