/**
 * Book pages run in frames of the site's own origin, with scripts allowed: that
 * is how foliate renders them. A book is user content, so every page is cleaned
 * of anything that can run code before it is shown, and carries a policy that
 * stops the browser from running whatever the cleaning missed.
 */

const MARKUP_TYPES = [
  'application/xhtml+xml',
  'text/html',
  'image/svg+xml',
] as const;

type MarkupType = (typeof MARKUP_TYPES)[number];

/** Kept first in a page's head, so it applies before anything after it. */
const PAGE_POLICY = [
  "script-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Elements that run code, embed other documents or redirect the page. */
const UNSAFE_ELEMENTS = [
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'base',
  'portal',
  'meta[http-equiv]',
  'link[rel~="import" i]',
].join(',');

/** Attributes that hold an address the browser may follow or load. */
const URL_ATTRIBUTES = [
  'href',
  'src',
  'action',
  'formaction',
  'data',
  'poster',
  'background',
];

/** Schemes that run code when an address is followed. */
const UNSAFE_URL = /^(javascript|vbscript|data:\s*text\/html)/i;

/** SVG animations that can rewrite a link into one of the above. */
const UNSAFE_ANIMATION = /^(set|animate)$/i;

const isMarkup = (type: string): type is MarkupType =>
  (MARKUP_TYPES as readonly string[]).includes(type);

/** An address as a browser reads it: control characters and spaces dropped. */
const normalizeUrl = (value: string) =>
  // eslint-disable-next-line no-control-regex
  value.replace(/[\u0000-\u0020\u007f-\u00a0]/g, '');

const cleanElement = (el: Element) => {
  for (const attr of Array.from(el.attributes)) {
    // By local name, so `xlink:href` counts whatever its prefix is.
    const name = attr.localName.toLowerCase();

    if (name.startsWith('on')) {
      el.removeAttributeNode(attr);
    } else if (
      URL_ATTRIBUTES.includes(name) &&
      UNSAFE_URL.test(normalizeUrl(attr.value))
    ) {
      el.removeAttributeNode(attr);
    }
  }

  if (
    UNSAFE_ANIMATION.test(el.localName) &&
    /href/i.test(el.getAttribute('attributeName') ?? '')
  ) {
    el.remove();
  }
};

const addPolicy = (doc: Document) => {
  const root = doc.documentElement;
  const ns = root.namespaceURI;

  let head: Element | null = doc.querySelector('head');

  if (!head) {
    head = doc.createElementNS(ns, 'head');
    root.insertBefore(head, root.firstChild);
  }

  const meta = doc.createElementNS(ns, 'meta');

  meta.setAttribute('http-equiv', 'Content-Security-Policy');
  meta.setAttribute('content', PAGE_POLICY);
  head.insertBefore(meta, head.firstChild);
};

const serialize = (doc: Document, type: MarkupType) => {
  if (type !== 'text/html') {
    return new XMLSerializer().serializeToString(doc);
  }

  return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
};

/**
 * A page of a book, safe to render. Anything but markup is returned as is:
 * stylesheets and images can't run code. Markup that doesn't parse is replaced
 * with an empty page rather than shown unchecked.
 */
export const sanitizeBookData = (data: unknown, type: string): unknown => {
  if (!isMarkup(type) || typeof data !== 'string') {
    return data;
  }

  const doc = new DOMParser().parseFromString(data, type);

  if (doc.querySelector('parsererror')) {
    return type === 'image/svg+xml'
      ? '<svg xmlns="http://www.w3.org/2000/svg"/>'
      : '<html xmlns="http://www.w3.org/1999/xhtml"><head/><body/></html>';
  }

  doc.querySelectorAll(UNSAFE_ELEMENTS).forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach(cleanElement);

  if (type !== 'image/svg+xml') {
    addPolicy(doc);
  }

  return serialize(doc, type);
};

/** Book links that may be opened in a new tab. */
export const isSafeExternalLink = (href: string) =>
  /^(https?|mailto):/i.test(normalizeUrl(href));
