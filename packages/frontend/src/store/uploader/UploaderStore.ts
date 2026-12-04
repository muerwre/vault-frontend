import { makeAutoObservable, runInAction } from 'mobx';

import { ERROR_LITERAL, ERRORS } from '~/constants/errors';
import { DEFAULT_UPLOAD_TYPES, UploadType } from '~/constants/uploads';
import { IFile, UUID } from '~/types';
import { has, omit, values } from '~/utils/ramda';
import { getFileType, uploadGetThumb } from '~/utils/uploader';

export interface UploadStatus {
  id: UUID;
  thumbnail: string;
  size: number;
  name: string;
  progress: number;
  type: UploadType;
}

export class UploaderStore {
  pending: Record<UUID, UploadStatus> = {};

  constructor(
    public files: IFile[] = [],
    /** Types this uploader takes; any other file is refused before upload. */
    private readonly allowedTypes: UploadType[] = DEFAULT_UPLOAD_TYPES,
  ) {
    makeAutoObservable(this);
  }

  addFile = (file: IFile) => this.files.push(file);

  // replaces all files
  setFiles = (files: IFile[]) => {
    this.files = files;
  };

  /** replaces files of one type, keeping the rest */
  private setOfType = (type: UploadType, newFiles: IFile[]) => {
    this.files = [
      ...newFiles,
      ...this.files.filter((file) => file && file.type !== type),
    ];
  };

  setImages = (newImages: IFile[]) =>
    this.setOfType(UploadType.Image, newImages);

  setAudios = (newAudios: IFile[]) =>
    this.setOfType(UploadType.Audio, newAudios);

  setDocuments = (newDocuments: IFile[]) =>
    this.setOfType(UploadType.Document, newDocuments);

  /** adds pending from file */
  addPending = async (id: string, file: File) => {
    const thumbnail = await uploadGetThumb(file);
    const size = file.size;
    const name = file.name;
    const progress = 0;
    const type = getFileType(file);

    if (!type || !this.allowedTypes.includes(type)) {
      throw new Error(ERROR_LITERAL[ERRORS.UNKNOWN_FILE_TYPE]);
    }

    runInAction(() => {
      this.pending[id] = { id, thumbnail, size, name, progress, type };
    });

    return this.pending[id];
  };

  /** updates progress for file */
  updateProgress = (id: UUID, loaded: number, total: number) => {
    if (!has(id, this.pending)) {
      return;
    }

    this.pending[id].progress = loaded / total;
  };

  /** removes pending item by id */
  removePending = (id: UUID) => {
    this.pending = omit([id], this.pending);
  };

  /** returns only image files */
  get filesImages() {
    return this.files.filter((file) => file && file.type === UploadType.Image);
  }

  /** returns only image pending */
  get pendingImages() {
    return values(this.pending).filter(
      (item) => item.type === UploadType.Image,
    );
  }

  /** returns only audio files */
  get filesAudios() {
    return this.files.filter((file) => file && file.type === UploadType.Audio);
  }

  /** returns only audio pending */
  get pendingAudios() {
    return values(this.pending).filter(
      (item) => item.type === UploadType.Audio,
    );
  }

  /** returns only document files */
  get filesDocuments() {
    return this.files.filter(
      (file) => file && file.type === UploadType.Document,
    );
  }

  /** returns only document pending */
  get pendingDocuments() {
    return values(this.pending).filter(
      (item) => item.type === UploadType.Document,
    );
  }
}
