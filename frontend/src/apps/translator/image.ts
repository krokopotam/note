import { TRANSLATOR_IMAGE_MAX_SIDE } from '@note/shared/manifest';

/**
 * Getting a picture into a shape a vision model accepts.
 *
 * A phone photo is 8–12 MB, and an iPhone adds HEIC, which most of the models
 * here cannot read at all. Shrinking to `TRANSLATOR_IMAGE_MAX_SIDE` pixels and
 * re-encoding to JPEG in the browser fixes both problems before a byte is sent:
 * the upload is small, the format is one every model knows, and the text on the
 * picture is still text at 1600 pixels.
 */

/** Small and already a format the models speak — send it as it is. */
export function shouldRecompress(file: { size: number; type: string }): boolean {
  const smallEnough = file.size <= 250 * 1024;
  const alreadyFine = file.type === 'image/jpeg' || file.type === 'image/png';
  return !(smallEnough && alreadyFine);
}

type CanvasBlob = (
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
) => Promise<Blob | null>;

const toBlob: CanvasBlob = (canvas, type, quality) =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Resize and re-encode, or hand back the original when the browser cannot do it.
 *
 * An unreadable format (jsdom, or a file the browser refuses to decode) is not a
 * reason to fail the person's request — the raw file goes out and the model, or
 * the error message from it, decides.
 */
export async function prepareImage(file: File): Promise<Blob | File> {
  if (!shouldRecompress(file) || typeof createImageBitmap !== 'function') return file;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, TRANSLATOR_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close?.();
      return file;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    return (await toBlob(canvas, 'image/jpeg', 0.85)) ?? file;
  } catch {
    return file;
  }
}

/** Name worth showing under a thumbnail: the file's own, or a stand-in. */
export const imageLabel = (file: File): string => file.name || 'zdjęcie';
