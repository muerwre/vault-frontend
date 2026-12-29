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
    const users = await fetch(`${API_URL}/users/${username}`);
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

  test('boris loads for members', async ({ page }) => {
    await page.goto('/boris');

    await expect(page).toHaveTitle(/Борис/);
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
        const [a, b] = [
          await dash.boundingBox(),
          await link(name).boundingBox(),
        ];

        expect(a!.width).toBeGreaterThan(10);
        expect(
          Math.abs(a!.x + a!.width / 2 - (b!.x + b!.width / 2)),
        ).toBeLessThan(2);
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

/** `@name` in the markdown editor; the suggestions themselves are mocked. */
test.describe('mentions in the editor', () => {
  test.skip(
    !process.env.E2E_JWT_SECRET,
    'set E2E_JWT_SECRET to the backend’s JWT_SECRET to run these',
  );

  test.beforeEach(async ({ page }) => {
    const node = await anyFlowNode();
    const username = node.user!.username!;
    const profile = await fetch(`${API_URL}/users/${username}`);
    const { user } = (await profile.json()) as { user: { id: number } };
    const token = tokenFor(user.id, username);

    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [authStorageKey(), JSON.stringify({ token, user: { username } })],
    );

    await page.goto(`/post${node.id}`);
  });

  test('a former username suggests and inserts the current one', async ({
    page,
  }) => {
    const searches: (string | null)[] = [];

    await page.route('**/api/users?*', (route) => {
      const search = new URL(route.request().url()).searchParams.get('search');
      searches.push(search);

      return route.fulfill({
        json: {
          users: [
            { username: 'Current', photo: '', former: ['oldname'] },
            // matches nothing that is typed below
            ...(search ? [] : [{ username: 'Other', photo: '' }]),
          ],
          complete: true,
        },
      });
    });

    const input = page.locator('form textarea, form .cm-content').first();
    await input.click();
    const editor = page.locator('form .cm-content').first();
    await expect(editor).toBeFocused();

    await editor.pressSequentially('hi @oldn', { delay: 20 });

    const option = page.getByRole('option');
    await expect(option).toHaveText(['currentoldname']);
    // debounced: one request for the whole word
    expect(searches).toEqual(['oldn']);

    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await expect(editor).toHaveText('hi @current');
    await expect(option).toHaveCount(0);

    // neither an email nor an "about" is a mention
    await editor.pressSequentially(' me@old.com ~5');
    await page.waitForTimeout(500);
    expect(searches).toEqual(['oldn']);

    // the older mark works the same and gives way to the current one
    await editor.pressSequentially(' ~');
    await expect(option).toHaveText(['current', 'other']);
    await page.waitForTimeout(150);
    // everyone who matches is known, so the list narrows without a request and
    // Enter picks from it at once
    await editor.pressSequentially('old');
    expect(await option.allTextContents()).toEqual(['currentoldname']);
    await page.keyboard.press('Enter');
    await expect(editor).toHaveText('hi @current me@old.com ~5 @current');
    expect(searches).toEqual(['oldn', '']);

    // in the middle of a name, the whole name is replaced
    await editor.pressSequentially(' @oame');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowLeft');
    }
    await editor.pressSequentially('ldn');
    await expect(option).toHaveCount(1);
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await expect(editor).toHaveText(
      'hi @current me@old.com ~5 @current @current',
    );

    // a strikethrough after a Cyrillic word is no mention
    const before = searches.length;
    await editor.pressSequentially(' ~~текст~');
    await page.waitForTimeout(500);
    expect(searches).toHaveLength(before);
    await editor.pressSequentially('~');

    // leaving before the answer comes keeps the list closed
    await editor.pressSequentially(' @old');
    await editor.blur();
    await page.waitForTimeout(700);
    await expect(option).toHaveCount(0);
    await editor.focus();
    await page.keyboard.press('ControlOrMeta+End');

    // Escape closes the list only: dialogs listen for its release
    await page.evaluate(() => {
      document.body.dataset.escapes = '0';
      document.addEventListener('keyup', ({ key }) => {
        if (key === 'Escape') {
          const { dataset } = document.body;
          dataset.escapes = `${Number(dataset.escapes) + 1}`;
        }
      });
    });
    const body = page.locator('body');

    await editor.pressSequentially(' ~old');
    await expect(option).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(option).toHaveCount(0);
    await expect(body).toHaveAttribute('data-escapes', '0');

    // right after typing plain text there is no list to close
    await editor.pressSequentially(' hi');
    await page.keyboard.press('Escape');
    await expect(body).toHaveAttribute('data-escapes', '1');
  });
});

/** The markdown editor of comments is heavy, so only typing members load it. */
test.describe('the comment form loads the markdown editor', () => {
  const EDITOR_CHUNK = /MarkdownEditorView/;

  test('for members, on focus and not on hover', async ({ page }) => {
    test.skip(
      !process.env.E2E_JWT_SECRET,
      'set E2E_JWT_SECRET to the backend’s JWT_SECRET to run this',
    );

    const node = await anyFlowNode();
    const username = node.user!.username!;
    const profile = await fetch(`${API_URL}/users/${username}`);
    const { user } = (await profile.json()) as { user: { id: number } };
    const token = tokenFor(user.id, username);

    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [authStorageKey(), JSON.stringify({ token, user: { username } })],
    );

    const chunks: string[] = [];
    page.on('request', (request) => {
      if (EDITOR_CHUNK.test(request.url())) {
        chunks.push(request.url());
      }
    });

    await page.goto(`/post${node.id}`);

    const textarea = page.locator('form textarea').first();
    const editor = page.locator('form .cm-content').first();

    await textarea.hover();
    await page.waitForTimeout(1000);
    expect(chunks).toEqual([]);
    await expect(textarea).toBeVisible();

    await textarea.click();
    await expect(editor).toBeFocused();
    expect(chunks).not.toEqual([]);

    await page.keyboard.type('hello');
    await expect(editor).toHaveText('hello');
  });

  test('never for guests, who keep a plain textarea', async ({ page }) => {
    const chunks: string[] = [];
    page.on('request', (request) => {
      if (EDITOR_CHUNK.test(request.url())) {
        chunks.push(request.url());
      }
    });

    const node = await anyFlowNode();
    await page.goto(`/post${node.id}`);

    const textarea = page.locator('form textarea').first();
    await textarea.click();
    await page.keyboard.type('hello');
    await page.waitForTimeout(1000);

    await expect(textarea).toBeFocused();
    await expect(textarea).toHaveValue('hello');
    expect(chunks).toEqual([]);
  });
});
