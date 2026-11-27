import { describe, expect, it } from 'vitest';
import { shouldRecompress } from './image';

/**
 * Whether a picture is worth re-encoding before it goes out.
 *
 * The rule is about the two things that actually break an upload: size (a phone
 * frame of 8 MB) and format (HEIC from an iPhone, which the models do not read).
 */

const file = (size: number, type: string) => ({ size, type });

describe('shouldRecompress', () => {
  it('leaves a small JPEG or PNG exactly as it is', () => {
    expect(shouldRecompress(file(120 * 1024, 'image/jpeg'))).toBe(false);
    expect(shouldRecompress(file(250 * 1024, 'image/png'))).toBe(false);
  });

  it('shrinks a photo the size of one taken by a phone', () => {
    expect(shouldRecompress(file(9 * 1024 * 1024, 'image/jpeg'))).toBe(true);
  });

  it('converts a format the models do not speak, however small', () => {
    expect(shouldRecompress(file(80 * 1024, 'image/heic'))).toBe(true);
    expect(shouldRecompress(file(80 * 1024, 'image/webp'))).toBe(true);
  });

  it('re-encodes a big PNG into something smaller than itself', () => {
    expect(shouldRecompress(file(4 * 1024 * 1024, 'image/png'))).toBe(true);
  });
});
