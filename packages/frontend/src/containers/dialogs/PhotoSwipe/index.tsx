import { useEffect, useRef, useState } from 'react';

import 'photoswipe/style.css';
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import PSWP from 'photoswipe';
import { createPortal } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';

import { imagePresets } from '~/constants/urls';
import { useWindowSize } from '~/hooks/dom/useWindowSize';
import { useModal } from '~/hooks/modal/useModal';
import { IFile } from '~/types';
import { DialogComponentProps } from '~/types/modal';
import { getURL } from '~/utils/dom';

import { PhotoSwipeDescription } from './components/PhotoSwipeDescription';
import styles from './styles.module.scss';
export interface Props extends DialogComponentProps {
  items: IFile[];
  index: number;
}

const arrowNextSVG = renderToStaticMarkup(<ChevronRightIcon size={40} />);
const arrowPrevSVG = renderToStaticMarkup(<ChevronLeftIcon size={40} />);
const closeSVG = renderToStaticMarkup(<XIcon size={32} />);

const padding = { top: 10, left: 10, right: 10, bottom: 10 } as const;

const PhotoSwipe = observer(({ index, items }: Props) => {
  const { hideModal } = useModal();
  const { isTablet } = useWindowSize();
  const pswp = useRef(new PSWP());
  const [current, setCurrent] = useState(index || 0);
  // the viewer's own element, which it shows and hides with its controls
  const [descriptionRoot, setDescriptionRoot] = useState<HTMLElement>();

  useEffect(() => {
    const viewer = pswp.current;
    const dataSource = items.map((file) => ({
      src: getURL(file, imagePresets[1600]),
      width: file.metadata?.width,
      height: file.metadata?.height,
    }));

    viewer.options = {
      ...viewer.options,
      dataSource,
      index: index || 0,
      closeOnVerticalDrag: true,
      padding,
      mainClass: styles.wrap,
      zoom: false,
      counter: false,
      bgOpacity: 0.1,
      arrowNextSVG,
      arrowPrevSVG,
      closeSVG,
    };

    const onChange = () => setCurrent(viewer.currIndex);
    const onRegister = () =>
      viewer.ui?.registerElement({
        name: 'description',
        className: styles.description,
        appendTo: 'root',
        onInit: setDescriptionRoot,
      });

    viewer.on('uiRegister', onRegister);
    viewer.on('change', onChange);
    viewer.on('closingAnimationEnd', hideModal);
    viewer.init();

    return () => {
      viewer.off('uiRegister', onRegister);
      viewer.off('change', onChange);
      viewer.off('close', hideModal);
      viewer.destroy();
    };
  }, [hideModal, items, index, isTablet]);

  return (
    descriptionRoot &&
    createPortal(
      <PhotoSwipeDescription text={items[current]?.metadata?.description} />,
      descriptionRoot,
    )
  );
});

export { PhotoSwipe };
