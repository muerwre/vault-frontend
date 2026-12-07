import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import type { DataSource } from 'typeorm';

import { authHeader, createTestApp, getDataSource } from './helpers/app';

describe('user preferences (integration)', () => {
  let app: INestApplication;
  let db: DataSource;
  let http: () => ReturnType<typeof request>;
  let uid: number;
  let username: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = getDataSource(app);
    http = () => request(app.getHttpServer());

    username = `prefspec_${Date.now()}`;
    await db.query(
      `INSERT INTO user (username, password, email, role, is_activated, created_at, updated_at)
       VALUES (?, ?, ?, 'user', 1, NOW(), NOW())`,
      [username, await bcrypt.hash('x', 4), `${username}@example.com`],
    );
    const [row] = await db.query('SELECT LAST_INSERT_ID() AS id');
    uid = Number(row.id);
  });

  afterAll(async () => {
    await db.query('DELETE FROM user_profile WHERE userId = ?', [uid]);
    await db.query('DELETE FROM user WHERE id = ?', [uid]);
    await app.close();
  });

  it('starts every user with the defaults', async () => {
    const { body } = await http()
      .get('/api/auth')
      .set(authHeader(uid))
      .expect(200);

    expect(body.user.preferences).toEqual({
      superpowers: false,
      shelf: false,
      theme: null,
    });
  });

  it('changes only what is named, keeping the rest of the settings', async () => {
    await http()
      .patch('/api/auth')
      .set(authHeader(uid))
      .send({ nodes_view: 'lab' })
      .expect(200);

    await http()
      .patch('/api/auth/preferences')
      .set(authHeader(uid))
      .send({ shelf: true })
      .expect(200);

    const { body } = await http()
      .patch('/api/auth/preferences')
      .set(authHeader(uid))
      .send({ superpowers: true, theme: 'Horizon' })
      .expect(200);

    expect(body.user.preferences).toEqual({
      superpowers: true,
      shelf: true,
      theme: 'Horizon',
    });
    expect(body.user.nodes_view).toBe('lab');
  });

  it('refuses unknown names and values of the wrong kind', async () => {
    const { body } = await http()
      .patch('/api/auth/preferences')
      .set(authHeader(uid))
      .send({ shelf: 'yes', nope: true })
      .expect(400);

    expect(body.errors).toEqual({
      shelf: 'Неверное значение',
      nope: 'Нет такой настройки',
    });

    const after = await http().get('/api/auth').set(authHeader(uid));

    expect(after.body.user.preferences.shelf).toBe(true);
  });

  it('keeps preferences off public profiles and away from guests', async () => {
    const { body } = await http()
      .get(`/api/users/${username}`)
      .set(authHeader(uid))
      .expect(200);

    expect(JSON.stringify(body)).not.toContain('preferences');

    await http()
      .patch('/api/auth/preferences')
      .send({ shelf: true })
      .expect((res) => expect([401, 404]).toContain(res.status));
  });
});
