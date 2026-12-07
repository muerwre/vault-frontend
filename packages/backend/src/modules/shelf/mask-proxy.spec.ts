import { maskProxy } from './shelf.service';

describe('maskProxy', () => {
  it('hides a password and nothing else', () => {
    expect(maskProxy('socks5://user:secret@10.0.0.1:1080')).toBe(
      'socks5://user:***@10.0.0.1:1080',
    );
    expect(maskProxy('http://user:secret@proxy.example:3128')).toBe(
      'http://user:***@proxy.example:3128',
    );
  });

  it('leaves a url without a password, or none, as it is', () => {
    expect(maskProxy('socks5://127.0.0.1:34599')).toBe(
      'socks5://127.0.0.1:34599',
    );
    expect(maskProxy('')).toBe('');
  });
});
