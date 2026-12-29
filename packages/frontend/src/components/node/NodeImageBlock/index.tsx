import { NodeImageGridBlock } from '~/components/node/NodeImageGridBlock';
import { NodeImageSwiperBlock } from '~/components/node/NodeImageSwiperBlock';
import { NodeComponentProps } from '~/constants/node';
import { useNodeImages } from '~/hooks/node/useNodeImages';
import { hasImageSize } from '~/utils/image';
import { isGridNode } from '~/utils/node';

/** A photo node's photos: a slider, or a grid when its author picked one. */
const NodeImageBlock = ({ node, isLoading }: NodeComponentProps) => {
  const images = useNodeImages(node);

  // a lone photo looks better in the slider's full size
  const isGrid = isGridNode(node) && images.filter(hasImageSize).length > 1;

  return isGrid ? (
    <NodeImageGridBlock node={node} isLoading={isLoading} />
  ) : (
    <NodeImageSwiperBlock node={node} isLoading={isLoading} />
  );
};

export { NodeImageBlock };
