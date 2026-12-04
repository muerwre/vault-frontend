import { toStoredText, toUtf8mb3 } from './utf8mb3';

describe('utf8mb3', () => {
  it('drops characters outside the basic plane', () => {
    expect(toUtf8mb3('📚 книга 🎵')).toBe(' книга ');
  });

  it('keeps everything inside it', () => {
    expect(toUtf8mb3('Ключевский — «ёж» ✓')).toBe('Ключевский — «ёж» ✓');
  });

  it('trims and caps stored text after dropping', () => {
    expect(toStoredText('  📚 abc  ', 2)).toBe('ab');
  });
});
