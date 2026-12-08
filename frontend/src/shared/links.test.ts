import { describe, expect, it } from 'vitest';
import { hrefFor, splitLinks } from './links';

/**
 * What a written address becomes on screen.
 *
 * A message is kept exactly as it was typed; this only decides where it splits
 * into words and links — and a link must go somewhere, even when the person
 * wrote it without a scheme.
 */

const hrefs = (text: string): Array<string | null> => splitLinks(text).map((segment) => segment.href);
const texts = (text: string): string[] => splitLinks(text).map((segment) => segment.text);

describe('hrefFor', () => {
  it('gives a bare www an address to travel on', () => {
    expect(hrefFor('www.example.pl')).toBe('https://www.example.pl');
  });

  it('leaves a written scheme alone', () => {
    expect(hrefFor('http://192.168.0.1:8080')).toBe('http://192.168.0.1:8080');
  });
});

describe('splitLinks', () => {
  it('keeps ordinary words as one piece of text', () => {
    expect(splitLinks('czekałem na Ciebie pod mostem')).toEqual([
      { text: 'czekałem na Ciebie pod mostem', href: null },
    ]);
    expect(splitLinks('')).toEqual([]);
  });

  it('cuts an address out of the sentence around it', () => {
    expect(splitLinks('sprawdz https://note.wincyj.pl i powiedz')).toEqual([
      { text: 'sprawdz ', href: null },
      { text: 'https://note.wincyj.pl', href: 'https://note.wincyj.pl' },
      { text: ' i powiedz', href: null },
    ]);
  });

  it('links two addresses in one message', () => {
    expect(hrefs('a https://a.pl b http://b.pl/c?x=1&y=2 d')).toEqual([
      null,
      'https://a.pl',
      null,
      'http://b.pl/c?x=1&y=2',
      null,
    ]);
  });

  it('leaves the period of the sentence out of the address', () => {
    expect(texts('wejdź na https://example.com.')).toEqual(['wejdź na ', 'https://example.com', '.']);
    expect(texts('to strona www.example.pl!')).toEqual(['to strona ', 'www.example.pl', '!']);
  });

  it('stops an address at the line break that follows it', () => {
    expect(splitLinks('o 18:00\nhttps://example.pl\nto tu')).toEqual([
      { text: 'o 18:00\n', href: null },
      { text: 'https://example.pl', href: 'https://example.pl' },
      { text: '\nto tu', href: null },
    ]);
  });

  it('keeps a question mark that belongs to the query string', () => {
    expect(hrefs('https://example.pl/?szukaj=kot')).toEqual(['https://example.pl/?szukaj=kot']);
  });

  it('does not invent a page out of a bare www', () => {
    expect(hrefs('pisałem coś o tym, no www.')).toEqual([null]);
    expect(texts('pisałem coś o tym, no www.')).toEqual(['pisałem coś o tym, no www.']);
  });

  it('does not repeat the words when a www. turns out not to be a page', () => {
    // Dawniej cały tekst wychodził dwa razy obok siebie.
    expect(texts('patrz www.x i tyle')).toEqual(['patrz www.x', ' i tyle']);
    expect(texts('to www.b!')).toEqual(['to www.b!']);
    expect(texts('no www.x, a potem www.y')).toEqual(['no www.x,', ' a potem www.y']);
  });

  it('accepts a short host name and a comma after the address', () => {
    expect(texts('a www.b.pl, ok')).toEqual(['a ', 'www.b.pl', ', ok']);
    expect(splitLinks('to strona www.b.pl!')).toEqual([
      { text: 'to strona ', href: null },
      { text: 'www.b.pl', href: 'https://www.b.pl' },
      { text: '!', href: null },
    ]);
  });

  it('keeps a bracket pair that the address carries with it', () => {
    // Adres Wikipedii ma swoje nawiasy — obciecie tego jednego dawalo link, ktory
    // prowadzi pod adres, ktory nie istnieje.
    expect(texts('wejdź na https://pl.wikipedia.org/wiki/Kot_(zwierze)')).toEqual([
      'wejdź na ',
      'https://pl.wikipedia.org/wiki/Kot_(zwierze)',
    ]);
    expect(hrefs('https://a.pl/x_(1)/y')).toEqual(['https://a.pl/x_(1)/y']);
  });

  it('still closes the sentence around an address that has no bracket of its own', () => {
    expect(texts('wejdź na https://a.pl/x)')).toEqual(['wejdź na ', 'https://a.pl/x', ')']);
    expect(texts('(strona https://a.pl).')).toEqual(['(strona ', 'https://a.pl', ').']);
  });

  it('keeps its own bracket and leaves the bracket of the sentence outside', () => {
    expect(texts('(patrz https://a.pl/x_(y))')).toEqual(['(patrz ', 'https://a.pl/x_(y)', ')']);
  });

  it('puts nothing in front of a message that is only an address', () => {
    expect(splitLinks('https://example.pl')).toEqual([
      { text: 'https://example.pl', href: 'https://example.pl' },
    ]);
  });
});
