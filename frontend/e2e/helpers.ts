import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';

export const API = 'http://localhost:4100/api/v1';
export const PASSWORD = 'DemoPass!123';
export const SAMPLE_CARD = 'public/sample-student-card.png';
/** Public demo values, the same as in the seed of the backend. */
const STAFF_SECRETS = {
  admin: 'SKILLBRIDGEDEMOADMINSECRET234567',
  moderator: 'SKILLBRIDGEDEMOMODERATORKEY23456',
};

export const newEmail = () => `${randomUUID().slice(0, 12)}@example.test`;

/** Six-digit code of RFC 6238 for a demo staff account. Each code works once. */
function staffCode(who: keyof typeof STAFF_SECRETS): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...STAFF_SECRETS[who]]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const number = digest.readUInt32BE(digest[19]! & 15) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

export async function logIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

/** Uses the demo accounts page. Waits for the next code when another test used this one. */
export async function logInAsStaff(page: Page, who: keyof typeof STAFF_SECRETS): Promise<void> {
  await page.goto('/dev/demo-accounts');
  await page.getByRole('button', { name: `Use this account: ${who}@skillbridge.demo` }).click();
  await page.getByRole('button', { name: 'Log in' }).click();
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await page.getByLabel('Two-factor code').fill(staffCode(who));
    const answer = page.waitForResponse((response) => response.url().endsWith('/auth/login'));
    await page.getByRole('button', { name: 'Log in' }).click();
    if ((await answer).ok()) break;
    await page.waitForTimeout(30_500 - (Date.now() % 30_000));
  }
  await expect(page).toHaveURL('/dashboard');
}

export async function createAccount(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post(`${API}/auth/register`, {
    data: {
      role: 'CLIENT',
      email,
      password: PASSWORD,
      fullName: 'Browser Client',
      organizationName: 'Browser Shop',
      acceptedPolicies: true,
    },
  });
  expect(response.status()).toBe(201);
}

export async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
}

export async function expectNoSideways(page: Page): Promise<void> {
  const extra = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  for (const width of [360, 768, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await extra(), `${page.url()} at ${width} px`).toBe(0);
  }
}
