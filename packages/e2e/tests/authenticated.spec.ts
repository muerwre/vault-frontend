import { expect, test } from '@playwright/test';

import {
  anyFlowNode,
  anyLabNodeId,
  API_URL,
  authStorageKey,
  tokenFor,
  whoAmI,
} from '../helpers/api';

/**
 * Signed-in flows. The token is minted directly rather than typed into the
 * login form, so the suite needs no account with a known password — but it does
 * need the backend's signing secret.
 */

test.describe('authenticated pages', () => {
  test.skip(
    !process.env.E2E_JWT_SECRET,
    'set E2E_JWT_SECRET to the backend’s JWT_SECRET to run these',
  );

  let token: string;
  let username: string;

  test.beforeAll(async () => {
    const node = await anyFlowNode();
    username = node.user!.username!;

    // Mint against a real account, then confirm the backend accepts it —
    // otherwise a wrong secret would surface as a confusing page failure.
    const users = await fetch(
      `${API_URL}/users/${username}`,
    );
    const { user } = (await users.json()) as { user: { id: number } };

    token = tokenFor(user.id, username);
    expect(await whoAmI(token)).not.toBeNull();
  });

  test.beforeEach(async ({ page }) => {
    const key = authStorageKey();
    const value = JSON.stringify({ token, user: { username } });

    await page.addInitScript(
      ([storageKey, storageValue]) => {
        window.localStorage.setItem(storageKey, storageValue);
      },
      [key, value],
    );
  });

  test('the lab is reachable when signed in', async ({ page }) => {
    await page.goto('/lab');

    await expect(page).toHaveTitle(/Лаборатория/);
    await expect(page.locator('body')).not.toContainText('Application error');
  });

  /** Proves the token the app stores is the one the backend accepts. */
  test('the app recognises the session', async ({ page }) => {
    await page.goto('/');

    const authed = page.locator(`text=${username}`).first();
    await expect(authed).toBeVisible({ timeout: 15_000 });
  });

  test('the header dash follows the section, posts included', async ({
    page,
  }) => {
    const nav = page.getByRole('navigation').first();
    const link = (name: string) => nav.getByRole('link', { name });
    const dash = page.getByTestId('header-dash');

    /** How far the dash's centre is from the link's label, once settled. */
    const expectUnder = async (name: string) => {
      await expect(link(name)).toHaveAttribute('aria-current', 'true');
      await expect(async () => {
        const [a, b] = [await dash.boundingBox(), await link(name).boundingBox()];

        expect(a!.width).toBeGreaterThan(10);
        expect(Math.abs(a!.x + a!.width / 2 - (b!.x + b!.width / 2))).toBeLessThan(2);
      }).toPass();
    };

    await page.goto('/lab');
    await expectUnder('ЛАБ');

    await link('ФЛОУ').click();
    await expectUnder('ФЛОУ');

    const { id: flowId } = await anyFlowNode();
    await page.goto(`/post${flowId}`);
    await expectUnder('ФЛОУ');

    const labId = await anyLabNodeId(token);
    await page.goto(`/post${labId}`);
    await expectUnder('ЛАБ');

    // a profile is in no section
    await page.goto(`/@${username}`);
    await expect(link('ФЛОУ')).toBeVisible();
    await expect(nav.locator('[aria-current]')).toHaveCount(0);
    await expect(dash).toHaveCount(0);
  });
});
