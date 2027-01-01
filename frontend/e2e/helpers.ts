import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';

export const API = 'http://localhost:4100/api/v1';
export const PASSWORD = 'DemoPass!123';
/** Public demo value, the same as in the seed of the backend. */
const ADMIN_SECRET = 'SKILLBRIDGEDEMOADMINSECRET234567';

export const newEmail = () => `${randomUUID().slice(0, 12)}@example.test`;

/** Six-digit code of RFC 6238 for the demo administrator. */
export function adminCode(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...ADMIN_SECRET]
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
