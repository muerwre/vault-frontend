import { createElement, FC, useCallback, useEffect, useRef } from 'react';

import classNames from 'classnames';
import { FormikProvider } from 'formik';
import { CheckIcon } from 'lucide-react';
import { observer } from 'mobx-react-lite';

import { Card } from '~/components/common/Card';
import { Container } from '~/components/common/Container';
import { Button } from '~/components/input/Button';
import { InputText } from '~/components/input/InputText';
import { UploadAudioButton } from '~/components/upload/UploadAudioButton';
import { UploadImageButton } from '~/components/upload/UploadImageButton';
import { NODE_TYPES } from '~/constants/node';
import { UploadSubject, UploadTarget } from '~/constants/uploads';
import { NODE_EDITORS } from '~/containers/dialogs/EditorDialog/constants';
import { SubmitAudioEditor } from '~/containers/submit/SubmitAudioEditor';
import { SubmitCoverEditor } from '~/containers/submit/SubmitCoverEditor';
import { SubmitFlowToggle } from '~/containers/submit/SubmitFlowToggle';
import { SubmitImageEditor } from '~/containers/submit/SubmitImageEditor';
import {
  hasLayoutOptions,
  SubmitLayoutToggle,
} from '~/containers/submit/SubmitLayoutToggle';
import { SubmitTags } from '~/containers/submit/SubmitTags';
import { SubmitTextEditor } from '~/containers/submit/SubmitTextEditor';
import {
  SubmitTypeSwitch,
  SWITCHABLE_TYPES,
} from '~/containers/submit/SubmitTypeSwitch';
import { SubmitVideoEditor } from '~/containers/submit/SubmitVideoEditor';
import { useUploader } from '~/hooks/data/useUploader';
import { useWindowSize } from '~/hooks/dom/useWindowSize';
import { useNodeFormFormik } from '~/hooks/node/useNodeFormFormik';
import { INode } from '~/types';
import { UploaderContextProvider } from '~/utils/context/UploaderContextProvider';
import {
  UploadsTrackerProvider,
  useUploadsTracker,
} from '~/utils/context/UploadsTrackerProvider';
import { getPlacementName, pruneNodeContent } from '~/utils/node';
import { usePageCover } from '~/utils/providers/PageCoverProvider';

import styles from './styles.module.scss';

export type NodeType = (typeof NODE_TYPES)[keyof typeof NODE_TYPES];

const PAGE_EDITORS = {
  ...NODE_EDITORS,
  [NODE_TYPES.IMAGE]: SubmitImageEditor,
  [NODE_TYPES.AUDIO]: SubmitAudioEditor,
  [NODE_TYPES.TEXT]: SubmitTextEditor,
  [NODE_TYPES.VIDEO]: SubmitVideoEditor,
};

/**
 * Upload buttons a type offers above its content. Photos and songs have add
 * cards in their grids instead.
 */
const UPLOAD_BUTTONS: Partial<Record<NodeType, FC[]>> = {
  [NODE_TYPES.ROOM]: [UploadAudioButton, UploadImageButton],
};

/** Rooms always live outside the lab, so they get no flow/lab choice. */
const HAS_FLOW_TOGGLE: NodeType[] = [
  NODE_TYPES.IMAGE,
  NODE_TYPES.TEXT,
  NODE_TYPES.VIDEO,
  NODE_TYPES.AUDIO,
];

interface Props {
  /** The node to start from: an empty one to create, a loaded one to edit. */
  initial: INode;
  /** The type shown; follows the URL when creating. */
  type: NodeType;
  onSubmit: (node: INode) => Promise<unknown>;
  /** Offers the type tabs when given. Existing posts keep their type. */
  onSwitchType?: (type: string) => void;
  /** Offers a button beside the save one that leaves without saving. */
  onCancel?: () => void;
}

const noop = () => {};

/**
 * The node submission page, for new posts and edits alike. On desktop, the
 * content sits in the main zone and a pane beside it holds the title, cover,
 * flow/lab choice and submit button. On mobile, the title tops the main zone
 * and the rest follows the content.
 */
