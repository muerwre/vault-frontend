import { NodeHorizontalCard } from '~/components/common/NodeHorizontalCard';
import { INode } from '~/types';

import styles from './styles.module.scss';

interface Props {
  nodes: INode[];
}

const TagSidebarList = ({ nodes }: Props) => (
  <div className={styles.list}>
    {nodes.map((node) => (
      <NodeHorizontalCard node={node} key={node.id} />
    ))}
  </div>
);

export { TagSidebarList };
