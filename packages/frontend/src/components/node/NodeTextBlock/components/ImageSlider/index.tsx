import { CSSProperties, useCallback, useRef, useState } from 'react';

import classNames from 'classnames';
import { Navigation } from 'swiper/modules';
import { Swiper, SwiperSlide } from 'swiper/react';
import type { Swiper as SwiperClass } from 'swiper/types';

import { ImageDescription } from '~/components/common/ImageDescription';
import { SkeletonImage } from '~/components/common/SkeletonImage';
import swiperStyles from '~/components/node/NodeImageSwiperBlock/styles.module.scss';
import { imagePresets } from '~/constants/urls';
import { IFile } from '~/types';
import { getURL } from '~/utils/dom';
import { getFileSrcSet } from '~/utils/srcset';

import styles from './styles.module.scss';

const MAX_FADE = 48;

interface Props {
  files: IFile[];
  onClick: (file: IFile) => void;
  /**
   * Padding around the slider it reaches past to span the body edge to edge,
   * keeping the first and last photos in line with the text, px.
   */
  bleed?: number;
}

/**
 * Photos in a row of equal height, each at most most of the width, so the
 * next one shows at the right and invites a swipe. A side where a photo is
 * cut off fades out. A click opens the viewer.
 */
const ImageSlider = ({ files, onClick, bleed = 0 }: Props) => {
  // outside the slider, so its fading edges don't fade them too
  const prevRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLDivElement>(null);
  // how far each side fades: over the visible part of a cut-off photo
  const [fade, setFade] = useState({ start: 0, end: 0 });

  const updateFade = useCallback(({ el, slides }: SwiperClass) => {
    const box = el.getBoundingClientRect();
    const rects = slides.map((slide) => slide.getBoundingClientRect());

    const cutAtStart = rects.find(
      (it) => it.left < box.left - 1 && it.right > box.left + 1,
    );
    const cutAtEnd = rects.find(
      (it) => it.left < box.right - 1 && it.right > box.right + 1,
    );

    const start = cutAtStart
      ? Math.round(Math.min(MAX_FADE, cutAtStart.right - box.left))
      : 0;
    const end = cutAtEnd
      ? Math.round(Math.min(MAX_FADE, box.right - cutAtEnd.left))
      : 0;

    setFade((old) =>
      old.start === start && old.end === end ? old : { start, end },
    );
  }, []);

  const attachNavigation = useCallback((swiper: SwiperClass) => {
    const navigation = swiper.params.navigation;

    if (navigation && typeof navigation === 'object') {
      navigation.prevEl = prevRef.current;
      navigation.nextEl = nextRef.current;
    }
  }, []);

  return (
    <div
      className={classNames(swiperStyles.wrapper, styles.wrap)}
      style={
        {
          margin: `0 ${-bleed}px`,
          width: `calc(100% + ${bleed * 2}px)`,
          '--fade-start': `${fade.start}px`,
          '--fade-end': `${fade.end}px`,
        } as CSSProperties
      }
    >
      <div ref={prevRef} className="swiper-button-prev" />
      <div ref={nextRef} className="swiper-button-next" />

      <Swiper
        modules={[Navigation]}
        slidesPerView="auto"
        spaceBetween={10}
        slidesOffsetBefore={bleed}
        slidesOffsetAfter={bleed}
        enabled={files.length > 1}
        navigation={{ prevEl: prevRef.current, nextEl: nextRef.current }}
        onBeforeInit={attachNavigation}
        onInit={updateFade}
        onSetTranslate={updateFade}
        onTransitionEnd={updateFade}
        onResize={updateFade}
        onUpdate={updateFade}
        grabCursor
        watchOverflow
        observer
        resizeObserver
      >
        {files.map((file) => (
          <SwiperSlide className={styles.slide} key={file.id}>
            <SkeletonImage
              dominantColor={file.metadata?.dominant_color}
              className={styles.image}
              srcSet={getFileSrcSet(file)}
              src={getURL(file, imagePresets['1600'])}
              sizes="(max-width: 1024px) 85vw, 50vw"
              alt={file.metadata?.description || file.name}
              loading="lazy"
              // known before loading, so the slider measures slides right away
              style={
                file.metadata?.width && file.metadata?.height
                  ? {
                      aspectRatio: `${file.metadata.width} / ${file.metadata.height}`,
                    }
                  : undefined
              }
              onClick={() => onClick(file)}
            />
            <ImageDescription text={file.metadata?.description} />
          </SwiperSlide>
        ))}
      </Swiper>
    </div>
  );
};

export { ImageSlider };
