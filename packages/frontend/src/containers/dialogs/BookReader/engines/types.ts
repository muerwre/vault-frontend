import type { DocumentFormat } from '@vault/common/constants';

import { IFile } from '~/types';

/** What every reader engine is given to render a book. */
export interface ReaderEngineProps {
  file: IFile;
  format: DocumentFormat;
  /** Where the book is downloaded from. */
  url: string;
  onRequestClose: () => void;
}
