import { FC, useEffect } from 'react';

import { useRouter } from 'next/router';
import { mutate } from 'swr';

import { API } from '~/constants/api';
import { URLS } from '~/constants/urls';
import { useGlobalLoader } from '~/hooks/dom/useGlobalLoader';
import { useGetProfile } from '~/hooks/profile/useGetProfile';
import { ProfileLayout } from '~/layouts/ProfileLayout';

/**
 * Reached as `/@username` through a rewrite. The layout sets the page title
 * once the profile has loaded.
 */
const ProfilePage: FC = () => {
  const { query, replace } = useRouter();
  const typed = (query.username as string) || '';
  const username = typed.toLocaleLowerCase();
  const { profile, isValidating } = useGetProfile(username);
  const current = profile.username.toLocaleLowerCase();

  useGlobalLoader();

  // a mixed-case address, typed or from an old link, settles on the lowercase one
  useEffect(() => {
    if (typed && typed !== username) {
      void replace(URLS.PROFILE_PAGE(username));
    }
  }, [typed, username, replace]);

  // A former username finds its owner; move on to their current address.
  // Only on fresh data: a cached answer may predate a later rename. The
  // profile is handed over so the new address does not load it again.
  useEffect(() => {
    if (!isValidating && username && current && current !== username) {
      void mutate(API.USER.PROFILE(current), profile, false);
      void replace(URLS.PROFILE_PAGE(current));
    }
  }, [isValidating, username, current, profile, replace]);

  return <ProfileLayout username={username} />;
};

export default ProfilePage;
