import { test, expect, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const FULL_STACK = !!process.env.E2E_FULL_STACK;
const PASSWORD = 'Password123!';

function unique(prefix: string) {
  return `${prefix}${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

async function register(
  page: Page,
  input: { name: string; username: string; email: string; role?: 'Job seeker' | 'Company' },
) {
  await page.goto('/register');
  if (input.role === 'Company') {
    await page.getByRole('button', { name: 'Company' }).click();
  }
  await page.getByLabel('Full name').fill(input.name);
  await page.getByLabel('Username').fill(input.username);
  await page.getByLabel('Email').fill(input.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.getByRole('button', { name: 'Create account' }).click();
    try {
      await expect(page).toHaveURL(/\/feed$/, { timeout: 20_000 });
      return;
    } catch (error) {
      const throttled = await page.getByText(/too many requests/i).isVisible().catch(() => false);
      if (!throttled || attempt === 2) throw error;
      await page.waitForTimeout(61_000);
    }
  }
}

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/feed/, { timeout: 20_000 });
}

async function logout(page: Page) {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
}

function writePdf() {
  const dir = mkdtempSync(join(tmpdir(), 'quitin-e2e-'));
  const file = join(dir, 'cv.pdf');
  writeFileSync(file, '%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  return file;
}

test.describe('Public visitor journey', () => {
  test('A. a new visitor can open the homepage and reach auth pages', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: /QUITIN/ }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Log in' }).first().click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Join QUITIN' })).toBeVisible();
  });

  test('N. a logged-out visitor cannot open protected routes', async ({ page }) => {
    await page.goto('/feed');
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/jobs');
    await expect(page).toHaveURL(/\/login/);
  });

  test('Q. the landing page stays usable on a mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Get started' }).first()).toBeVisible();
  });
});

test.describe('Authenticated journeys', () => {
  test.skip(!FULL_STACK, 'Set E2E_FULL_STACK=1 with the backend running to execute.');

  test('B-F. register, navigate, refresh, and stay signed in', async ({ page }) => {
    const id = unique('nav');
    await register(page, {
      name: 'Journey User',
      username: id,
      email: `${id}@example.com`,
    });

    await page.goto('/jobs');
    await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
    await page.goto('/notifications');
    await expect(page.getByRole('heading', { name: /Notifications/i })).toBeVisible();
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: /Settings/i })).toBeVisible();

    await page.goto('/feed');
    await page.reload();
    await expect(page).toHaveURL(/\/feed/);
    await expect(page.getByPlaceholder('Share an update, a project or an idea…')).toBeVisible();
  });

  test('C. a seeded user can log in', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('ada@quitin.dev');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/feed/, { timeout: 20_000 });
    await expect(page.getByPlaceholder('Share an update, a project or an idea…')).toBeVisible();
  });

  test('G. a user can edit their profile headline', async ({ page }) => {
    const id = unique('edit');
    await register(page, {
      name: 'Profile Editor',
      username: id,
      email: `${id}@example.com`,
    });
    await page.goto('/settings');
    await expect(page.getByLabel('Full name')).toHaveValue('Profile Editor');
    await page.getByLabel('Headline').fill('E2E headline');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Profile updated')).toBeVisible({ timeout: 10_000 });
    await page.goto(`/profile/${id}`);
    await expect(page.getByText('E2E headline')).toBeVisible();
  });

  test('H-I. a user can create a post, react, and comment', async ({ page }) => {
    const id = unique('post');
    const body = `E2E post ${id}`;
    await register(page, {
      name: 'Poster',
      username: id,
      email: `${id}@example.com`,
    });
    await page.getByPlaceholder('Share an update, a project or an idea…').click();
    await page.getByPlaceholder('Share an update, a project or an idea…').fill(body);
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(page.getByText(body)).toBeVisible({ timeout: 10_000 });

    const post = page.locator('article').filter({ hasText: body });
    await post.getByRole('button', { name: 'Like' }).click();
    await post.getByRole('button', { name: 'Comment' }).click();
    await post.getByPlaceholder('Write a comment…').fill('Nice update');
    await post.getByRole('button', { name: 'Post comment' }).click();
    await expect(post.getByText('Nice update')).toBeVisible();
  });

  test('J. a user can search the network', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('ada@quitin.dev');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/feed/, { timeout: 20_000 });
    await page.goto('/search?q=linus');
    await expect(page.getByRole('heading', { name: 'Search QUITIN' })).toBeVisible();
    await expect(page.getByRole('link', { name: /linus/i }).first()).toBeVisible({ timeout: 10_000 });
  });

  test('K-L. following another user creates a notification', async ({ page }) => {
    const follower = unique('fol');
    const target = unique('tgt');
    await register(page, {
      name: 'Target User',
      username: target,
      email: `${target}@example.com`,
    });
    await logout(page);

    await register(page, {
      name: 'Follower User',
      username: follower,
      email: `${follower}@example.com`,
    });
    await page.goto(`/profile/${target}`);
    await page.getByRole('button', { name: 'Follow' }).click();
    await expect(page.getByRole('button', { name: /Following|Requested/ })).toBeVisible();
    await logout(page);

    await login(page, `${target}@example.com`);
    await page.goto('/notifications');
    await expect(page.getByText(/follow/i).first()).toBeVisible({ timeout: 10_000 });
  });

  test('M. logout actually ends the session', async ({ page }) => {
    const id = unique('out');
    await register(page, {
      name: 'Logout User',
      username: id,
      email: `${id}@example.com`,
    });
    await logout(page);
    await page.goto('/feed');
    await expect(page).toHaveURL(/\/login/);
  });

  test('O-P. a company can publish a job and a seeker can apply', async ({ page }) => {
    const company = unique('co');
    const seeker = unique('sk');
    const title = `E2E Role ${company}`;

    await register(page, {
      name: 'E2E Studio',
      username: company,
      email: `${company}@example.com`,
      role: 'Company',
    });
    await page.goto('/jobs/new');
    await page.getByLabel('Job title').fill(title);
    await page.getByLabel('Location').fill('Remote');
    await page.getByLabel('Description').fill('Build and maintain the QUITIN test role.');
    await page.getByRole('button', { name: 'Publish job' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible({ timeout: 15_000 });
    const jobUrl = page.url();
    await logout(page);

    await register(page, {
      name: 'E2E Seeker',
      username: seeker,
      email: `${seeker}@example.com`,
    });
    await page.goto(jobUrl);
    await page.getByRole('link', { name: 'Start application' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Upload CV').setInputFiles(writePdf());
    await expect(page.getByText('cv.pdf')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Submit application' }).click();
    await expect(page.getByRole('heading', { name: 'Application submitted' })).toBeVisible({ timeout: 15_000 });
  });

  test('R. the feed shows an error when the API fails', async ({ page }) => {
    const id = unique('feed');
    await register(page, {
      name: 'Feed Error',
      username: id,
      email: `${id}@example.com`,
    });
    await page.route(/\/api\/posts(\?|$)/, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Feed is unavailable' }),
      }),
    );
    await page.goto('/feed');
    await expect(page.getByText('Could not load your feed')).toBeVisible({ timeout: 10_000 });
  });

  test('S. clearing the session cookie signs the user out', async ({ page, context }) => {
    const id = unique('sess');
    await register(page, {
      name: 'Session User',
      username: id,
      email: `${id}@example.com`,
    });
    await context.clearCookies();
    await page.goto('/feed');
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
  });

  test('T. an API error on jobs is shown instead of a blank page', async ({ page }) => {
    const id = unique('jobs');
    await register(page, {
      name: 'Jobs Error',
      username: id,
      email: `${id}@example.com`,
    });
    await page.route(/\/api\/jobs(\?|$)/, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Jobs are unavailable' }),
      }),
    );
    await page.goto('/jobs');
    await expect(page.getByText('Could not load jobs')).toBeVisible({ timeout: 10_000 });
  });
});
