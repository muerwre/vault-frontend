import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import type { DataSource } from 'typeorm';

import { authHeader, createTestApp, getDataSource } from './helpers/app';

const PASSWORD = 'spec-password';

describe('username history (integration)', () => {
  let app: INestApplication;
  let db: DataSource;
  let http: () => ReturnType<typeof request>;

  const stamp = Date.now();
  const first = `uh_${stamp}_first`;
  const second = `uh_${stamp}_second`;
  const third = `uh_${stamp}_third`;
  const other = `uh_${stamp}_other`;

  let renamerId: number;
  let otherId: number;

  /** Throwaway accounts; their history rows go with them on delete. */
  const makeUser = async (username: string): Promise<number> => {
    await db.query(
      `INSERT INTO user (username, password, email, role, is_activated, created_at, updated_at)
       VALUES (?, ?, ?, 'user', 1, NOW(), NOW())`,
      [username, await bcrypt.hash(PASSWORD, 4), `${username}@example.com`],
    );
    const [row] = await db.query('SELECT id FROM user WHERE username = ?', [
      username,
    ]);
    return Number(row.id);
  };

  const rename = (userId: number, username: string) =>
    http()
      .patch('/api/auth')
      .set(authHeader(userId))
      .send({ username, password: PASSWORD });

  const historyOf = async (userId: number): Promise<string[]> =>
    (
      await db.query(
        'SELECT username FROM username_history WHERE userId = ? ORDER BY username',
        [userId],
      )
    ).map((row: { username: string }) => row.username);

  beforeAll(async () => {
    app = await createTestApp();
    db = getDataSource(app);
    http = () => request(app.getHttpServer());

    renamerId = await makeUser(first);
    otherId = await makeUser(other);
  });

  afterAll(async () => {
    await db.query('DELETE FROM user_profile WHERE userId IN (?, ?)', [
      renamerId,
      otherId,
    ]);
    await db.query('DELETE FROM user WHERE id IN (?, ?)', [renamerId, otherId]);
    await app.close();
  });

  it('reserves the old name on rename', async () => {
    await rename(renamerId, second).expect(200);

    expect(await historyOf(renamerId)).toEqual([first]);
  });

  it('finds the profile by the old name, under the current one', async () => {
    const { body } = await http().get(`/api/users/${first}`).expect(200);

    expect(body.user.id).toBe(renamerId);
    expect(body.user.username).toBe(second);
  });

  it('matches the old name regardless of case', async () => {
    const { body } = await http()
      .get(`/api/users/${first.toUpperCase()}`)
      .expect(200);

    expect(body.user.username).toBe(second);
  });

  it("lists the user's nodes by the old name", async () => {
    await http().get(`/api/users/${first}/nodes`).expect(200);
  });

  describe('suggestions for a mention', () => {
    const suggest = async (search: string) =>
      (
        await http()
          .get('/api/users')
          .query({ search })
          .set(authHeader(otherId))
          .expect(200)
      ).body.users as {
        username: string;
        photo: string;
        former?: string[];
      }[];

    it('finds a user by a part of the old name, under the current one', async () => {
      expect(await suggest(`${stamp}_FIR`)).toEqual([
        { username: second, photo: '', former: [first] },
      ]);
    });

    it('names no former username when only the current one matches', async () => {
      expect(await suggest(second)).toEqual([{ username: second, photo: '' }]);
    });

    it('lists each user once', async () => {
      const names = (await suggest(`uh_${stamp}`)).map((it) => it.username);

      expect(names.sort()).toEqual([other, second].sort());
    });

    it('puts an exact former name before names that start with it', async () => {
      const id = await makeUser(`${first}_longer`);

      try {
        // seen more recently, so only the exact match puts the other first
        await db.query('UPDATE user SET last_seen = NOW() WHERE id = ?', [id]);

        expect((await suggest(first)).map((it) => it.username)).toEqual([
          second,
          `${first}_longer`,
        ]);
      } finally {
        await db.query('DELETE FROM user WHERE id = ?', [id]);
      }
    });

    it('leaves deleted users out', async () => {
      const id = await makeUser(`uh_${stamp}_deleted`);

      try {
        await db.query('UPDATE user SET deleted_at = NOW() WHERE id = ?', [id]);

        expect(await suggest(`uh_${stamp}_deleted`)).toEqual([]);
      } finally {
        await db.query('DELETE FROM user WHERE id = ?', [id]);
      }
    });

    it('says whether anyone else matches', async () => {
      const complete = async (search: string) =>
        (
          await http()
            .get('/api/users')
            .query({ search })
            .set(authHeader(otherId))
            .expect(200)
        ).body.complete;

      expect(await complete(first)).toBe(true);
      expect(await complete('')).toBe(false);
      expect((await suggest('')).length).toBe(5);
    });

    it('finds nobody by an emoji', async () => {
      expect(await suggest('😀')).toEqual([]);
    });

    it('takes wildcards literally', async () => {
      expect(await suggest(`uh%${stamp}`)).toEqual([]);
      expect(await suggest(`uh_${stamp}_firs_`)).toEqual([]);
    });

    it('is closed to guests', async () => {
      await http().get('/api/users').query({ search: first }).expect(401);
    });
  });

  it('does not let anyone else take the old name', async () => {
    const { body } = await rename(otherId, first).expect(400);

    expect(body.errors).toEqual({ username: expect.any(String) });
  });

  it('lets the owner take an old name back', async () => {
    await rename(renamerId, third).expect(200);
    expect(await historyOf(renamerId)).toEqual([first, second]);

    await rename(renamerId, first).expect(200);
    expect(await historyOf(renamerId)).toEqual([second, third]);
  });

  it('keeps no history for a change of case only', async () => {
    await rename(renamerId, first.toUpperCase()).expect(200);

    expect(await historyOf(renamerId)).toEqual([second, third]);

    await rename(renamerId, first).expect(200);
  });

  it('frees the names once the account is gone', async () => {
    const id = await makeUser(`uh_${stamp}_gone`);
    await rename(id, `uh_${stamp}_gone2`).expect(200);
    await db.query('DELETE FROM user WHERE id = ?', [id]);

    expect(await historyOf(id)).toEqual([]);
  });
});
