import {
  PICTURE_MAX_SIDE,
  PICTURE_MIN_QUALITY,
  PICTURE_QUALITY,
  PICTURE_SKIP_BYTES,
  PICTURE_TARGET_BYTES,
} from '@note/shared/manifest';

/**
 * Making a picked picture small enough to send from a phone.
 *
 * A camera these days hands over 4–8 MB for one frame, and the uplink of a phone
 * is the slowest wire in the whole chain. Shrinking to `PICTURE_MAX_SIDE`
 * pixels and re-encoding in the browser means the person waits a heartbeat
 * instead of watching a progress bar, and the server keeps its disk for
 * everybody — a chat is not a photo drive, and neither is a document.
 *
 * This lives in `shared` because two applications pick pictures the same way and
 * must not disagree about what "small enough" means: the Czaty window sends a
 * photo into a message, the Workspace window puts one into a document, and both
 * walk the very same ladder of sizes and qualities.
 *
 * Nothing here can fail the send: a browser that cannot decode the file (or
 * cannot paint a canvas) gets the original bytes back, exactly as before.
 */

/** Formats the backend agrees to keep, and the extension each one travels under. */
const EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

/** Qualities the encoder tries, best first, until the picture fits the budget. */
const QUALITIES = [
  PICTURE_QUALITY,
  (PICTURE_QUALITY + PICTURE_MIN_QUALITY) / 2,
  PICTURE_MIN_QUALITY,
];

/**
 * Is this file worth re-encoding?
 *
 * A small JPEG is already what we are aiming at, so leaving it byte-for-byte
 * intact keeps its original quality. A GIF is left alone for a different reason:
 * a canvas sees only its first frame, and a sticker is not worth losing the rest.
 */
export function shouldShrink(file: { size: number; type: string }): boolean {
  if (file.type === 'image/gif') return false;
  if (file.size <= PICTURE_SKIP_BYTES && file.type in EXTENSION) return false;
  return true;
}

/** PNG keeps its transparency in WebP; everything else goes out as JPEG. */
function outputType(file: { type: string }): string {
  return file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
}

/** The file's own name with the extension of whatever it turned into. */
export function pictureName(name: string, mime: string): string {
  const base = String(name ?? '')
    .replace(/\.[^.]{1,8}$/, '')
    .trim()
    .slice(0, 110);
  return `${base || 'zdjecie'}${EXTENSION[mime] ?? '.jpg'}`;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** Bytes plus the name and type they will be uploaded under. */
const asPicture = (blob: Blob, file: File): File =>
  new File([blob], pictureName(file.name, blob.type), { type: blob.type || 'image/jpeg' });

/** One scaled, painted, encoded attempt; null when this browser will not paint. */
async function paint(
  bitmap: ImageBitmap,
  scale: number,
  type: string,
  quality: number,
): Promise<Blob | null> {
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, width, height);

  const blob = await encode(canvas, type, quality);
  // A browser without WebP in canvas hands back something else — JPEG is smaller anyway.
  if (blob && type !== 'image/jpeg' && blob.type !== type) return encode(canvas, 'image/jpeg', quality);
  return blob;
}

/**
 * Resize and re-encode a picked picture, or hand back the original untouched.
 *
 * The loop stops at the first attempt under `PICTURE_TARGET_BYTES`, which in
 * practice means the first or the second one. The result always carries an
 * extension the server recognises, because the address it is uploaded under is
 * the name it will be served with.
 */
export async function shrinkPicture(file: File): Promise<File> {
  if (!shouldShrink(file) || typeof createImageBitmap !== 'function') return file;

  let bitmap: ImageBitmap;
  try {
    // EXIF orientation is applied here: a photo taken sideways arrives upright.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file; // a format this browser cannot read — the server has the last word
  }

  try {
    const fit = Math.min(1, PICTURE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const type = outputType(file);
    let smallest: Blob | null = null;

    for (const step of [1, 0.72]) {
      for (const quality of QUALITIES) {
        const blob = await paint(bitmap, fit * step, type, quality);
        if (!blob) return file;
        if (!smallest || blob.size < smallest.size) smallest = blob;
        if (smallest.size <= PICTURE_TARGET_BYTES) return asPicture(smallest, file);
      }
    }
    return smallest ? asPicture(smallest, file) : file;
  } finally {
    bitmap.close?.();
  }
}

/** Kilobytes, the way a person reads them: "320 kB", not "327680". */
export function formatKilo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kilo = bytes / 1024;
  return `${kilo >= 1024 ? (kilo / 1024).toFixed(1) : Math.round(kilo)} ${kilo >= 1024 ? 'MB' : 'kB'}`;
}
