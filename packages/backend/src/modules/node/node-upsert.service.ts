import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FILE_TYPES,
  FLOW_NODE_TYPES,
  NODE_PLACEMENT,
  NODE_TYPES,
  UPLOAD_TARGETS,
  type NodePlacement,
  type NodeType,
} from '@vault/common/constants';
import { MEDIA_OWNER_TYPES, MEDIA_PRIORITIES } from '@vault/common/media';
import type { INodeBlock, INodeFlow, INodeSettings } from '@vault/common/types';
import { In, IsNull, Repository } from 'typeorm';

import { File } from '../../entities/file.entity';
import { Node } from '../../entities/node.entity';
import type { User } from '../../entities/user.entity';
import { MediaRefsService } from '../media/media-refs.service';
import { refsFromBlocks } from '../media/media.rules';
import { applyFileEdits } from '../upload/file-edits';

import {
  deriveDescription,
  deriveDominantColor,
  deriveThumbnail,
  filterBlocks,
  filterFiles,
  keptFiles,
  resolveSettings,
  truncateTitle,
  validateNodeContent,
} from './node.content';
import { canCreateNode, canEditNode, canSeeNode } from './node.permissions';

const PLACEMENTS: readonly number[] = Object.values(NODE_PLACEMENT);

/**
 * `is_promoted` is one of `NODE_PLACEMENT`. Older clients send a boolean,
 * meaning flow or lab. Anything else keeps the current placement.
 */
export const resolvePlacement = (
  body: Pick<NodeUpsertBody, 'is_promoted'> | undefined,
  current: NodePlacement,
): NodePlacement => {
  const value = body?.is_promoted;

  if (typeof value === 'boolean') {
    return value ? NODE_PLACEMENT.FLOW : NODE_PLACEMENT.LAB;
  }

  if (typeof value === 'number' && PLACEMENTS.includes(value)) {
    return value as NodePlacement;
  }

  return current;
};

/** What the client may send. Anything else in the body is ignored. */
export interface NodeUpsertBody {
  id?: number;
  title?: string;
  type?: string;
  is_public?: boolean;
  /** One of `NODE_PLACEMENT`; a boolean from older clients means flow/lab. */
  is_promoted?: NodePlacement | boolean;
  thumbnail?: string;
  description?: string;
  blocks?: INodeBlock[];
  cover?: { id?: number } | null;
  files?: Array<{ id?: number; metadata?: { title?: string } } | null>;
  flow?: INodeFlow;
  settings?: Partial<INodeSettings> | null;
}

export type UpsertFailure =
  | { kind: 'forbidden' }
  | { kind: 'not-found' }
  | { kind: 'wrong-type' }
  | { kind: 'invalid'; message: string };

export type UpsertResult =
  /** `created` distinguishes a new node from an edit, which must not re-notify. */
  | { ok: true; nodeId: number; created: boolean }
  | { ok: false; failure: UpsertFailure };

/** Only these types can be authored; `webm` and `boris` are not creatable. */
const CREATABLE_TYPES: readonly string[] = FLOW_NODE_TYPES;

/** Files a node may reference, regardless of node type. */
const NODE_FILE_TYPES = [FILE_TYPES.IMAGE, FILE_TYPES.AUDIO];

@Injectable()
export class NodeUpsertService {
  constructor(
    @InjectRepository(Node) private readonly nodes: Repository<Node>,
    @InjectRepository(File) private readonly files: Repository<File>,
    private readonly mediaRefs: MediaRefsService,
  ) {}

