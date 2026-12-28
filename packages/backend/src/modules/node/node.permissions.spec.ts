import { NODE_PLACEMENT, type NodePlacement } from '@vault/common/constants';

import type { Node } from '../../entities/node.entity';

import {
  canCreateNode,
  canEditNode,
  canHeroNode,
  canSeeNode,
  isFlowOrLabType,
  isFlowType,
  isHiddenFromGuests,
  isLabType,
  isPostType,
  isProfileType,
} from './node.permissions';

const { FLOW, LAB, PROFILE } = NODE_PLACEMENT;

const node = (
  type: string,
  placement: NodePlacement | boolean,
  userId: number | null = 7,
): Pick<Node, 'type' | 'placement' | 'userId'> =>
  ({
    type,
    placement:
      placement === true ? FLOW : placement === false ? LAB : placement,
    userId,
  }) as Pick<Node, 'type' | 'placement' | 'userId'>;

const author = { id: 7, role: 'user' };
const stranger = { id: 8, role: 'user' };
const admin = { id: 9, role: 'admin' };
const guest = { id: 0, role: 'guest' };

describe('node permissions', () => {
  describe('type classification', () => {
    it('treats a promoted flow-listed type as flow', () => {
      expect(isFlowType(node('image', true))).toBe(true);
      expect(isLabType(node('image', true))).toBe(false);
    });

    it('treats an unpromoted flow-listed type as lab', () => {
      expect(isLabType(node('image', false))).toBe(true);
      expect(isFlowType(node('image', false))).toBe(false);
    });

    /** webm and boris are in neither list, so they are neither flow nor lab. */
    it('classifies webm and boris as neither', () => {
      for (const type of ['webm', 'boris']) {
        expect(isFlowOrLabType(node(type, true))).toBe(false);
        expect(isFlowOrLabType(node(type, false))).toBe(false);
      }
    });

    it('treats a profile placement as neither flow nor lab, but a post', () => {
      expect(isProfileType(node('image', PROFILE))).toBe(true);
      expect(isFlowOrLabType(node('image', PROFILE))).toBe(false);
      expect(isPostType(node('image', PROFILE))).toBe(true);
      expect(isPostType(node('boris', PROFILE))).toBe(false);
    });

    it('accepts every flow-listed type', () => {
      for (const type of ['image', 'video', 'text', 'audio']) {
        expect(isFlowOrLabType(node(type, true))).toBe(true);
      }
    });
  });

  describe('isHiddenFromGuests', () => {
    it('hides lab posts and boris', () => {
      expect(isHiddenFromGuests(node('image', false))).toBe(true);
      expect(isHiddenFromGuests(node('boris', false))).toBe(true);
      expect(isHiddenFromGuests(node('boris', true))).toBe(true);
    });

    it('shows flow and profile posts and webm', () => {
      expect(isHiddenFromGuests(node('image', true))).toBe(false);
      expect(isHiddenFromGuests(node('image', PROFILE))).toBe(false);
      expect(isHiddenFromGuests(node('webm', false))).toBe(false);
    });
  });

  describe('canCreateNode', () => {
    it('allows users and admins', () => {
      expect(canCreateNode(author)).toBe(true);
      expect(canCreateNode(admin)).toBe(true);
    });

    it('denies guests', () => {
      expect(canCreateNode(guest)).toBe(false);
      expect(canCreateNode({ id: 0, role: 'nonsense' })).toBe(false);
    });
  });

  describe('canEditNode', () => {
    it('allows the author', () => {
      expect(canEditNode(node('image', true), author)).toBe(true);
    });

    it('allows an admin who is not the author', () => {
      expect(canEditNode(node('image', true), admin)).toBe(true);
    });

    it('denies a different user', () => {
      expect(canEditNode(node('image', true), stranger)).toBe(false);
    });

    it('denies everyone on a type that is neither flow nor lab', () => {
      expect(canEditNode(node('boris', true), author)).toBe(false);
      expect(canEditNode(node('boris', true), admin)).toBe(false);
    });

    it('denies an author-less node to a non-admin', () => {
      expect(canEditNode(node('image', true, null), stranger)).toBe(false);
      expect(canEditNode(node('image', true, null), admin)).toBe(true);
    });

    it('allows editing a lab node', () => {
      expect(canEditNode(node('image', false), author)).toBe(true);
    });

    it('allows editing a profile node', () => {
      expect(canEditNode(node('image', PROFILE), author)).toBe(true);
      expect(canEditNode(node('image', PROFILE), stranger)).toBe(false);
    });
  });

  describe('canSeeNode', () => {
    const live = { ...node('image', true), deletedAt: null as Date | null };
    const deleted = { ...live, deletedAt: new Date() };
    const visitor = { id: 0, role: 'guest' };

    it('shows a live node to everyone', () => {
      for (const actor of [visitor, stranger, author, admin]) {
        expect(canSeeNode(live, actor)).toBe(true);
      }
    });

    it('shows a deleted node only to its author and admins', () => {
      expect(canSeeNode(deleted, author)).toBe(true);
      expect(canSeeNode(deleted, admin)).toBe(true);
      expect(canSeeNode(deleted, stranger)).toBe(false);
      expect(canSeeNode(deleted, visitor)).toBe(false);
    });

    it('never matches a visitor to a node without an author', () => {
      const orphan = { ...deleted, userId: 0 };

      expect(canSeeNode(orphan, visitor)).toBe(false);
    });

    it('hides a live lab node from visitors', () => {
      const lab = { ...node('image', LAB), deletedAt: null as Date | null };

      expect(canSeeNode(lab, visitor)).toBe(false);
      expect(canSeeNode(lab, stranger)).toBe(true);
    });
  });

  describe('canHeroNode', () => {
    it('allows only admins', () => {
      expect(canHeroNode(node('image', true), admin)).toBe(true);
      expect(canHeroNode(node('image', true), author)).toBe(false);
      expect(canHeroNode(node('image', true), guest)).toBe(false);
    });

    it('denies admins on a non-flow, non-lab type', () => {
      expect(canHeroNode(node('boris', true), admin)).toBe(false);
    });

    it('allows admins on a lab post', () => {
      expect(canHeroNode(node('image', false), admin)).toBe(true);
    });

    it('denies admins on a profile post', () => {
      expect(canHeroNode(node('image', PROFILE), admin)).toBe(false);
    });
  });
});
