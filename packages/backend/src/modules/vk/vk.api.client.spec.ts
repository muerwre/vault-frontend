import { VK } from 'vk-io';

import { VkApiService } from './vk.api';

jest.mock('vk-io', () => ({ VK: jest.fn() }));

const client = {
  upload: { photoAlbum: jest.fn() },
  api: { wall: { post: jest.fn() }, groups: { getById: jest.fn() } },
};

describe('VkApiService against a stubbed client', () => {
  const env = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    (VK as unknown as jest.Mock).mockImplementation(() => client);
    process.env = {
      ...env,
      NOTIFICATIONS_VK_API_KEY: 'spec-key',
      NOTIFICATIONS_VK_GROUP_ID: '42',
      NOTIFICATIONS_VK_ALBUM_ID: '7',
    };
  });

  afterAll(() => {
    process.env = env;
  });

  it('posts to the wall as the group', async () => {
    client.api.wall.post.mockResolvedValue({ post_id: 9 });
    const api = new VkApiService();

    await expect(
      api.postToWall('text', ['photo1_2', 'photo1_3']),
    ).resolves.toBe(9);
    expect(client.api.wall.post).toHaveBeenCalledWith({
      owner_id: -42,
      from_group: 1,
      message: 'text',
      attachments: 'photo1_2,photo1_3',
    });

    client.api.wall.post.mockResolvedValue({});
    await expect(api.postToWall('text', [])).resolves.toBeNull();
    expect(client.api.wall.post.mock.lastCall[0]).not.toHaveProperty(
      'attachments',
    );
  });

  it('uploads a photo to the album', async () => {
    client.upload.photoAlbum.mockImplementation(async ({ source }) => {
      source.value.destroy();
      return [{ toString: () => 'photo-42_1' }];
    });

    await expect(new VkApiService().uploadPhoto(__filename)).resolves.toBe(
      'photo-42_1',
    );
    expect(client.upload.photoAlbum).toHaveBeenCalledWith(
      expect.objectContaining({ album_id: 7, group_id: 42 }),
    );
  });

  it('says whether the token works', async () => {
    const api = new VkApiService();

    client.api.groups.getById.mockResolvedValueOnce({});
    await expect(api.checkToken()).resolves.toBe(true);

    client.api.groups.getById.mockRejectedValueOnce(new Error('expired'));
    await expect(api.checkToken()).resolves.toBe(false);
  });

  it('builds a new client only when the token changes', async () => {
    const api = new VkApiService();

    await api.checkToken();
    await api.checkToken();
    expect(VK).toHaveBeenCalledTimes(1);

    process.env.NOTIFICATIONS_VK_API_KEY = 'another-key';
    await api.checkToken();
    expect(VK).toHaveBeenLastCalledWith({ token: 'another-key' });
  });
});
