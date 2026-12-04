import { useCallback } from 'react';

import { useRouter } from 'next/router';

import { URLS } from '~/constants/urls';

export const SHELF_SECTIONS = ['mine', 'shared', 'download'] as const;

export type ShelfSection = (typeof SHELF_SECTIONS)[number];

/** Each section's path under the shelf; the viewer's own books sit at its root. */
const SLUGS: Record<ShelfSection, string> = {
  mine: '',
  shared: 'public',
  download: 'find',
};

export const shelfSectionUrl = (section: ShelfSection): string =>
  SLUGS[section] ? `${URLS.SHELF}/${SLUGS[section]}` : URLS.SHELF;

const sectionOf = (slug: string | undefined): ShelfSection =>
  SHELF_SECTIONS.find((section) => SLUGS[section] === (slug ?? '')) ?? 'mine';

/**
 * The shelf page's section, kept in the path (`/shelf/public`), so it survives
 * a reload and sidebars, which own the query string.
 */
export const useShelfSection = () => {
  const router = useRouter();
  const slug = router.query.section;
  const section = sectionOf(Array.isArray(slug) ? slug[0] : slug);

  const setSection = useCallback(
    (next: ShelfSection, query?: Record<string, string>) =>
      router.push({ pathname: shelfSectionUrl(next), query }, undefined, {
        shallow: true,
      }),
    [router],
  );

  return { section, setSection };
};
