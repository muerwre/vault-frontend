import { ReactNode } from 'react';

import { WithDescription } from '~/components/common/WithDescription';

interface Props {
  icon: ReactNode;
  title: string;
  subtitle: string;
  link: string;
  prefix?: ReactNode;
  suffix?: ReactNode;
}

const BorisContactItem = ({
  icon,
  title,
  subtitle,
  link,
  prefix,
  suffix,
}: Props) => {
  return (
    <div>
      {prefix}
      <WithDescription
        icon={icon}
        title={title}
        link={link}
        subtitle={subtitle}
      />
      {suffix}
    </div>
  );
};

export { BorisContactItem };
