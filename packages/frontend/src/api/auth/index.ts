import { TelegramUser } from '@v9v/ts-react-telegram-login';
import type { UserPreferences } from '@vault/common/constants';

import { API } from '~/constants/api';
import { api, unwrap } from '~/utils/api';

import {
  ApiAttachSocialRequest,
  ApiAttachSocialResult,
  ApiAuthGetUpdatesRequest,
  ApiAuthGetUpdatesResult,
  ApiAuthGetUserProfileRequest,
  ApiAuthGetUserProfileResult,
  ApiGetUserNodesRequest,
  ApiGetUserNodesResult,
  ApiAuthGetUserResult,
  ApiCheckRestoreCodeRequest,
  ApiCheckRestoreCodeResult,
  ApiDropSocialRequest,
  ApiDropSocialResult,
  ApiGetSocialsResult,
  ApiLoginWithSocialRequest,
  ApiLoginWithSocialResult,
  ApiRestoreCodeRequest,
  ApiRestoreCodeResult,
  ApiSuggestUsersResult,
  ApiUpdatePhotoRequest,
  ApiUpdateUserRequest,
  ApiUpdateUserResult,
  ApiUserLoginRequest,
  ApiUserLoginResult,
} from './types';

export const apiUserLogin = ({ username, password }: ApiUserLoginRequest) =>
  api
    .post<ApiUserLoginResult>(API.USER.LOGIN, { username, password })
    .then(unwrap);

export const apiAuthGetUser = () =>
  api.get<ApiAuthGetUserResult>(API.USER.ME).then(unwrap);

export const apiAuthGetUserProfile = ({
  username,
}: ApiAuthGetUserProfileRequest) =>
  api.get<ApiAuthGetUserProfileResult>(API.USER.PROFILE(username)).then(unwrap);

/** Users to mention, by a part of their current or a former username. */
export const apiSuggestUsers = (search: string) =>
  api
    .get<ApiSuggestUsersResult>(API.USER.SUGGEST, { params: { search } })
    .then(unwrap);

/**
 * A user's nodes as lab-card items, whole nodes with comment counts, so the
 * profile can draw them as flow cells or lab cards from the same listing.
 */
export const apiGetUserNodes = ({
  username,
  after,
  limit,
  search,
}: ApiGetUserNodesRequest) =>
  api
    .get<ApiGetUserNodesResult>(API.USER.NODES(username), {
      params: { after, limit, search, full: true },
    })
    .then(unwrap);

export const apiAuthGetUpdates = ({
  exclude_dialogs,
  last,
}: ApiAuthGetUpdatesRequest) =>
  api
    .get<ApiAuthGetUpdatesResult>(API.USER.GET_UPDATES, {
      params: { exclude_dialogs, last },
    })
    .then(unwrap);

export const apiUpdateUser = ({ user }: ApiUpdateUserRequest) =>
  api.patch<ApiUpdateUserResult>(API.USER.ME, user).then(unwrap);

/** Changes only the preferences named; answers with the whole user. */
export const apiUpdatePreferences = (preferences: Partial<UserPreferences>) =>
  api
    .patch<ApiUpdateUserResult>(API.USER.PREFERENCES, preferences)
    .then(unwrap);

export const apiUpdatePhoto = ({ file }: ApiUpdatePhotoRequest) =>
  api.post<ApiUpdateUserResult>(API.USER.UPDATE_PHOTO, file).then(unwrap);

export const apiDeletePhoto = () =>
  api.delete<ApiUpdateUserResult>(API.USER.UPDATE_PHOTO).then(unwrap);

export const apiUpdateCover = ({ file }: ApiUpdatePhotoRequest) =>
  api.post<ApiUpdateUserResult>(API.USER.UPDATE_COVER, file).then(unwrap);

export const apiDeleteCover = () =>
  api.delete<ApiUpdateUserResult>(API.USER.UPDATE_COVER).then(unwrap);

export const apiRequestRestoreCode = (field: string) =>
  api.post<{ field: string }>(API.USER.REQUEST_CODE(), { field }).then(unwrap);

export const apiCheckRestoreCode = ({ code }: ApiCheckRestoreCodeRequest) =>
  api.get<ApiCheckRestoreCodeResult>(API.USER.REQUEST_CODE(code)).then(unwrap);

export const apiRestoreCode = ({ code, password }: ApiRestoreCodeRequest) =>
  api
    .put<ApiRestoreCodeResult>(API.USER.REQUEST_CODE(code), { password })
    .then(unwrap);

export const apiGetSocials = () =>
  api.get<ApiGetSocialsResult>(API.USER.GET_SOCIALS).then(unwrap);

export const apiDropSocial = ({ id, provider }: ApiDropSocialRequest) =>
  api
    .delete<ApiDropSocialResult>(API.USER.DROP_SOCIAL(provider, id))
    .then(unwrap);

export const apiAttachSocial = ({ token }: ApiAttachSocialRequest) =>
  api
    .post<ApiAttachSocialResult>(API.USER.ATTACH_SOCIAL, { token })
    .then(unwrap);

export const apiLoginWithSocial = ({
  token,
  username,
  password,
}: ApiLoginWithSocialRequest) =>
  api
    .put<ApiLoginWithSocialResult>(API.USER.LOGIN_WITH_SOCIAL, {
      token,
      username,
      password,
    })
    .then(unwrap);

export const apiAttachTelegram = (data: TelegramUser) =>
  api.post(API.USER.ATTACH_TELEGRAM, data);
