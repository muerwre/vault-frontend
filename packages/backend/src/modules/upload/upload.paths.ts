import { basename, extname, join, normalize, resolve, sep } from 'path';

import {
  AUDIO_MIMES,
  documentFormatOf,
  FILE_TYPES,
  IMAGE_MIMES,
  type FileType,
  type UploadTarget,
  UPLOAD_TARGETS,
} from '@vault/common/constants';
import { YOUTUBE_PROVIDER } from '@vault/common/media';

/**
 * Storage layout for uploads. Every historical URL depends on these shapes, so
 * they are pure functions with their own specs.
 */

export interface GeneratedName {
  /** Stored `file.name` — the on-disk filename. */
  name: string;
  /** Stored `file.path` — directory relative to the uploads root. */
  path: string;
  /** Stored `file.full_path` — `path/name`, still relative. */
  fullPath: string;
  /** Stored `file.url`, resolved against the static host by clients. */
  url: string;
}

/** Prefix on stored URLs, expanded by clients against the static host. */
const URL_PREFIX = 'REMOTE_CURRENT://';

/** Extensions of more than one part, kept whole when a stamp is inserted. */
const COMPOUND_EXTENSIONS = ['.fb2.zip'];

const extensionOf = (name: string): string => {
  const compound = COMPOUND_EXTENSIONS.find((ext) =>
    name.toLowerCase().endsWith(ext),
  );

  return compound ? name.slice(-compound.length) : extname(name);
};

/**
 * `uploads/<year>/<month>/<type>/<base>-<unixSeconds><ext>`.
 *
 * The month is **not** zero-padded, the timestamp is in **seconds**, and a name
 * with no extension simply gets none. All three match the existing rows.
 */
export const generateUploadName = (
  originalName: string,
  fileType: FileType,
  now: Date = new Date(),
): GeneratedName => {
  const path = join(
    'uploads',
    String(now.getFullYear()),
    String(now.getMonth() + 1),
    fileType,
  );

  // Strip any directory component a client may have sent.
  const safe = basename(normalize(originalName || 'file'));
  const ext = extensionOf(safe);
  const base = ext ? safe.slice(0, -ext.length) : safe;
  const stamp = Math.floor(now.getTime() / 1000);

  const name = `${base}-${stamp}${ext}`;

  return {
    name,
    path,
    fullPath: `${path}/${name}`,
    url: `${URL_PREFIX}${path}/${name}`,
  };
};

const MIMES_BY_TYPE: Record<string, readonly string[]> = {
  [FILE_TYPES.IMAGE]: IMAGE_MIMES,
  [FILE_TYPES.AUDIO]: AUDIO_MIMES,
};

const UPLOADABLE_TYPES: readonly string[] = [
  FILE_TYPES.IMAGE,
  FILE_TYPES.AUDIO,
  FILE_TYPES.DOCUMENT,
];

export const isUploadTypeAllowed = (type: string): type is FileType =>
  UPLOADABLE_TYPES.includes(type);

export const isMimeAllowedForType = (type: string, mime: string): boolean =>
  (MIMES_BY_TYPE[type] ?? []).includes(mime);

/**
 * Images and audio are accepted by their mime. Documents are accepted by their
 * name, since browsers rarely know their mime; their contents are verified
 * separately.
 */
export const isUploadAllowedForType = (
  type: string,
  mime: string,
  name: string,
): boolean =>
  type === FILE_TYPES.DOCUMENT
    ? documentFormatOf(name) !== null
    : isMimeAllowedForType(type, mime);

/**
 * Covers extracted from documents live at `document-covers/<fileId>.jpg` under
 * the uploads root, outside the dated upload tree, one per document file.
 */
export const DOCUMENT_COVERS_DIR = 'document-covers';

export const documentCoverPath = (fileId: number): string =>
  `${DOCUMENT_COVERS_DIR}/${fileId}.jpg`;

/** The stored url of a document's cover, as kept in its metadata. */
export const documentCoverUrl = (fileId: number): string =>
  `${URL_PREFIX}${documentCoverPath(fileId)}`;

