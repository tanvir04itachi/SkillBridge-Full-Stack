import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { logIn } from './helpers';

const PAGES = [
  '/',
  '/how-it-works',
  '/terms',
  '/privacy',
  '/login',
  '/register',
  '/confirm-email',
  '/forgot-password',
  '/reset-password',
  '/missing-page',
];

async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
}

async function expectNoSideways(page: Page): Promise<void> {
  const extra = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  for (const width of [360, 768, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await extra(), `${page.url()} at ${width} px`).toBe(0);
  }
}

for (const language of ['en', 'bn']) {
  test(`every page is accessible and fits all screens (${language})`, async ({ page, context }) => {
    test.setTimeout(90_000);
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('404')) {
        problems.push(message.text());
      }
    });
    await context.addCookies([
      { name: 'skillbridge_language', value: language, url: 'http://localhost:3100' },
    ]);
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectAccessible(page);
      await expectNoSideways(page);
    }
    expect(problems).toEqual([]);
  });
}

test('the account page is accessible', async ({ page }) => {
  await logIn(page, 'client.two@skillbridge.demo');
  await expect(page.getByRole('table')).toBeVisible();
  await expectAccessible(page);
  await expectNoSideways(page);
  await page.getByRole('button', { name: 'Log out everywhere' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectAccessible(page);
});

test('changes the language and keeps what was typed', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('typed@example.test');
  await page.getByRole('button', { name: 'বাংলা' }).click();
  await expect(page.getByRole('heading', { name: 'লগ ইন' })).toBeVisible();
  await expect(page.getByLabel('ইমেইল')).toHaveValue('typed@example.test');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
});

test('the flyer explains escrow when a bid is torn off', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Nafis/ }).click();
  await expect(page.getByText('is now held for Nafis')).toBeVisible();
  await page.getByRole('button', { name: 'Choose again' }).click();
  await expect(page.getByText('Three students sent a bid')).toBeVisible();
});

test('keyboard users can skip to the content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

test('loads at most 200 KB of scripts for each page', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'The scripts are the same on a phone.');
  for (const path of ['/', '/login', '/register']) {
    let bytes = 0;
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setCacheDisabled', { cacheDisabled: true });
    const scripts = new Set<string>();
    session.on('Network.responseReceived', ({ requestId, type }) => {
      if (type === 'Script') scripts.add(requestId);
    });
    session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
      if (scripts.has(requestId)) bytes += encodedDataLength;
    });
    await page.goto(path, { waitUntil: 'networkidle' });
    info.annotations.push({
      type: 'script size',
      description: `${path} ${Math.round(bytes / 1024)} KB`,
    });
    console.log(`${path}: ${Math.round(bytes / 1024)} KB of scripts`);
    expect(bytes / 1024).toBeLessThan(200);
    await session.detach();
  }
});
