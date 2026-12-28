import { useRef } from 'react';

import { useRouter } from 'next/router';
import useSWR from 'swr';

import { URLS } from '~/constants/urls';
import { useUser } from '~/hooks/auth/useUser';
import { getNodeKey } from '~/hooks/node/useLoadNode';
import { ApiGetNodeResponse } from '~/types/node';
import { getPlacementName } from '~/utils/node';

export type SiteSection = 'flow' | 'lab' | 'boris' | 'admin';

const PAGE_SECTIONS: Record<string, SiteSection> = {
  [URLS.BASE]: 'flow',
  [URLS.LAB]: 'lab',
  [URLS.BORIS]: 'boris',
  '/admin/[[...section]]': 'admin',
};

const NODE_PAGES = ['/node/[id]', '/edit/[id]'];

/**
 * The section the current page belongs to, null when it is in none. A post
 * belongs to where it is placed; until it loads, the previous section stays.
 */
export const useActiveSection = (): SiteSection | null => {
  const { pathname, query } = useRouter();
  const { user } = useUser();
  const previous = useRef<SiteSection | null>(null);

  const isNodePage = NODE_PAGES.includes(pathname);
  const nodeId = isNodePage ? parseInt(String(query.id), 10) : 0;

  // No fetcher: the page loads the post, this only reads what it got.
  const { data, error } = useSWR<ApiGetNodeResponse>(
    nodeId ? getNodeKey(nodeId, user.id) : null,
    null,
  );

  if (!isNodePage) {
    previous.current = PAGE_SECTIONS[pathname] ?? null;
  } else if (data?.node) {
    const placement = getPlacementName(data.node);
    previous.current = placement === 'profile' ? null : placement;
  } else if (error) {
    previous.current = null;
  }

  return previous.current;
};
