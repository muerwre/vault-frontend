import { FC, ReactNode, useCallback, useMemo } from 'react';

import { IMAGE_BLOCK_MODES, ImageBlockMode } from '@vault/common/constants';
import classNames from 'classnames';

import { AudioList } from '~/components/common/AudioList';
import { ImageGrid } from '~/components/common/ImageGrid';
import { YoutubeEmbed } from '~/components/media/YoutubeEmbed';
import { NodeComponentProps } from '~/constants/node';
import { useAskToLogIn } from '~/hooks/auth/useAskToLogIn';
import { useColorGradientFromString } from '~/hooks/color/useColorGradientFromString';
import { useWindowSize } from '~/hooks/dom/useWindowSize';
import { useImageModal } from '~/hooks/navigation/useImageModal';
import markdown from '~/styles/common/markdown.module.scss';
import { IBlock, IFile } from '~/types';
import { formatTextParagraphs } from '~/utils/dom';
import { hasImageSize } from '~/utils/image';
import { VideoPlayerProvider } from '~/utils/providers/VideoPlayerProvider';

import { ImageSlider } from './components/ImageSlider';
import { SinglePhoto } from './components/SinglePhoto';
import styles from './styles.module.scss';

interface Props extends NodeComponentProps {
  /** without the coloured card around it */
  plain?: boolean;
}

const TextContent: FC<{ text: string }> = ({ text }) => {
  const html = useMemo(() => formatTextParagraphs(text), [text]);

  return (
    <div
      className={markdown.wrapper}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

// padding the slider reaches past: the card's $lab_gap, or the page's $gap
// around a plain block
const SLIDER_BLEED = 16;
const PLAIN_SLIDER_BLEED = 8;

const ImagesContent: FC<{
  files: IFile[];
  mode: ImageBlockMode;
  plain?: boolean;
}> = ({ files, mode, plain }) => {
  const showImageModal = useImageModal();

  const onClick = useCallback(
    (file: IFile) => showImageModal(files, files.indexOf(file)),
    [files, showImageModal],
  );

  if (files.length === 1) {
    return <SinglePhoto file={files[0]} onClick={onClick} />;
  }

  return mode === IMAGE_BLOCK_MODES.SLIDER ? (
    <ImageSlider
      files={files}
      onClick={onClick}
      bleed={plain ? PLAIN_SLIDER_BLEED : SLIDER_BLEED}
    />
  ) : (
    <ImageGrid files={files} onClick={onClick} />
  );
};

const renderBlock = (
  block: IBlock,
  isTablet: boolean,
  onDisabledPlayPress: () => void,
  plain?: boolean,
): ReactNode => {
  switch (block.type) {
    case 'text':
      return <TextContent text={block.text} />;

    case 'images': {
      const files = block.files.filter(hasImageSize);
      return files.length ? (
        <ImagesContent files={files} mode={block.mode} plain={plain} />
      ) : null;
    }

    case 'video':
      return <YoutubeEmbed url={block.url} big />;

    case 'audio':
      return block.files.length ? (
        <AudioList
          files={block.files}
          compact={isTablet}
          onDisabledPlayPress={onDisabledPlayPress}
        />
      ) : null;

    default:
      return null;
  }
};

/** A text post's content: its blocks of text, photos, video and songs, in order. */
const NodeTextBlock: FC<Props> = ({ node, plain }) => {
  const background = useColorGradientFromString(node.title, 3, 2);
  const { isTablet } = useWindowSize();
  const askToLogIn = useAskToLogIn('song');
  const blocks = node.blocks || [];

  // text alone reads large; among photos, video or songs, as a comment does
  const isMixed = blocks.some((block) => block.type !== 'text');

  // the comments have a player of their own; this one plays the post's video
  return (
    <VideoPlayerProvider>
      <div
        className={classNames(styles.text, {
          [styles.mixed]: isMixed,
          [styles.plain]: plain,
        })}
        style={plain ? undefined : { background }}
      >
        {blocks.map((block, index) => (
          <div
            className={classNames(styles.block, {
              [styles.block_text]: block.type === 'text',
            })}
            key={index}
          >
            {renderBlock(block, isTablet, askToLogIn, plain)}
          </div>
        ))}
      </div>
    </VideoPlayerProvider>
  );
};

export { NodeTextBlock };
