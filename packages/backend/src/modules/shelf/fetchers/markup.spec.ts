import { preferAuthor } from './markup';

describe('preferAuthor', () => {
  const books = [
    { author: 'Peter V. Brett' },
    { author: 'Стивен Кинг' },
    { author: null },
  ];

  it('keeps the books whose byline mentions the author', () => {
    expect(preferAuthor(books, 'brett')).toEqual([books[0]]);
    expect(preferAuthor(books, 'Кинг, Стивен')).toEqual([books[1]]);
  });

  it('keeps every book when no byline matches', () => {
    expect(preferAuthor(books, 'Tolkien')).toEqual(books);
  });

  it('ignores a missing author and one with initials alone', () => {
    expect(preferAuthor(books, undefined)).toEqual(books);
    expect(preferAuthor(books, 'P. V.')).toEqual(books);
  });
});
