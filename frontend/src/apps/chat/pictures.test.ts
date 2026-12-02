import { describe, expect, it } from 'vitest';
import {
  CHAT_PICTURE_MAX_SIDE,
  CHAT_PICTURE_SKIP_BYTES,
  CHAT_PICTURE_TARGET_BYTES,
} from '@note/shared/manifest';
import { pretendSize, stubImagePipeline } from '../../test/images';
import { formatKilo, pictureName, shouldShrink, shrinkPicture } from './pictures';

/**
 * Whether a picked picture is worth re-encoding, and what comes out of it.
 *
 * Two things break a chat upload: size (a phone frame of five megabytes on a
 * phone uplink) and format (HEIC from an iPhone, which the server does not keep).
 * The tests below are about exactly those two, plus the promise that nothing here
 * can lose a picture: every failure path hands the original file back.
 */

const MB = 1024 * 1024;

const picture = (name = 'IMG_0042.jpeg', type = 'image/jpeg', size = 5 * MB) =>
  pretendSize(new File([new Uint8Array(8)], name, { type }), size);

describe('shouldShrink', () => {
  it('leaves a small JPEG, PNG or WebP exactly as it is', () => {
    expect(shouldShrink({ size: 120 * 1024, type: 'image/jpeg' })).toBe(false);
    expect(shouldShrink({ size: CHAT_PICTURE_SKIP_BYTES, type: 'image/png' })).toBe(false);
    expect(shouldShrink({ size: 380 * 1024, type: 'image/webp' })).toBe(false);
  });

  it('takes a photo the size of one taken by a phone', () => {
    expect(shouldShrink({ size: 5 * MB, type: 'image/jpeg' })).toBe(true);
  });

  it('converts a format the server will not keep, however small', () => {
    expect(shouldShrink({ size: 80 * 1024, type: 'image/heic' })).toBe(true);
  });

  it('never touches an animated GIF — a canvas would keep only its first frame', () => {
    expect(shouldShrink({ size: 6 * MB, type: 'image/gif' })).toBe(false);
  });
});

describe('pictureName', () => {
  it('gives the picture the extension of whatever it turned into', () => {
    expect(pictureName('IMG_0042.HEIC', 'image/jpeg')).toBe('IMG_0042.jpg');
    expect(pictureName('zrzut.png', 'image/webp')).toBe('zrzut.webp');
    expect(pictureName('bez nazwy', 'image/jpeg')).toBe('bez nazwy.jpg');
  });

  it('always offers a name the server recognises', () => {
    expect(pictureName('', 'image/png')).toBe('zdjecie.png');
    expect(pictureName('x'.repeat(200), 'image/jpeg').length).toBeLessThanOrEqual(114);
  });
});

describe('shrinkPicture', () => {
  it('hands back a browser that cannot decode the file, unchanged', async () => {
    const original = picture();
    // jsdom has no createImageBitmap at all — this is that case.
    await expect(shrinkPicture(original)).resolves.toBe(original);
  });

  it('hands back the original when the canvas cannot be painted', async () => {
    const pipeline = stubImagePipeline();
    HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    try {
      const original = picture();
      await expect(shrinkPicture(original)).resolves.toBe(original);
    } finally {
      pipeline.restore();
    }
  });

  it('scales the long side down and stops at the first picture small enough', async () => {
    const pipeline = stubImagePipeline({ encodedSize: 320 * 1024 });
    try {
      const out = await shrinkPicture(picture());

      expect(pipeline.sizes[0]).toEqual([Math.round(3024 * (CHAT_PICTURE_MAX_SIDE / 4032)), CHAT_PICTURE_MAX_SIDE]);
      expect(pipeline.sizes).toHaveLength(1);
      expect(out.type).toBe('image/jpeg');
      expect(out.name).toBe('IMG_0042.jpg');
      expect(out.size).toBe(320 * 1024);
    } finally {
      pipeline.restore();
    }
  });

  it('walks down the quality when the first answer is over the budget', async () => {
    const pipeline = stubImagePipeline({ encodedSize: CHAT_PICTURE_TARGET_BYTES + 10_000 });
    try {
      await shrinkPicture(picture());

      // Quality is what the eye forgives, so it goes first — and only when it has
      // nothing left to give does the picture lose pixels as well.
      expect(pipeline.qualities).toEqual([0.72, 0.61, 0.5, 0.72, 0.61, 0.5]);
      const [firstWidth] = pipeline.sizes[0];
      const [lastWidth] = pipeline.sizes[pipeline.sizes.length - 1];
      expect(lastWidth).toBeLessThan(firstWidth);
    } finally {
      pipeline.restore();
    }
  });

  it('keeps an iPhone picture by turning it into a JPEG the server keeps', async () => {
    const pipeline = stubImagePipeline();
    try {
      const out = await shrinkPicture(picture('IMG_0042.HEIC', 'image/heic', 9 * MB));
      expect(out.type).toBe('image/jpeg');
      expect(out.name).toBe('IMG_0042.jpg');
    } finally {
      pipeline.restore();
    }
  });

  it('keeps the transparency of a screenshot by going through WebP', async () => {
    const pipeline = stubImagePipeline();
    try {
      const out = await shrinkPicture(picture('zrzut.png', 'image/png', 3 * MB));
      expect(out.type).toBe('image/webp');
      expect(out.name).toBe('zrzut.webp');
    } finally {
      pipeline.restore();
    }
  });

  it('leaves a small PNG alone without even opening the decoder', async () => {
    const pipeline = stubImagePipeline();
    try {
      const original = picture('ikona.png', 'image/png', 30 * 1024);
      await expect(shrinkPicture(original)).resolves.toBe(original);
      expect(pipeline.sizes).toEqual([]);
    } finally {
      pipeline.restore();
    }
  });
});

describe('formatKilo', () => {
  it('reads the way a person says it', () => {
    expect(formatKilo(820)).toBe('820 B');
    expect(formatKilo(320 * 1024)).toBe('320 kB');
    expect(formatKilo(2 * 1024 * 1024)).toBe('2.0 MB');
  });
});
