import { describe, expect, it } from 'vitest';
import { TRANSLATOR_AUTO } from '@note/shared/manifest';
import { isKnownLanguage, languageLabel, partnerOf, swapPair, wireCode } from './languages';

/**
 * The two decisions the window makes about languages, and the code that turns a
 * choice into what goes over the wire.
 */

const defaults = { default_source: 'pl', default_target: 'en' };

describe('languageLabel', () => {
  it('names a language the way a person would', () => {
    expect(languageLabel('pl')).toBe('Polski');
    expect(languageLabel('de')).toBe('Niemiecki');
  });

  it('names detection, and never blanks out on an unknown code', () => {
    expect(languageLabel(TRANSLATOR_AUTO)).toBe('Auto wykryj');
    expect(languageLabel('xx')).toBe('xx');
  });
});

describe('isKnownLanguage', () => {
  it('accepts the list and detection, refuses the rest', () => {
    expect(isKnownLanguage('ja')).toBe(true);
    expect(isKnownLanguage(TRANSLATOR_AUTO)).toBe(true);
    expect(isKnownLanguage('')).toBe(false);
    expect(isKnownLanguage('http://10.0.0.5')).toBe(false);
  });
});

describe('partnerOf', () => {
  it('sends the usual source language to the usual target', () => {
    expect(partnerOf('pl', 'pl', 'en')).toBe('en');
  });

  it('brings anything else back to the usual source language', () => {
    // A German letter is translated into Polish — not into the English nobody asked for.
    expect(partnerOf('de', 'pl', 'en')).toBe('pl');
    expect(partnerOf('en', 'pl', 'en')).toBe('pl');
  });
});

describe('wireCode', () => {
  it('sends no code at all for detection', () => {
    expect(wireCode(TRANSLATOR_AUTO)).toBe('');
    expect(wireCode('pl')).toBe('pl');
  });
});

describe('swapPair', () => {
  it('exchanges the two languages', () => {
    expect(swapPair({ source: 'pl', target: 'de' }, defaults)).toEqual({ source: 'de', target: 'pl' });
  });

  it('has nothing to swap when detection is on, so the pair comes from the defaults', () => {
    expect(swapPair({ source: TRANSLATOR_AUTO, target: 'de' }, defaults)).toEqual({
      source: 'de',
      target: 'pl',
    });
    // Target is the usual source language, so the other default takes its place.
    expect(swapPair({ source: TRANSLATOR_AUTO, target: 'pl' }, defaults)).toEqual({
      source: 'pl',
      target: 'en',
    });
  });

  it('never leaves a language pointing at itself', () => {
    for (const target of ['pl', 'en', 'de', 'ru']) {
      const swapped = swapPair({ source: TRANSLATOR_AUTO, target }, defaults);
      expect(swapped.source).not.toBe(swapped.target);
    }
  });
});
