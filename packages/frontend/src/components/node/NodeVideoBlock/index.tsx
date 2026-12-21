import { useMemo, useState } from 'react';

import classNames from 'classnames';
import { PlayIcon } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { Keyboard, Navigation, Pagination } from 'swiper/modules';
import { Swiper, SwiperSlide } from 'swiper/react';

import { CopyBadges } from '~/components/media/CopyBadges';
import { YoutubePlayer } from '~/components/media/YoutubePlayer';
import { NodeComponentProps } from '~/constants/node';
import { useYoutubeMetadata } from '~/hooks/metadata/useYoutubeMetadata';
import { useModal } from '~/hooks/modal/useModal';
import { getYoutubeId, getYoutubeThumbById } from '~/utils/dom';

import { NODE_SWIPER_OPTIONS } from '../NodeImageSwiperBlock/options';
import swiperStyles from '../NodeImageSwiperBlock/styles.module.scss';

import styles from './styles.module.scss';

interface Props extends NodeComponentProps {}

/** YouTube's player, or our copy where YouTube can no longer play it. */
const VideoFrame = observer(
  ({ id, autoplay }: { id: string; autoplay?: boolean }) => {
    const metadata = useYoutubeMetadata(id);

    return (
      <YoutubePlayer
        id={id}
        autoplay={autoplay}
        title={metadata?.metadata?.title}
        video={metadata?.video}
      />
    );
  },
);

/**
 * The video's cover, with a play button when it can be started, and the copy's
 * badges when there is one. Loads what is known about the video, so the player
 * knows at once whether a copy exists.
 */
const VideoThumb = observer(
  ({
    id,
    playable,
    onClick,
  }: {
    id: string;
    playable: boolean;
    onClick: () => void;
  }) => {
    const metadata = useYoutubeMetadata(id);

    return (
      <>
        <button
          type="button"
          className={styles.thumb}
          style={{ backgroundImage: `url("${getYoutubeThumbById(id)}")` }}
          onClick={onClick}
          aria-label="Смотреть видео"
        >
          {playable && (
            <span className={styles.play}>
              <PlayIcon size={32} />
            </span>
          )}
        </button>

        {/* beside the button, not in it: links cannot sit inside a button */}
        <CopyBadges id={id} video={metadata?.video} />
      </>
    );
  },
);

/**
 * The head of a video post, laid out like the photo slider: videos sized to
 * fit the screen, neighbours peeking in at the sides. Every video, a lone one
 * included, is its thumbnail until the current one is clicked, which mounts the player there;
 * moving to another slide drops it, so playback stops and drags are never
 * swallowed by an iframe.
 */
const NodeVideos = observer(({ node }: Props) => {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState<number | null>(null);
  const { isOpened: isModalActive } = useModal();

  const videos = useMemo(
    () =>
      (node.blocks || []).flatMap((block) => {
        const id = block.type === 'video' && getYoutubeId(block.url);
        return id ? [id] : [];
      }),
    [node.blocks],
  );

  if (!videos.length) {
    return null;
  }

  if (videos.length === 1) {
    return (
      <div className={classNames(swiperStyles.wrapper, styles.single)}>
        <div className={styles.frame}>
          {playing === 0 ? (
            <VideoFrame id={videos[0]} autoplay />
          ) : (
            <VideoThumb id={videos[0]} playable onClick={() => setPlaying(0)} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={classNames(swiperStyles.wrapper, styles.slider)}>
      <Swiper
        modules={[Navigation, Pagination, Keyboard]}
        slidesPerView="auto"
        breakpoints={NODE_SWIPER_OPTIONS.breakpoints}
        pagination={NODE_SWIPER_OPTIONS.pagination}
        keyboard={{ enabled: !isModalActive, onlyInViewport: true }}
        onActiveIndexChange={(swiper) => {
          setActive(swiper.activeIndex);
          setPlaying(null);
        }}
        centeredSlides
        navigation
        grabCursor
        watchOverflow
      >
        {videos.map((id, index) => (
          <SwiperSlide className={swiperStyles.slide} key={`${id}-${index}`}>
            <div className={styles.frame}>
              {playing === index ? (
                <VideoFrame id={id} autoplay />
              ) : (
                <VideoThumb
                  id={id}
                  playable={index === active}
                  // only the current slide plays; a click on a neighbour is
                  // the slider's, to bring it forward
                  onClick={() => index === active && setPlaying(index)}
                />
              )}
            </div>
          </SwiperSlide>
        ))}
      </Swiper>
    </div>
  );
});

/**
 * Keyed by post, so one opened in place of another starts from its first
 * slide with nothing playing, rather than inheriting the previous post's state.
 */
const NodeVideoBlock = (props: Props) => (
  <NodeVideos key={props.node.id} {...props} />
);

export { NodeVideoBlock };
