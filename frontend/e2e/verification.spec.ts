import { expect, test } from '@playwright/test';

import {
  expectAccessible,
  expectNoSideways,
  logIn,
  logInAsStaff,
  PASSWORD,
  SAMPLE_CARD,
} from './helpers';

/** The smallest file that a browser accepts as a PDF with one empty page. */
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

test('a moderator decides about students, who can correct their details', async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'A moderator code works only once.');
  test.setTimeout(90_000);

  // A rejected student reads the reason and sends corrected details.
  const student = await (await browser.newContext()).newPage();
  await logIn(student, 'rejected.student@example.test');
  await student.getByRole('link', { name: 'Open verification' }).click();
  await expect(student.getByText('Reason: Demo ID format did not match')).toBeVisible();
  await expectAccessible(student);
  await expectNoSideways(student);
  await student.getByLabel('Expected graduation date').fill('2020-01-01');
  const send = student.getByRole('button', { name: 'Send for checking' });
  await send.click();
  await expect(student.getByLabel('Student ID number')).toHaveAccessibleDescription(
    /Start with DEMO-/,
  );
  await expect(student.getByLabel('Expected graduation date')).toHaveAccessibleDescription(
    /Choose a date after today\.$/,
  );
  const picture = student.getByLabel('Picture of the ID card');
  await expect(picture).toHaveAccessibleDescription(/Choose a file\.$/);
  await picture.setInputFiles({
    name: 'card.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('GIF89a'),
  });
  await expect(picture).toHaveAccessibleDescription(/Choose a JPEG, PNG or PDF file\.$/);

  await student.getByLabel('Expected graduation date').fill('2035-12-31');
  await student.getByLabel('Student ID number').fill('DEMO-APPROVED-0002');
  // A text file with the name of a picture is found by the backend.
  await picture.setInputFiles({
    name: 'card.png',
    mimeType: 'image/png',
    buffer: Buffer.from('plain text'),
  });
  await send.click();
  await expect(student.getByText('This file is not a real JPEG, PNG or PDF')).toBeVisible();
  await picture.setInputFiles(SAMPLE_CARD);
  await send.click();
  await expect(student.getByText('This student ID is already used')).toBeVisible();
  await student.getByLabel('Student ID number').fill('DEMO-BROWSER-0002');
  await send.click();
  await expect(student.getByText('A moderator is checking your details')).toBeVisible();

  // The moderator looks at the picture and approves.
  await logInAsStaff(page, 'moderator');
  await expect(page.getByRole('link', { name: 'Simulated inbox' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Students to verify' }).click();
  await expect(page.getByRole('link', { name: 'Rejected Demo Student' })).toBeVisible();
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.getByRole('link', { name: 'Rejected Demo Student' }).click();
  await page.getByRole('button', { name: 'Show the ID card' }).click();
  const card = page.getByRole('img', { name: 'ID card of Rejected Demo Student' });
  await expect(card).toHaveJSProperty('naturalWidth', 860);
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.getByRole('button', { name: 'Approve' }).click();
  const dialog = page.getByRole('dialog', { name: 'Approve this student?' });
  await dialog.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('This student is approved')).toBeVisible();
  await student.reload();
  await expect(student.getByText('You are verified')).toBeVisible();

  // The next student is rejected with a reason, and answers with a PDF file.
  await page.getByRole('main').getByRole('link', { name: 'Back to the list' }).first().click();
  await page.getByRole('link', { name: 'Pending Demo Student' }).click();
  await expect(page.getByText('There is no picture.')).toBeVisible();
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByLabel('Reason')).toHaveAccessibleDescription(/Fill in this field\.$/);
  await page.getByLabel('Reason').fill('The picture is missing.');
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('This request was rejected')).toBeVisible();

  const pending = await (await browser.newContext()).newPage();
  await logIn(pending, 'pending.student@example.test');
  await pending.getByRole('link', { name: 'Open verification' }).click();
  await expect(pending.getByText('Reason: The picture is missing.')).toBeVisible();
  await pending.getByLabel('Picture of the ID card').setInputFiles({
    name: 'card.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(PDF),
  });
  await pending.getByRole('button', { name: 'Send for checking' }).click();
  await expect(pending.getByText('A moderator is checking your details')).toBeVisible();

  await page.getByRole('main').getByRole('link', { name: 'Back to the list' }).first().click();
  await page.getByRole('link', { name: 'Pending Demo Student' }).click();
  await page.getByRole('button', { name: 'Show the ID card' }).click();
  await expect(page.getByTitle('ID card of Pending Demo Student')).toBeVisible();

  // Somebody else decides first, and this page says so.
  await page.route('**/approve', (route) => route.fulfill({ status: 409, body: '{}' }));
  await page.getByRole('button', { name: 'Approve' }).click();
  await dialog.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('This request cannot be decided this way')).toBeVisible();
});

test('staff pages are closed to other accounts', async ({ page }) => {
  await page.goto('/dev/demo-accounts');
  await page.getByRole('button', { name: /client\.one@/ }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL('/dashboard');
  for (const path of [
    '/admin/verification',
    '/admin/verification/VER-01',
    '/dev/mail-inbox',
    '/student/verification',
    '/student/profile',
    '/student/skills',
    '/admin/skills',
    '/admin/skill-reviews',
  ]) {
    await page.goto(path);
    await expect(page.getByText('Your account is not allowed to do this')).toBeVisible();
  }
});
