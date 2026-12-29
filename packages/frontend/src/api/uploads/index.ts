import { ApiUploadFileRequest, ApiUploadFIleResult } from '~/api/uploads/types';
import { API } from '~/constants/api';
import { UploadTarget, UploadType } from '~/constants/uploads';
import { api, unwrap } from '~/utils/api';

export const apiUploadFile = ({
  file,
  target = UploadTarget.Others,
  type = UploadType.Image,
  onProgress,
  signal,
}: ApiUploadFileRequest) => {
  const data = new FormData();
  data.append('file', file);

  return api
    .post<ApiUploadFIleResult>(API.USER.UPLOAD(target, type), data, {
      onUploadProgress: onProgress,
      signal,
    })
    .then(unwrap);
};
