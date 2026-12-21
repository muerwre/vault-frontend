import { Filler } from '~/components/common/Filler';
import { IEditorComponentProps } from '~/types/node';

import styles from './styles.module.scss';

type Props = IEditorComponentProps & {};

const EditorFiller = () => <Filler className={styles.filler} />;

export { EditorFiller };
