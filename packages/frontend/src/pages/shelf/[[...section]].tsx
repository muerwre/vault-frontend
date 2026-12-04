import { FC } from 'react';

import { observer } from 'mobx-react-lite';

import { PageTitle } from '~/components/common/PageTitle';
import { MembersOnly } from '~/containers/auth/MembersOnly';
import { useSuperPowers } from '~/hooks/auth/useSuperPowers';
import { NotFoundLayout } from '~/layouts/NotFoundLayout';
import { ShelfLayout } from '~/layouts/ShelfLayout';
import { getPageTitle } from '~/utils/ssr/getPageTitle';

/** Shown only with superpowers on; anyone else gets the 404 page. */
const ShelfGate: FC = observer(() => {
  const { isTester } = useSuperPowers();

  if (!isTester) {
    return <NotFoundLayout />;
  }

  return (
    <>
      <PageTitle title={getPageTitle('Шелф')} />
      <ShelfLayout />
    </>
  );
});

const ShelfPage = () => (
  <MembersOnly>
    <ShelfGate />
  </MembersOnly>
);

export default ShelfPage;