  /**
   * Creates a node, or updates one when `id` is supplied.
   *
   * Derived fields (`description`, `thumbnail`, `flow.dominant_color`) are
   * recomputed from the resolved content on every write, so they cannot be set
   * directly by a client.
   */
  async upsert(body: NodeUpsertBody, user: User): Promise<UpsertResult> {
    if (!canCreateNode(user)) {
      return { ok: false, failure: { kind: 'forbidden' } };
    }

    const id = Number(body?.id ?? 0);
    const isUpdate = Number.isFinite(id) && id > 0;

    let node: Node;

    if (isUpdate) {
      const existing = await this.nodes
        .createQueryBuilder('node')
        .where('node.id = :id', { id })
        .getOne();

      if (!existing || !canSeeNode(existing, user)) {
        return { ok: false, failure: { kind: 'not-found' } };
      }

      /**
       * Editing is gated on the *stored* type, so a node whose type is not
       * authorable cannot be edited even by its owner.
       */
      if (!CREATABLE_TYPES.includes(existing.type)) {
        return { ok: false, failure: { kind: 'wrong-type' } };
      }

      if (!canEditNode(existing, user)) {
        return { ok: false, failure: { kind: 'forbidden' } };
      }

      node = existing;
    } else {
      const type = String(body?.type ?? '');

      if (!CREATABLE_TYPES.includes(type)) {
        return { ok: false, failure: { kind: 'wrong-type' } };
      }

      node = this.nodes.create({
        type: type as NodeType,
        userId: user.id,
        // New nodes start visible and promoted; the body can override below.
        isPublic: true,
        placement: NODE_PLACEMENT.FLOW,
        blocks: [],
        filesOrder: [],
      });
    }

    const type = node.type;
    const previousFileIds = isUpdate ? [...(node.filesOrder ?? [])] : [];
    const previousCoverId = isUpdate ? node.coverId : null;

    const requestedFiles = await this.resolveFiles(type, body?.files ?? []);
    const blocks = filterBlocks(type, body?.blocks, requestedFiles);
    const resolvedFiles = keptFiles(type, requestedFiles, blocks);

    /**
     * Validated against the files that actually exist and match the node type,
     * rather than the types the client claimed — otherwise a bogus payload
     * silently produces an empty node.
     */
    const invalid = validateNodeContent(
      type,
      resolvedFiles,
      blocks,
      isUpdate ? (node.blocks ?? []) : [],
    );

    if (invalid) {
      return { ok: false, failure: { kind: 'invalid', message: invalid } };
    }

    const cover = await this.resolveCover(body?.cover);

    node.title = truncateTitle(String(body?.title ?? node.title ?? ''));
    node.blocks = blocks;
    node.filesOrder = resolvedFiles.map((file) => file.id);
    node.coverId = cover?.id ?? null;
    node.settings = resolveSettings(
      type,
      resolvedFiles,
      body?.settings,
      node.settings,
    );

    if (typeof body?.is_public === 'boolean') {
      node.isPublic = body.is_public;
    }

    node.placement = resolvePlacement(body, node.placement);

    // heroes are flow and lab only, and a profile-only node is in neither
    if (node.placement === NODE_PLACEMENT.PROFILE) {
      node.isHeroic = false;
    }

    node.description = deriveDescription(type, blocks, node.description ?? '');

    const pictures = {
      cover,
      released: await this.releasedUrls(
        previousFileIds.filter((fileId) => !node.filesOrder.includes(fileId)),
        previousCoverId && previousCoverId !== node.coverId
          ? previousCoverId
          : null,
      ),
    };
    const previousThumbnail = node.thumbnail ?? '';

    node.thumbnail = deriveThumbnail(
      type,
      resolvedFiles,
      blocks,
      previousThumbnail,
      pictures,
    );

    // A new text node shows its text on its flow cell. The submission page
    // has no switch for it, so what it sends is ignored; the cell's own menu
    // turns it off afterwards.
    const showsText = !isUpdate && type === NODE_TYPES.TEXT;

    const flow: INodeFlow = {
      display: body?.flow?.display ?? node.flow?.display ?? '',
      show_description:
        showsText ||
        (body?.flow?.show_description ?? node.flow?.show_description ?? false),
      dominant_color: deriveDominantColor(
        type,
        resolvedFiles,
        body?.flow?.dominant_color ?? node.flow?.dominant_color ?? '',
        pictures,
        previousThumbnail,
      ),
    };
    node.flow = flow;

    const saved = isUpdate
      ? await this.saveExisting(node)
      : await this.nodes.save(node);

    if (!saved) {
      return { ok: false, failure: { kind: 'not-found' } };
    }

    await this.setNodeFiles(saved.id, node.filesOrder);
    // A node may hold files its owner did not upload, so holding one gives no
    // right to edit it.
    await applyFileEdits(
      this.files,
      body?.files ?? [],
      resolvedFiles,
      user,
      [],
    );

    // Attached files belong to this node; files dropped from it are released.
    await this.setFilesTarget(node.filesOrder, UPLOAD_TARGETS.NODES);
    await this.setFilesTarget(
      previousFileIds.filter((fileId) => !node.filesOrder.includes(fileId)),
      null,
    );

    // A replaced or removed cover is released too.
    if (previousCoverId && previousCoverId !== node.coverId) {
      await this.setFilesTarget([previousCoverId], null);
    }

    await this.mediaRefs.syncOwner(
      MEDIA_OWNER_TYPES.NODE,
      saved.id,
      refsFromBlocks(node.blocks),
      MEDIA_PRIORITIES.FRESH,
    );

    return { ok: true, nodeId: saved.id, created: !isUpdate };
  }

