import { DetailsHTMLAttributes, PropsWithChildren } from 'react';

import StickyBox from 'react-sticky-box';

interface Props extends DetailsHTMLAttributes<HTMLDivElement> {
  offsetTop?: number;
}

const Sticky = ({ children, offsetTop = 65 }: PropsWithChildren<Props>) => (
  <StickyBox offsetTop={offsetTop} offsetBottom={10}>
    {children}
  </StickyBox>
);

export { Sticky };
