import { TRANSLATOR_AUTO, TRANSLATOR_LANGUAGES } from '@note/shared/manifest';

/**
 * Language choices, and the two small decisions the window makes about them.
 *
 * The list itself is shared with the backend (it validates codes with it), so a
 * language added there shows up here without anybody remembering to edit two files.
 */

export const LANGUAGES = TRANSLATOR_LANGUAGES;

/** „pl" → „Polski"; an unknown code is shown as it came, never as a blank. */
export function languageLabel(code: string): string {
  if (code === TRANSLATOR_AUTO) return 'Auto wykryj';
  return LANGUAGES.find((language) => language.code === code)?.label ?? code;
}

export const isKnownLanguage = (code: string): boolean =>
  code === TRANSLATOR_AUTO || LANGUAGES.some((language) => language.code === code);

/**
 * Where the other side of a detected language should point.
 *
 * The rule is the one from the standalone translator and it is about not making
 * the person fix things by hand: text found in the usual source language goes to
 * the usual target, anything else comes back to the usual source. A German
 * letter is translated into Polish, not into the English nobody asked for.
 */
export function partnerOf(
  detected: string,
  defaultSource: string,
  defaultTarget: string,
): string {
  return detected === defaultSource ? defaultTarget : defaultSource;
}

/** A code the backend accepts: „auto" is not a language, it is a question. */
export const wireCode = (code: string): string => (code === TRANSLATOR_AUTO ? '' : code);

/**
 * Swapping a pair, with the one case that is not a swap: with detection on there
 * is no source language to move to the other side, so the language in front of us
 * moves back and the empty slot takes the pair the account usually starts from.
 */
export function swapPair(
  pair: { source: string; target: string },
  defaults: { default_source: string; default_target: string },
): { source: string; target: string } {
  if (pair.source !== TRANSLATOR_AUTO) return { source: pair.target, target: pair.source };

  const back = pair.target === defaults.default_source ? defaults.default_target : defaults.default_source;
  return { source: pair.target, target: back };
}
