import { Fragment } from 'react';

import classNames from 'classnames';
import { observer } from 'mobx-react-lite';

import { flowDisplayToPreset, URLS } from '~/constants/urls';
import { useAuth } from '~/hooks/auth/useAuth';
import { FlowDisplay, IFlowNode, INode } from '~/types';
import { IUser } from '~/types/auth';
import { getURLFromString } from '~/utils/dom';
import { canEditNode } from '~/utils/node';

import { FlowCell } from './components/FlowCell';
import styles from './styles.module.scss';

interface Props {
  nodes: IFlowNode[];
  user: Partial<IUser>;
  onChangeCellView: (id: INode['id'], flow: FlowDisplay) => void;
  /** Where cells can have their own look, as on a profile: drops it. */
  onResetCellView?: (id: INode['id']) => void;
  /** Marks pinned nodes; only the author's profile orders by the pin. */
  showPins?: boolean;
}

export const FlowGrid = observer(
  ({
    user,
    nodes,
    onChangeCellView,
    onResetCellView,
    showPins = false,
  }: Props) => {
    const { fetched, isUser } = useAuth();

    if (!nodes) {
      return null;
    }

    return (
      <Fragment>
        {nodes.map((node) => (
          <div
            className={classNames(styles.cell, styles[node.flow.display])}
            key={node.id}
          >
            <FlowCell
              id={node.id}
              color={node.flow.dominant_color}
              to={URLS.NODE_URL(node.id)}
              image={getURLFromString(
                node.thumbnail,
                flowDisplayToPreset[node.flow.display],
              )}
              flow={node.flow}
              text={node.description}
              type={node.type}
              songs={node.songs}
              title={node.title}
              canEdit={fetched && isUser && canEditNode(node, user)}
              onChange={onChangeCellView}
              isPinned={showPins && !!node.is_pinned}
              onReset={
                node.has_profile_flow && onResetCellView
                  ? () => onResetCellView(node.id)
                  : undefined
              }
            />
          </div>
        ))}
      </Fragment>
    );
  },
);
