import { ReactNode } from 'react';

import { WithDescription } from '~/components/common/WithDescription';

interface BacklinkProps {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  link: string;
}

const Backlink = ({ icon, title, subtitle, link }: BacklinkProps) => (
  <WithDescription title={title} subtitle={subtitle} icon={icon} link={link} />
);

export { Backlink };