/** Extension to assume when a remote file's URL carries none. */
const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};

/**
 * Original name for a file fetched from a URL: its last path segment, with an
 * extension derived from the content type when the URL has none.
 *
 * Provider avatar URLs are often extensionless or carry a query string, and a
 * stored name with no extension breaks clients that infer type from it.
 */
export const remoteFileName = (url: string, mime: string): string => {
  let pathname = url;

  try {
    pathname = new URL(url).pathname;
  } catch {
    // Not absolute; fall back to treating the whole value as a path.
  }

  const base = basename(pathname) || 'file';

  return extname(base) ? base : `${base}${EXTENSION_BY_MIME[mime] ?? ''}`;
};

export const isUploadTargetAllowed = (target: string): target is UploadTarget =>
  (Object.values(UPLOAD_TARGETS) as string[]).includes(target);

/** SVG is stored and served as-is; every other image type is rasterised. */
export const needsScaling = (mime: string): boolean => mime !== 'image/svg+xml';

/**
 * Where a stored file lives under the uploads root, read from its url, which
 * is what the static route serves; null for files hosted elsewhere.
 * `full_path` is not reliable for this: older rows hold absolute paths.
 */
export const storagePathOf = (url: string | null | undefined): string | null =>
  url?.startsWith(URL_PREFIX) ? url.slice(URL_PREFIX.length) || null : null;

/**
 * Resolves a request path under the uploads root, refusing anything that escapes
 * it. Returns null rather than throwing so callers answer 404.
 */
export const resolveUploadPath = (
  root: string,
  relative: string,
): string | null => {
  if (!root) {
    return null;
  }

  const rootResolved = resolve(root);
  const target = resolve(
    rootResolved,
    normalize(relative).replace(/^([/\\])+/, ''),
  );

  if (target !== rootResolved && !target.startsWith(rootResolved + sep)) {
    return null;
  }

  return target;
};

/** Cached variants live at `cache/<preset>/<src>` under the uploads root. */
export const cachePathFor = (preset: string, src: string): string =>
  join('cache', preset, src);

/** Parses `cache/<preset>/<src>`; returns null for a plain static path. */
export const parseCacheRequest = (
  relative: string,
): { preset: string; src: string } | null => {
  const match = /^\/?cache\/([^/]+)\/(.+)$/.exec(relative);

  if (!match) {
    return null;
  }

  return {
    preset: decodeURIComponent(match[1]),
    src: decodeURIComponent(match[2]),
  };
};

/**
 * YouTube cover images live at `youtube/<videoId>.jpg` under the uploads root,
 * outside the dated upload tree, and are fetched from YouTube on first request.
 */
export const YOUTUBE_THUMBS_DIR = 'youtube';

/** Whether `id` is a YouTube video id, by the rule shared with every client. */
export const isYoutubeId = (id: string): boolean =>
  YOUTUBE_PROVIDER.isValidId(id);

export const youtubeThumbPath = (id: string): string =>
  `${YOUTUBE_THUMBS_DIR}/${id}.jpg`;

/** YouTube's own cover url, the one stored as a video node's thumbnail. */
export const remoteYoutubeThumbUrl = (id: string): string =>
  `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const REMOTE_YOUTUBE_THUMB =
  /^https:\/\/i\.ytimg\.com\/vi\/([\w-]{11})\/hqdefault\.jpg$/;

/**
 * A stored thumbnail as clients should see it: a YouTube cover becomes our own
 * copy's url, anything else is returned unchanged.
 */
export const localizeYoutubeThumb = (thumbnail: string): string => {
  const match = REMOTE_YOUTUBE_THUMB.exec(thumbnail);

  return match ? `${URL_PREFIX}${youtubeThumbPath(match[1])}` : thumbnail;
};

/** The video id when `relative` names a YouTube thumbnail, else null. */
export const parseYoutubeThumbPath = (relative: string): string | null => {
  const match = /^\/?youtube\/([\w-]{11})\.jpg$/.exec(relative);

  return match ? match[1] : null;
};
