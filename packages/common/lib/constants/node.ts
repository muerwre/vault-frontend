/**
 * Node types. The column enum has six members; `webm` exists in the data even
 * though no feed lists it. Narrowing this set rejects existing rows.
 */
export const NODE_TYPES = {
  IMAGE: 'image',
  AUDIO: 'audio',
  VIDEO: 'video',
  TEXT: 'text',
  WEBM: 'webm',
  BORIS: 'boris',
} as const;

export type NodeType = (typeof NODE_TYPES)[keyof typeof NODE_TYPES];

/** Column enum member order; the baseline migration must match it exactly. */
export const NODE_TYPE_ENUM_ORDER: readonly NodeType[] = [
  NODE_TYPES.IMAGE,
  NODE_TYPES.AUDIO,
  NODE_TYPES.VIDEO,
  NODE_TYPES.TEXT,
  NODE_TYPES.WEBM,
  NODE_TYPES.BORIS,
];

/** Types listed in the flow feed. Excludes `webm` and `boris`. */
export const FLOW_NODE_TYPES: readonly NodeType[] = [
  NODE_TYPES.IMAGE,
  NODE_TYPES.VIDEO,
  NODE_TYPES.TEXT,
  NODE_TYPES.AUDIO,
];

/** Types listed in the lab feed — the same set as the flow. */
export const LAB_NODE_TYPES: readonly NodeType[] = FLOW_NODE_TYPES;

/**
 * Where a node is listed, stored in `node.is_promoted`. The column started as
 * a flow/lab boolean, so those keep their 1/0 values.
 */
export const NODE_PLACEMENT = {
  LAB: 0,
  FLOW: 1,
  /** Kept out of both feeds and pinned to the top of the author's profile. */
  PROFILE: 2,
} as const;

export type NodePlacement =
  (typeof NODE_PLACEMENT)[keyof typeof NODE_PLACEMENT];

export const NODE_FLOW_DISPLAY = {
  SINGLE: 'single',
  VERTICAL: 'vertical',
  HORIZONTAL: 'horizontal',
  QUADRO: 'quadro',
} as const;

export type FlowDisplayVariant =
  (typeof NODE_FLOW_DISPLAY)[keyof typeof NODE_FLOW_DISPLAY];

/**
 * How a node page is laid out. `aura` puts the photos behind the page as a
 * slideshow; only song nodes with at least one photo can use it. `full` puts
 * a text node's title and text across the page, above the comments and the
 * sidebar; only text nodes can use it. `grid` shows a photo node's photos all
 * at once instead of in a slider; only photo nodes can use it.
 */
export const NODE_LAYOUTS = {
  POST: 'post',
  AURA: 'aura',
  FULL: 'full',
  GRID: 'grid',
} as const;

export type NodeLayout = (typeof NODE_LAYOUTS)[keyof typeof NODE_LAYOUTS];

/** How a text node's photo block lays its photos out. */
export const IMAGE_BLOCK_MODES = {
  GRID: 'grid',
  SLIDER: 'slider',
} as const;

export type ImageBlockMode =
  (typeof IMAGE_BLOCK_MODES)[keyof typeof IMAGE_BLOCK_MODES];

/** Most files a single photo or song block of a text node may hold. */
export const MAX_BLOCK_FILES = 5;

/**
 * Most songs a song node brings to a list (the flow, the lab); its card
 * previews them, its own page has them all.
 */
export const MAX_LIST_SONGS = 4;

/** Fewest characters of text a text node needs across its text blocks. */
export const MIN_TEXT_NODE_LENGTH = 64;

/**
 * Most photos, songs and videos a text node may hold across all its blocks.
 * Keyed by block type.
 */
export const TEXT_NODE_LIMITS = {
  images: 30,
  audio: 15,
  video: 6,
} as const;

/** Lab sort modes accepted by `GET /nodes/lab`. */
export const LAB_SORT = {
  NEW: 'new',
  HOT: 'hot',
  HEROIC: 'heroic',
} as const;

export type LabSort = (typeof LAB_SORT)[keyof typeof LAB_SORT];

/** Boris is a singleton node addressed by a fixed id. */
export const BORIS_NODE_ID = 696;

/**
 * The `node.title` column is `varchar(255)`, so 255 is the real ceiling — titles
 * are truncated to fit rather than rejected. Do not raise this to 256: the
 * server runs in strict mode and a 256th character fails the insert.
 */
export const MAX_NODE_TITLE_LENGTH = 255;

export const MAX_COMMENT_LENGTH = 8192;

/** Providers whose `node_social_publications` rows surface as node backlinks. */
export const NODE_BACKLINK_PROVIDERS = ['vkontakte'] as const;

/** Prefix on `node.thumbnail` meaning the image lives on the legacy media host. */
export const REMOTE_CURRENT_PREFIX = 'REMOTE_CURRENT:';
