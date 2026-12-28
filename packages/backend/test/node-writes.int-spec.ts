import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import type { DataSource } from 'typeorm';

import {
  authHeader,
  clearNotificationsAbove,
  createTestApp,
  type DispatchWatermark,
  getDataSource,
  notificationWatermark,
  WIRE_DATE,
} from './helpers/app';
import { deleteFiles, makeFile, readFile } from './helpers/fixtures';

/**
 * Writes need their own rows: these specs mutate what they touch, so every
 * fixture is created here and removed afterwards rather than borrowing real data.
 */
describe('node writes (integration)', () => {
  let app: INestApplication;
  let db: DataSource;
  let notificationMark: DispatchWatermark;
  let http: () => ReturnType<typeof request>;

  let authorId: number;
  let strangerId: number;
  let adminId: number;
  const createdNodeIds: number[] = [];

  const makeNode = async (
    overrides: {
      type?: string;
      isPromoted?: boolean;
      userId?: number | null;
      deletedAt?: string | null;
      isHeroic?: boolean;
    } = {},
  ): Promise<number> => {
    const {
      type = 'image',
      isPromoted = true,
      userId = authorId,
      deletedAt = null,
      isHeroic = false,
    } = overrides;

    await db.query(
      `INSERT INTO node
        (title, type, blocks, files_order, is_public, is_promoted, is_heroic,
         created_at, updated_at, userId, deleted_at)
       VALUES (?, ?, '[]', '', 1, ?, ?, NOW(), NOW(), ?, ?)`,
      [
        `spec node ${Date.now()}`,
        type,
        isPromoted ? 1 : 0,
        isHeroic ? 1 : 0,
        userId,
        deletedAt,
      ],
    );
    const [row] = await db.query('SELECT LAST_INSERT_ID() AS id');
    const id = Number(row.id);
    createdNodeIds.push(id);

    return id;
  };

  const makeUser = async (role: 'user' | 'admin'): Promise<number> => {
    const username = `spec_${role}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await db.query(
      `INSERT INTO user (username, password, email, role, is_activated, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, NOW(), NOW())`,
      [username, await bcrypt.hash('x', 4), `${username}@example.com`, role],
    );
    const [row] = await db.query('SELECT id FROM user WHERE username = ?', [
      username,
    ]);

    return Number(row.id);
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = getDataSource(app);
    notificationMark = await notificationWatermark(db);
    http = () => request(app.getHttpServer());

    authorId = await makeUser('user');
    strangerId = await makeUser('user');
    adminId = await makeUser('admin');
  });

  afterAll(async () => {
    // Writes here fan out to whoever is subscribed in the seeded database.
    await clearNotificationsAbove(db, notificationMark);

    for (const id of createdNodeIds) {
      await db.query('DELETE FROM `like` WHERE nodeId = ?', [id]);
      await db.query('DELETE FROM node_view WHERE nodeId = ?', [id]);
      await db.query('DELETE FROM node WHERE id = ?', [id]);
    }
    for (const id of [authorId, strangerId, adminId]) {
      await db.query('DELETE FROM `like` WHERE userId = ?', [id]);
      await db.query('DELETE FROM node_view WHERE userId = ?', [id]);
      await db.query('DELETE FROM user WHERE id = ?', [id]);
    }
    await app.close();
  });

  describe('POST /nodes/:id/like', () => {
    it('toggles on and back off', async () => {
      const nodeId = await makeNode();

      const on = await http()
        .post(`/api/nodes/${nodeId}/like`)
        .set(authHeader(authorId))
        .expect(200);
      expect(on.body).toEqual({ is_liked: true });

      const off = await http()
        .post(`/api/nodes/${nodeId}/like`)
        .set(authHeader(authorId))
        .expect(200);
      expect(off.body).toEqual({ is_liked: false });
    });

    it('writes and removes the join row', async () => {
      const nodeId = await makeNode();

      await http().post(`/api/nodes/${nodeId}/like`).set(authHeader(authorId));
      let rows = await db.query(
        'SELECT * FROM `like` WHERE nodeId = ? AND userId = ?',
        [nodeId, authorId],
      );
      expect(rows).toHaveLength(1);

      await http().post(`/api/nodes/${nodeId}/like`).set(authHeader(authorId));
      rows = await db.query(
        'SELECT * FROM `like` WHERE nodeId = ? AND userId = ?',
        [nodeId, authorId],
      );
      expect(rows).toHaveLength(0);
    });

    it('is reflected in the node read', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/like`)
        .set(authHeader(strangerId));

      const { body } = await http()
        .get(`/api/nodes/${nodeId}`)
        .set(authHeader(strangerId))
        .expect(200);

      expect(body.node.is_liked).toBe(true);
      expect(body.node.like_count).toBe(1);
    });

    it('lets a different user like the same node independently', async () => {
      const nodeId = await makeNode();

      await http().post(`/api/nodes/${nodeId}/like`).set(authHeader(authorId));
      await http()
        .post(`/api/nodes/${nodeId}/like`)
        .set(authHeader(strangerId));

      const { body } = await http().get(`/api/nodes/${nodeId}`).expect(200);
      expect(body.node.like_count).toBe(2);
    });

    it('requires auth', async () => {
      const nodeId = await makeNode();

      await http().post(`/api/nodes/${nodeId}/like`).expect(401);
    });

    it('404s an unknown node', async () => {
      await http()
        .post('/api/nodes/99999999/like')
        .set(authHeader(authorId))
        .expect(404);
    });

    it('likes a deleted node only for its author or an admin', async () => {
      const deleted = await makeNode({ deletedAt: '2020-01-01 00:00:00' });

      await http()
        .post(`/api/nodes/${deleted}/like`)
        .set(authHeader(strangerId))
        .expect(404);

      const { body } = await http()
        .post(`/api/nodes/${deleted}/like`)
        .set(authHeader(authorId))
        .expect(200);
      expect(body).toEqual({ is_liked: true });
    });

    /** Likes do not depend on the node's type: Boris can be liked too. */
    it('likes a node of any type', async () => {
      const nodeId = await makeNode({ type: 'boris' });

      const { body } = await http()
        .post(`/api/nodes/${nodeId}/like`)
        .set(authHeader(authorId))
        .expect(200);

      expect(body).toEqual({ is_liked: true });
      const rows = await db.query('SELECT * FROM `like` WHERE nodeId = ?', [
        nodeId,
      ]);
      expect(rows).toHaveLength(1);
    });
  });

  describe('POST /nodes/:id/pin', () => {
    it('lets the author set the pin, leaving placement and hero alone', async () => {
      const nodeId = await makeNode({ isPromoted: false, isHeroic: true });

      const on = await http()
        .post(`/api/nodes/${nodeId}/pin`)
        .set(authHeader(authorId))
        .send({ is_pinned: true })
        .expect(200);
      expect(on.body).toEqual({ is_pinned: true });

      const [row] = await db.query(
        'SELECT is_pinned, is_promoted, is_heroic FROM node WHERE id = ?',
        [nodeId],
      );
      expect(Number(row.is_pinned)).toBe(1);
      expect(Number(row.is_promoted)).toBe(0);
      expect(Number(row.is_heroic)).toBe(1);

      const off = await http()
        .post(`/api/nodes/${nodeId}/pin`)
        .set(authHeader(authorId))
        .send({ is_pinned: false })
        .expect(200);
      expect(off.body).toEqual({ is_pinned: false });
    });

    it("lets an admin pin someone else's node", async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/pin`)
        .set(authHeader(adminId, 'admin'))
        .send({ is_pinned: true })
        .expect(200);
    });

    it('404s for anyone else', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/pin`)
        .set(authHeader(strangerId))
        .send({ is_pinned: true })
        .expect(404);
    });

    it('401s for a guest', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/pin`)
        .send({ is_pinned: true })
        .expect(401);
    });

    it('changes nothing on a repeated request', async () => {
      const nodeId = await makeNode();

      for (let i = 0; i < 2; i++) {
        const { body } = await http()
          .post(`/api/nodes/${nodeId}/pin`)
          .set(authHeader(authorId))
          .send({ is_pinned: true })
          .expect(200);

        expect(body).toEqual({ is_pinned: true });
      }
    });

    it('requires is_pinned as a boolean', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/pin`)
        .set(authHeader(authorId))
        .send({})
        .expect(400);
    });
  });

  describe('POST /nodes/:id/heroic', () => {
    it('lets an admin toggle the flag and persists it', async () => {
      const nodeId = await makeNode();

      const on = await http()
        .post(`/api/nodes/${nodeId}/heroic`)
        .set(authHeader(adminId, 'admin'))
        .expect(200);
      expect(on.body).toEqual({ is_heroic: true });

      const [row] = await db.query('SELECT is_heroic FROM node WHERE id = ?', [
        nodeId,
      ]);
      expect(Number(row.is_heroic)).toBe(1);

      const off = await http()
        .post(`/api/nodes/${nodeId}/heroic`)
        .set(authHeader(adminId, 'admin'))
        .expect(200);
      expect(off.body).toEqual({ is_heroic: false });
    });

    it('404s for a non-admin, including the author', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/heroic`)
        .set(authHeader(authorId))
        .expect(404);
    });

    it('lets an admin star a lab post for the lab heroes panel', async () => {
      const nodeId = await makeNode({ isPromoted: false });

      const { body } = await http()
        .post(`/api/nodes/${nodeId}/heroic`)
        .set(authHeader(adminId, 'admin'))
        .expect(200);

      expect(body).toEqual({ is_heroic: true });
    });

    it('404s for an admin on a type that is neither flow nor lab', async () => {
      const nodeId = await makeNode({ type: 'boris' });

      await http()
        .post(`/api/nodes/${nodeId}/heroic`)
        .set(authHeader(adminId, 'admin'))
        .expect(404);
    });

    it('requires auth', async () => {
      const nodeId = await makeNode();

      await http().post(`/api/nodes/${nodeId}/heroic`).expect(401);
    });
  });

  describe('POST /nodes/:id/profile-cell-view', () => {
    const flowCell = {
      display: 'single',
      show_description: false,
      dominant_color: '#123456',
    };

    const profileNodes = async () => {
      const [author] = await db.query(
        'SELECT username FROM user WHERE id = ?',
        [authorId],
      );
      const { body } = await http()
        .get(`/api/users/${author.username}/nodes`)
        .set(authHeader(authorId))
        .expect(200);

      return body.nodes as Array<{
        id: number;
        flow: typeof flowCell;
        has_profile_flow: boolean;
      }>;
    };

    it("gives the profile its own cell, leaving the flow's alone", async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/cell-view`)
        .set(authHeader(authorId))
        .send({ flow: flowCell })
        .expect(200);

      const { body } = await http()
        .post(`/api/nodes/${nodeId}/profile-cell-view`)
        .set(authHeader(authorId))
        .send({ flow: { display: 'quadro', show_description: true } })
        .expect(200);

      const own = {
        display: 'quadro',
        show_description: true,
        dominant_color: '#123456',
      };
      expect(body).toEqual({ flow: own, has_profile_flow: true });

      const read = await http().get(`/api/nodes/${nodeId}`).expect(200);
      expect(read.body.node.flow).toEqual(flowCell);

      const listed = (await profileNodes()).find((node) => node.id === nodeId);
      expect(listed).toMatchObject({ flow: own, has_profile_flow: true });
    });

    it("falls back to the flow's cell once reset", async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/cell-view`)
        .set(authHeader(authorId))
        .send({ flow: flowCell })
        .expect(200);
      await http()
        .post(`/api/nodes/${nodeId}/profile-cell-view`)
        .set(authHeader(authorId))
        .send({ flow: { display: 'vertical', show_description: false } })
        .expect(200);

      const { body } = await http()
        .post(`/api/nodes/${nodeId}/profile-cell-view`)
        .set(authHeader(authorId))
        .send({ flow: null })
        .expect(200);

      expect(body).toEqual({ flow: flowCell, has_profile_flow: false });

      const [row] = await db.query('SELECT settings FROM node WHERE id = ?', [
        nodeId,
      ]);
      expect(row.settings).toBeNull();

      const listed = (await profileNodes()).find((node) => node.id === nodeId);
      expect(listed).toMatchObject({ flow: flowCell, has_profile_flow: false });
    });

    it('rejects an unknown display', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/profile-cell-view`)
        .set(authHeader(authorId))
        .send({ flow: { display: 'huge', show_description: false } })
        .expect(400);
      await http()
        .post(`/api/nodes/${nodeId}/profile-cell-view`)
        .set(authHeader(authorId))
        .send({})
        .expect(400);
    });

    it('404s for anyone but the author or an admin', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/profile-cell-view`)
        .set(authHeader(strangerId))
        .send({ flow: { display: 'quadro', show_description: false } })
        .expect(404);
    });
  });

  describe('POST /nodes/:id/cell-view', () => {
    it('persists the flow settings for the author', async () => {
      const nodeId = await makeNode();
      const flow = {
        display: 'quadro',
        show_description: true,
        dominant_color: '#123456',
      };

      const { body } = await http()
        .post(`/api/nodes/${nodeId}/cell-view`)
        .set(authHeader(authorId))
        .send({ flow })
        .expect(200);

      expect(body.flow).toEqual(flow);

      const read = await http().get(`/api/nodes/${nodeId}`).expect(200);
      expect(read.body.node.flow).toEqual(flow);
    });

    it('allows an admin who is not the author', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/cell-view`)
        .set(authHeader(adminId, 'admin'))
        .send({ flow: { display: 'vertical', show_description: false } })
        .expect(200);
    });

    it('404s a different non-admin user', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/cell-view`)
        .set(authHeader(strangerId))
        .send({ flow: { display: 'single', show_description: false } })
        .expect(404);
    });

    /** Writes require a known variant, even though stored rows may hold `''`. */
    it('400s an empty or unknown display', async () => {
      const nodeId = await makeNode();

      for (const display of ['', 'sideways']) {
        await http()
          .post(`/api/nodes/${nodeId}/cell-view`)
          .set(authHeader(authorId))
          .send({ flow: { display, show_description: false } })
          .expect(400);
      }
    });

    it('400s a missing flow', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/cell-view`)
        .set(authHeader(authorId))
        .send({})
        .expect(400);
    });

    it('stores only the known flow keys', async () => {
      const nodeId = await makeNode();

      await http()
        .post(`/api/nodes/${nodeId}/cell-view`)
        .set(authHeader(authorId))
        .send({
          flow: {
            display: 'single',
            show_description: true,
            dominant_color: '#123456',
            injected: 'nope',
          },
        })
        .expect(200);

      const [row] = await db.query('SELECT flow FROM node WHERE id = ?', [
        nodeId,
      ]);
      expect(JSON.parse(row.flow)).toEqual({
        display: 'single',
        show_description: true,
        dominant_color: '#123456',
      });
    });

    it('accepts every known variant', async () => {
      const nodeId = await makeNode();

      for (const display of ['single', 'vertical', 'horizontal', 'quadro']) {
        await http()
          .post(`/api/nodes/${nodeId}/cell-view`)
          .set(authHeader(authorId))
          .send({ flow: { display, show_description: false } })
          .expect(200);
      }
    });
  });

  describe('DELETE /nodes/:id', () => {
    it('locks a node and returns the deletion timestamp', async () => {
      const nodeId = await makeNode();

      const { body } = await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'true' })
        .set(authHeader(authorId))
        .expect(200);

      expect(body.deleted_at).toMatch(WIRE_DATE);

      const [row] = await db.query('SELECT deleted_at FROM node WHERE id = ?', [
        nodeId,
      ]);
      expect(row.deleted_at).not.toBeNull();
    });

    it('hides a locked node from guests but keeps it for the author', async () => {
      const nodeId = await makeNode();

      await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'true' })
        .set(authHeader(authorId));

      await http().get(`/api/nodes/${nodeId}`).expect(404);
      await http()
        .get(`/api/nodes/${nodeId}`)
        .set(authHeader(authorId))
        .expect(200);
    });

    it('restores a locked node and reports a null timestamp', async () => {
      const nodeId = await makeNode();

      await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'true' })
        .set(authHeader(authorId));

      const { body } = await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'false' })
        .set(authHeader(authorId))
        .expect(200);

      expect(body.deleted_at).toBeNull();
      await http().get(`/api/nodes/${nodeId}`).expect(200);
    });

    /** Restoring requires finding an already-deleted row. */
    it('can restore a node that was already deleted', async () => {
      const nodeId = await makeNode({ deletedAt: '2020-01-01 00:00:00' });

      await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'false' })
        .set(authHeader(authorId))
        .expect(200);

      await http().get(`/api/nodes/${nodeId}`).expect(200);
    });

    it('treats a missing is_locked as a restore', async () => {
      const nodeId = await makeNode({ deletedAt: '2020-01-01 00:00:00' });

      const { body } = await http()
        .delete(`/api/nodes/${nodeId}`)
        .set(authHeader(authorId))
        .expect(200);

      expect(body.deleted_at).toBeNull();
    });

    it('reads is_locked as a flag: 1 locks, garbage is a 400', async () => {
      const nodeId = await makeNode();

      const { body } = await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: '1' })
        .set(authHeader(authorId))
        .expect(200);
      expect(body.deleted_at).toMatch(WIRE_DATE);

      await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'maybe' })
        .set(authHeader(authorId))
        .expect(400);
    });

    it('404s a different non-admin user', async () => {
      const nodeId = await makeNode();

      await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'true' })
        .set(authHeader(strangerId))
        .expect(404);
    });

    it('allows an admin to lock any flow node', async () => {
      const nodeId = await makeNode();

      await http()
        .delete(`/api/nodes/${nodeId}`)
        .query({ is_locked: 'true' })
        .set(authHeader(adminId, 'admin'))
        .expect(200);
    });

    it('requires auth', async () => {
      const nodeId = await makeNode();

      await http().delete(`/api/nodes/${nodeId}`).expect(401);
    });

    it('404s an unknown node', async () => {
      await http()
        .delete('/api/nodes/99999999')
        .set(authHeader(authorId))
        .expect(404);
    });
  });

  describe('a deleted node', () => {
    const DELETED = { deletedAt: '2020-01-01 00:00:00' };

    const makeComment = async (nodeId: number, userId = strangerId) => {
      await db.query(
        `INSERT INTO comment (text, files_order, userId, nodeId, created_at, updated_at)
         VALUES ('spec comment', '', ?, ?, NOW(), NOW())`,
        [userId, nodeId],
      );
      const [row] = await db.query('SELECT LAST_INSERT_ID() AS id');

      return Number(row.id);
    };

    const count = async (sql: string, params: unknown[]) => {
      const [row] = await db.query(`SELECT COUNT(*) AS c FROM ${sql}`, params);

      return Number(row.c);
    };

    it.each(['', '/comments', '/related'])(
      'reads GET /nodes/:id%s only for its author and admins',
      async (path) => {
        const nodeId = await makeNode(DELETED);
        await makeComment(nodeId);
        const url = `/api/nodes/${nodeId}${path}`;

        await http().get(url).expect(404);
        await http().get(url).set(authHeader(strangerId)).expect(404);
        await http().get(url).set(authHeader(authorId)).expect(200);
        await http().get(url).set(authHeader(adminId, 'admin')).expect(200);
      },
    );

    it('lists its comments to the author', async () => {
      const nodeId = await makeNode(DELETED);
      const commentId = await makeComment(nodeId);

      const { body } = await http()
        .get(`/api/nodes/${nodeId}/comments`)
        .set(authHeader(authorId))
        .expect(200);

      expect(body.comments.map((it: { id: number }) => it.id)).toEqual([
        commentId,
      ]);
    });

    it('is edited by its author and stays deleted', async () => {
      const nodeId = await makeNode({ ...DELETED, type: 'text' });
      const save = (uid: number) =>
        http()
          .post('/api/nodes')
          .set(authHeader(uid))
          .send({
            id: nodeId,
            title: 'edited',
            blocks: [{ type: 'text', text: 'x'.repeat(100) }],
          });

      await save(strangerId).expect(404);

      const { body } = await save(authorId).expect(200);
      expect(body.node.title).toBe('edited');
      expect(body.node.deleted_at).toMatch(WIRE_DATE);
    });

    /** The save reads the node, then waits for the row this holds. */
    it.each([
      ['erased', 'DELETE FROM node WHERE id = ?', 404, 0],
      ['restored', 'UPDATE node SET deleted_at = NULL WHERE id = ?', 200, 1],
    ])(
      'stays %s when an edit overlaps',
      async (_name, sql, status, liveRows) => {
        const nodeId = await makeNode({ ...DELETED, type: 'text' });
        const other = db.createQueryRunner();

        try {
          await other.startTransaction();
          await other.query(sql, [nodeId]);

          const saving = http()
            .post('/api/nodes')
            .set(authHeader(authorId))
            .send({
              id: nodeId,
              title: 'late',
              blocks: [{ type: 'text', text: 'x'.repeat(100) }],
            })
            .then((response) => response);

          await new Promise((resolve) => setTimeout(resolve, 500));
          await other.commitTransaction();

          expect((await saving).status).toBe(status);
        } finally {
          await other.release();
        }

        expect(await count('node WHERE id = ?', [nodeId])).toBe(liveRows);
        expect(
          await count('node WHERE id = ? AND deleted_at IS NULL', [nodeId]),
        ).toBe(liveRows);
      },
    );

    it('tells nobody when a comment on it is restored', async () => {
      const nodeId = await makeNode(DELETED);
      const commentId = await makeComment(nodeId);

      await db.query(
        `INSERT INTO notification_settings (userId, enabled, subscribed_to_comments)
         VALUES (?, 1, 1)`,
        [authorId],
      );
      await db.query('UPDATE user SET last_seen = NOW() WHERE id = ?', [
        authorId,
      ]);

      const restore = () =>
        http()
          .delete(`/api/nodes/${nodeId}/comments/${commentId}`)
          .query({ is_locked: 'false' })
          .set(authHeader(adminId, 'admin'))
          .expect(200);
      const told = () =>
        count(`user_notifications WHERE type = 'comment' AND itemId = ?`, [
          commentId,
        ]);

      try {
        await restore();
        expect(await told()).toBe(0);

        await db.query('UPDATE node SET deleted_at = NULL WHERE id = ?', [
          nodeId,
        ]);
        await restore();
        expect(await told()).toBe(1);
      } finally {
        await db.query('DELETE FROM notification_settings WHERE userId = ?', [
          authorId,
        ]);
      }
    });

    it('is pinned, starred and tagged, never by a stranger', async () => {
      const nodeId = await makeNode(DELETED);
      const send = (
        path: string,
        uid: number,
        body: object = {},
        role: 'user' | 'admin' = 'user',
      ) =>
        http()
          .post(`/api/nodes/${nodeId}/${path}`)
          .set(authHeader(uid, role))
          .send(body);

      await send('pin', authorId, { is_pinned: true }).expect(200);
      await send('pin', strangerId, { is_pinned: true }).expect(404);
      await send('heroic', adminId, {}, 'admin').expect(200);
      await send('heroic', authorId).expect(404);
      await send('tags', authorId, { tags: [] }).expect(200);
      await send('tags', strangerId, { tags: [] }).expect(404);
      await send('cell-view', authorId, {
        flow: { display: 'single', show_description: false },
      }).expect(200);
    });

    it('takes no new comments, and hides its own from commenters', async () => {
      const nodeId = await makeNode(DELETED);
      const commentId = await makeComment(nodeId);

      await http()
        .post(`/api/nodes/${nodeId}/comments`)
        .set(authHeader(authorId))
        .send({ text: 'hello' })
        .expect(404);
      await http()
        .post(`/api/nodes/${nodeId}/comments/${commentId}/likes`)
        .set(authHeader(strangerId))
        .send({ liked: true })
        .expect(404);
      await http()
        .delete(`/api/nodes/${nodeId}/comments/${commentId}`)
        .query({ is_locked: 'true' })
        .set(authHeader(strangerId))
        .expect(404);
    });

    describe('DELETE /nodes/:id/forever', () => {
      const erase = (
        nodeId: number,
        uid: number,
        role: 'user' | 'admin' = 'user',
      ) =>
        http()
          .delete(`/api/nodes/${nodeId}/forever`)
          .set(authHeader(uid, role));

      it('erases the node with everything on it and releases its files', async () => {
        const nodeId = await makeNode(DELETED);
        const commentId = await makeComment(nodeId);
        const fileId = await makeFile(db, authorId, 'image', {
          target: 'nodes',
        });

        try {
          await db.query('UPDATE node SET files_order = ? WHERE id = ?', [
            String(fileId),
            nodeId,
          ]);
          await db.query(
            'INSERT INTO node_files_file (nodeId, fileId) VALUES (?, ?)',
            [nodeId, fileId],
          );
          await db.query(
            'INSERT INTO comment_user_likes (commentId, userId) VALUES (?, ?)',
            [commentId, authorId],
          );
          await db.query(
            `INSERT INTO user_notifications (type, itemId, userId)
             VALUES ('comment', ?, ?), ('node', ?, ?)`,
            [commentId, authorId, nodeId, strangerId],
          );

          const { body } = await erase(nodeId, authorId).expect(200);
          expect(body).toEqual({ id: nodeId });

          expect(await count('node WHERE id = ?', [nodeId])).toBe(0);
          expect(await count('comment WHERE id = ?', [commentId])).toBe(0);
          expect(
            await count('comment_user_likes WHERE commentId = ?', [commentId]),
          ).toBe(0);
          expect(
            await count(
              `user_notifications WHERE (type = 'comment' AND itemId = ?)
                 OR (type = 'node' AND itemId = ?)`,
              [commentId, nodeId],
            ),
          ).toBe(0);
          expect((await readFile(db, fileId)).target).toBeNull();
        } finally {
          await deleteFiles(db, [fileId]);
        }
      });

      it('refuses a live node', async () => {
        const nodeId = await makeNode();

        await erase(nodeId, authorId).expect(400);
        expect(await count('node WHERE id = ?', [nodeId])).toBe(1);
      });

      it('404s a stranger, requires auth, and allows an admin', async () => {
        const nodeId = await makeNode(DELETED);

        await erase(nodeId, strangerId).expect(404);
        await http().delete(`/api/nodes/${nodeId}/forever`).expect(401);
        expect(await count('node WHERE id = ?', [nodeId])).toBe(1);

        await erase(nodeId, adminId, 'admin').expect(200);
      });
    });
  });
});
