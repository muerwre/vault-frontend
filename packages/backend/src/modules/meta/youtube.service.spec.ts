import { youtubeFetch } from '../../globals/youtube-fetch';

import { YoutubeService } from './youtube.service';

jest.mock('../../globals/youtube-fetch', () => ({ youtubeFetch: jest.fn() }));

const fetchMock = youtubeFetch as jest.Mock;

describe('YoutubeService', () => {
  const env = process.env;

  beforeEach(() => {
    fetchMock.mockReset();
    process.env = { ...env, GOOGLE_API_KEY: 'spec-key' };
  });

  afterAll(() => {
    process.env = env;
  });

  it('maps the found videos by id', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        items: [{ id: 'a', snippet: { title: 'A' } }, { id: 'b' }, {}],
      }),
    );

    const found = await new YoutubeService().fetchByIds(['a', 'b', 'gone']);

    expect(fetchMock.mock.calls[0][0].searchParams.get('id')).toBe('a,b,gone');
    expect([...found.keys()]).toEqual(['a', 'b']);
    expect(found.get('a')).toEqual({
      address: 'a',
      provider: 'youtube',
      metadata: { title: 'A', thumb: '', duration: '' },
    });
    expect(found.get('b').metadata.title).toBe('');
  });

  it('throws what YouTube says is wrong, or the status', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: { message: 'quota' } }, { status: 403 }),
    );
    await expect(new YoutubeService().fetchByIds(['a'])).rejects.toThrow(
      'quota',
    );

    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 500 }));
    await expect(new YoutubeService().fetchByIds(['a'])).rejects.toThrow('500');
  });

  it('asks nothing without ids or a key', async () => {
    await expect(new YoutubeService().fetchByIds([])).resolves.toEqual(
      new Map(),
    );

    process.env.GOOGLE_API_KEY = '';
    await expect(new YoutubeService().fetchByIds(['a'])).resolves.toEqual(
      new Map(),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
