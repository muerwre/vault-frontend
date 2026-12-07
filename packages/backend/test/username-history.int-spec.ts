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
