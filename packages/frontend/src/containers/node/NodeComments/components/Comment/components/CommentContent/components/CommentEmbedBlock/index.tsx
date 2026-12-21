import { YoutubeEmbed } from '~/components/media/YoutubeEmbed';
import { ICommentBlockProps } from '~/constants/comment';

/** A comment line that is a video link, shown as the video. */
const CommentEmbedBlock = ({ block }: ICommentBlockProps) => (
  <YoutubeEmbed url={block.content} />
);

export { CommentEmbedBlock };
