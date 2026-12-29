import { test, expect } from '@playwright/test';

test('public pages load without a session', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/QUITIN/i);

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Join QUITIN' })).toBeVisible();
});
