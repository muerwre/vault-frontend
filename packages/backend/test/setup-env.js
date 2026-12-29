const { mkdtempSync, rmSync } = require('fs');
const { tmpdir } = require('os');
const { join } = require('path');

/**
 * Keeps specs off the outside world whatever the developer's `.env.local` says:
 * no VK posts, no Telegram, no mail, no YouTube, no writes to real uploads.
 *
 * Runs before a spec's first import, because importing the app loads
 * `.env.local`; that never overrides a variable that is already set, a blank
 * one included. A spec that needs one of these sets it before booting the app.
 */
for (const key of [
  'NOTIFICATIONS_VK_API_KEY',
  'TELEGRAM_BOT_USERNAME',
  'TELEGRAM_TOKEN',
  'TELEGRAM_PROXY_URL',
  'SMTP_HOST',
  'GOOGLE_API_KEY',
  'YOUTUBE_PROXY_URL',
  'CACHE_EXTERNAL_MEDIA',
]) {
  process.env[key] = '';
}

process.env.CACHE_YOUTUBE_THUMBS = 'false';

const uploads = mkdtempSync(join(tmpdir(), 'vault-int-spec-'));
process.env.UPLOADS_PATH = uploads;
afterAll(() => rmSync(uploads, { recursive: true, force: true }));