const SubmitForm = observer(
  ({ initial, type, onSubmit, onSwitchType, onCancel }: Props) => {
    const { isTablet } = useWindowSize();
    const { isUploading } = useUploadsTracker();

    const { current: initialNode } = useRef(initial);

    const uploader = useUploader(
      UploadSubject.Editor,
      UploadTarget.Nodes,
      initialNode.files,
    );

    // a form that switched types may still hold the other type's content
    const submitPruned = useCallback(
      (node: INode) => onSubmit(pruneNodeContent(node)),
      [onSubmit],
    );

    const formik = useNodeFormFormik(initialNode, uploader, noop, submitPruned);
    const { values, handleChange, handleSubmit, isSubmitting, setFieldValue } =
      formik;

    // Each type keeps its own content draft: leaving a type stores its blocks
    // and files, coming back restores them. Title, background, tags and the
    // flow/lab choice are shared by all types.
    const currentType = (values.type || type) as NodeType;
    const drafts = useRef<
      Partial<Record<NodeType, Pick<INode, 'blocks' | 'files'>>>
    >({});

    useEffect(() => {
      const previous = values.type as NodeType | undefined;

      if (!previous || previous === type) {
        return;
      }

      drafts.current[previous] = {
        blocks: values.blocks,
        files: uploader.files,
      };

      const next = drafts.current[type];

      setFieldValue('blocks', next?.blocks ?? []);
      uploader.setFiles(next?.files ?? []);
      setFieldValue('type', type);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [type]);

    // the picked background shows behind the page, as on the node itself
    usePageCover(values.cover || undefined);

    const color = getPlacementName(values);
    const uploadButtons = UPLOAD_BUTTONS[currentType] ?? [];

    const hasTabs = !!onSwitchType && SWITCHABLE_TYPES.includes(currentType);

    // wrapped: a stretchy button is flex: 1, which collapses its height as a
    // direct child of the footer's column
    const saveButtons = (
      <div className={styles.save}>
        {!!onCancel && (
          <div className={styles.button}>
            <Button
              title="Отмена"
              color="gray"
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
            />
          </div>
        )}

        <div className={styles.button}>
          <Button
            title="Сохранить"
            iconRight={<CheckIcon size={20} />}
            color={color}
            disabled={isSubmitting || isUploading}
            loading={isUploading}
            type="submit"
            stretchy
          />
        </div>
      </div>
    );

    return (
      <UploaderContextProvider value={uploader}>
        <FormikProvider value={formik}>
          <Container>
            <form onSubmit={handleSubmit} className={classNames(styles.wrap)}>
              <Card className={styles.content}>
                <div className={styles.head}>
                  <div className={styles.title}>
                    <InputText
                      title="Название"
                      value={values.title}
                      handler={handleChange('title')}
                      autoFocus={!isTablet}
                      maxLength={256}
                      disabled={isSubmitting}
                    />
                  </div>

                  {hasTabs || !isTablet ? (
                    <div className={styles.tabs}>
                      <SubmitTypeSwitch
                        onChange={onSwitchType!}
                        withLabels={!isTablet}
                        readonly={!hasTabs}
                      />
                    </div>
                  ) : null}
                </div>

                {uploadButtons.length > 0 && (
                  <div className={styles.uploads}>
                    {uploadButtons.map((button, index) =>
                      createElement(button, { key: index }),
                    )}
                  </div>
                )}

                {createElement(PAGE_EDITORS[currentType])}
              </Card>

              <div className={styles.pane}>
                {HAS_FLOW_TOGGLE.includes(currentType) && <SubmitFlowToggle />}

                {hasLayoutOptions(currentType) && (
                  <SubmitLayoutToggle type={currentType} />
                )}

                <SubmitTags />

                <div className={styles.footer}>
                  <SubmitCoverEditor />

                  {!isTablet && saveButtons}
                </div>
              </div>

              {/* On mobile the pane follows the content, and a sticky element
                  sticks only within its parent, so the buttons sit outside the
                  pane to stay at the bottom all the way down the page */}
              {isTablet && saveButtons}
            </form>
          </Container>
        </FormikProvider>
      </UploaderContextProvider>
    );
  },
);

const SubmitLayout = (props: Props) => (
  <UploadsTrackerProvider>
    <SubmitForm {...props} />
  </UploadsTrackerProvider>
);

export { SubmitLayout };
