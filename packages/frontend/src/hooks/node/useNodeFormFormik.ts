import { useCallback, useRef } from 'react';

import {
  FormikConfig,
  FormikHelpers,
  useFormik,
  useFormikContext,
} from 'formik';
import { object } from 'yup';

import { INode } from '~/types';
import { Uploader } from '~/utils/context/UploaderContextProvider';
import { useUploadsTracker } from '~/utils/context/UploadsTrackerProvider';
import { getValidationErrors } from '~/utils/errors/getValidationErrors';
import { showErrorToast } from '~/utils/errors/showToast';
import { showToastInfo } from '~/utils/toast';

const validationSchema = object().shape({});

const afterSubmit =
  ({ resetForm, setSubmitting, setErrors }: FormikHelpers<INode>) =>
  (error?: unknown) => {
    setSubmitting(false);

    if (error) {
      showErrorToast(error);
      return;
    }

    if (getValidationErrors(error)) {
      setErrors(getValidationErrors(error)!);
      return;
    }

    if (resetForm) {
      resetForm();
    }
  };

export const useNodeFormFormik = (
  values: INode,
  uploader: Uploader,
  stopEditing: () => void,
  sendSaveRequest: (node: INode) => Promise<unknown>,
) => {
  const { current: initialValues } = useRef(values);
  const { isUploading } = useUploadsTracker();

  const onReset = useCallback(() => {
    uploader.setFiles([]);

    if (stopEditing) stopEditing();
  }, [uploader, stopEditing]);

  const onSubmit = useCallback<FormikConfig<INode>['onSubmit']>(
    async (values, helpers) => {
      // a file still on its way would be missing from the saved node
      if (isUploading) {
        showToastInfo('Дождитесь, пока файлы загрузятся');
        return;
      }

      try {
        await sendSaveRequest({ ...values, files: uploader.files });
        afterSubmit(helpers)();
      } catch (error) {
        afterSubmit(helpers)(error);
      }
    },
    [sendSaveRequest, uploader.files, isUploading],
  );

  return useFormik<INode>({
    initialValues,
    validationSchema,
    onSubmit,
    onReset,
    initialStatus: '',
    validateOnChange: true,
  });
};

export const useNodeFormContext = () => useFormikContext<INode>();