  /** Loads the requested files, keeping request order and dropping the unusable. */
  private async resolveFiles(
    type: NodeType,
    requested: NodeUpsertBody['files'],
  ): Promise<File[]> {
    const ids = (requested ?? [])
      .map((file) => Number(file?.id))
      .filter((id) => Number.isFinite(id) && id > 0);

    if (ids.length === 0) {
      return [];
    }

    // deleted_at is a plain column here, so deleted files are excluded by hand.
    const rows = await this.files.find({
      where: { id: In(ids), type: In(NODE_FILE_TYPES), deletedAt: IsNull() },
    });
    const byId = new Map(rows.map((file) => [file.id, file]));

    const ordered = ids
      .map((id) => byId.get(id))
      .filter((file): file is File => file !== undefined);

    return filterFiles(type, ordered);
  }

  /**
   * Addresses of the files this save releases: photos and songs dropped from
   * the node, and a cover replaced or removed.
   */
  private async releasedUrls(
    fileIds: number[],
    coverId: number | null,
  ): Promise<string[]> {
    const ids = coverId ? [...fileIds, coverId] : fileIds;

    if (ids.length === 0) {
      return [];
    }

    const rows = await this.files.findBy({ id: In(ids) });

    return rows.map((file) => file.url).filter(Boolean);
  }

  private async resolveCover(
    cover: NodeUpsertBody['cover'],
  ): Promise<File | null> {
    const id = Number(cover?.id ?? 0);

    if (!Number.isFinite(id) || id <= 0) {
      return null;
    }

    return this.files.findOne({ where: { id, deletedAt: IsNull() } });
  }

  /**
   * Saves over the stored row, or returns null if it has been erased since the
   * node was read: a plain save would insert it again. Deletion is never part
   * of an edit, so the stored `deleted_at` wins over the one read earlier.
   */
  private saveExisting(node: Node): Promise<Node | null> {
    return this.nodes.manager.transaction(async (manager) => {
      const stored = await manager.findOne(Node, {
        where: { id: node.id },
        select: { id: true, deletedAt: true },
        lock: { mode: 'pessimistic_write' },
      });

      if (!stored) {
        return null;
      }

      node.deletedAt = stored.deletedAt;

      return manager.save(Node, node);
    });
  }

  /** Rewrites the junction so stored rows match `files_order`. */
  private async setNodeFiles(nodeId: number, fileIds: number[]): Promise<void> {
    await this.nodes.manager.transaction(async (manager) => {
      await manager.query('DELETE FROM node_files_file WHERE nodeId = ?', [
        nodeId,
      ]);

      if (fileIds.length > 0) {
        await manager.query(
          `INSERT INTO node_files_file (nodeId, fileId) VALUES ${fileIds
            .map(() => '(?, ?)')
            .join(', ')}`,
          fileIds.flatMap((id) => [nodeId, id]),
        );
      }
    });
  }

  private async setFilesTarget(
    fileIds: number[],
    target: string | null,
  ): Promise<void> {
    if (fileIds.length === 0) {
      return;
    }

    await this.files.update({ id: In(fileIds) }, { target: target as never });
  }
}
