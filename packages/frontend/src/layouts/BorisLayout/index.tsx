import { CSSProperties, useEffect, useRef, useState } from 'react';

import classNames from 'classnames';
import { observer } from 'mobx-react-lite';

import { Card } from '~/components/common/Card';
import { Container } from '~/components/common/Container';
import { Group } from '~/components/common/Group';
import { Sticky } from '~/components/common/Sticky';
import { BorisComments } from '~/containers/boris/BorisComments';
import { BorisSidebar } from '~/containers/boris/BorisSidebar';
import { SubmitBarRouter } from '~/containers/main/SubmitBarRouter';
import { BorisUsageStats } from '~/types/boris';
import { useAuthProvider } from '~/utils/providers/AuthProvider';

import styles from './styles.module.scss';

const backgroundUrl = '/images/muro_pipes.min.svg';

/**
 * Background scrolls at this fraction of page speed until the content
 * reaches the top of the viewport, then stays pinned
 */
const parallaxSpeed = 0.5;

/** Enough background tiles to cover a tall narrow screen; extras are clipped */
const glowTiles = [0, 1, 2, 3, 4, 5, 6, 7];

type Props = {
  title: string;
  stats: BorisUsageStats;
  isLoadingStats: boolean;
};

const BorisLayout = observer(({ title, stats, isLoadingStats }: Props) => {
  const { isUser } = useAuthProvider();
  const [backgroundLoaded, setBackgroundLoaded] = useState(false);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setBackgroundLoaded(true);
    image.src = backgroundUrl;

    if (image.complete) {
      setBackgroundLoaded(true);
    }

    return () => {
      image.onload = null;
    };
  }, []);

  const pipes = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    let frame = 0;
    let travel = 0;

    const update = () => {
      frame = 0;

      if (!pipes.current) {
        return;
      }

      const offset = Math.min(window.scrollY * parallaxSpeed, travel);
      pipes.current.style.transform = `translate3d(0, ${-offset}px, 0)`;
    };

    const measure = () => {
      if (!pipes.current || !content.current) {
        return;
      }

      const contentTop =
        content.current.getBoundingClientRect().top + window.scrollY;

      travel = Math.max(contentTop, 0) * parallaxSpeed;
      pipes.current.style.height = `calc(100vh + ${travel}px)`;
      update();
    };

    const onScroll = () => {
      if (!frame) {
        frame = requestAnimationFrame(update);
      }
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <Container>
      <div className={styles.wrap}>
        <div className={styles.cover}>
          <div
            ref={pipes}
            className={classNames(styles.pipes, {
              [styles.loaded]: backgroundLoaded,
            })}
          >
            {glowTiles.map((tile) => (
              <div
                key={tile}
                className={styles.glow}
                style={{ '--tile': tile } as CSSProperties}
              />
            ))}
          </div>
        </div>

        <div className={styles.image}>
          <div className={styles.caption}>
            <div className={styles.caption_text}>{title}</div>
          </div>
        </div>

        <div className={styles.container} ref={content}>
          <Card className={styles.content}>
            <Group>
              <BorisComments />
            </Group>
          </Card>

          <Group className={styles.stats}>
            <Sticky>
              <BorisSidebar
                stats={stats}
                isUser={isUser}
                isLoading={isLoadingStats}
              />
            </Sticky>
          </Group>
        </div>
      </div>

      <SubmitBarRouter prefix="/" />
    </Container>
  );
});

export { BorisLayout };
