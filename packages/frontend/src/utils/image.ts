import { IFile } from '~/types';

/** Images missing their size are deleted ones and must not be shown. */
export const hasImageSize = (file: IFile) =>
  !!file.metadata?.width && !!file.metadata?.height;
