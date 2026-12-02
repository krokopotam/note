/**
 * Test helper: the browser's own picture pipeline.
 *
 * jsdom decodes no images and paints no canvas, so the code that shrinks a photo
 * before it is sent can only be tested by handing it a browser that can: a bitmap
 * of a known size, a canvas that remembers what it was asked for, and an encoder
 * that answers with bytes of a size the test chose.
 */

export interface Painted {
  /** Width and height of every canvas the code under test painted. */
  sizes: Array<[number, number]>;
  /** Qualities it encoded with, in the order it tried them. */
  qualities: number[];
  restore: () => void;
}

const KB = 1024;

/**
 * @param encodedSize bytes the encoder answers with; the loop stops at the first
 *   attempt small enough, so a big number makes it walk down to the last quality.
 * @param source size of the picture the browser decoded
 */
export function stubImagePipeline(
  options: { encodedSize?: number; source?: [number, number] } = {},
): Painted {
  const encodedSize = options.encodedSize ?? 150 * KB;
  const [sourceWidth, sourceHeight] = options.source ?? [3024, 4032];

  const sizes: Array<[number, number]> = [];
  const qualities: number[] = [];

  const scope = globalThis as unknown as { createImageBitmap?: unknown };
  const wasBitmap = scope.createImageBitmap;
  const wasToBlob = HTMLCanvasElement.prototype.toBlob;
  const wasContext = HTMLCanvasElement.prototype.getContext;

  scope.createImageBitmap = async () => ({
    width: sourceWidth,
    height: sourceHeight,
    close: () => undefined,
  });

  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: () => undefined })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  HTMLCanvasElement.prototype.toBlob = function toBlob(
    callback: (blob: Blob | null) => void,
    type?: string | null,
    quality?: number,
  ) {
    sizes.push([this.width, this.height]);
    if (typeof quality === 'number') qualities.push(Number(quality.toFixed(2)));
    callback(new Blob([new Uint8Array(encodedSize)], { type: type ?? 'image/jpeg' }));
  };

  return {
    sizes,
    qualities,
    restore: () => {
      if (wasBitmap) scope.createImageBitmap = wasBitmap;
      else delete scope.createImageBitmap;
      HTMLCanvasElement.prototype.toBlob = wasToBlob;
      HTMLCanvasElement.prototype.getContext = wasContext;
    },
  };
}

/** A file that only pretends to weigh that much — nobody needs those bytes for real. */
export function pretendSize(file: File, size: number): File {
  Object.defineProperty(file, 'size', { value: size });
  return file;
}
