import { Limits } from "../core/config.js";
import { formatBytes } from "../core/utils.js";

/**
 * The image a message can carry: reading what the user picks, and turning the stored copy back into a file.
 *
 * @typedef {Object} StoredImage   kept in chrome.storage, one key per image
 * @property {string} id           hash of the contents: the same image is stored once
 * @property {string} name
 * @property {string} type         image/jpeg or image/png
 * @property {number} size         bytes
 * @property {number} width
 * @property {number} height
 * @property {string} dataUrl
 * @property {number} savedAt
 *
 * @typedef {Object} ImageRef      what drafts, templates, campaigns and history hold: the image without its data
 * @property {string} id
 * @property {string} name
 * @property {string} type
 * @property {number} size
 * @property {number} width
 * @property {number} height
 */

/** Formats kept as they are; anything else is converted to JPEG. */
const KEPT_TYPES = new Set(["image/jpeg", "image/png"]);
/** Tried in order until the JPEG fits in IMAGE_MAX_BYTES. */
const JPEG_QUALITIES = Object.freeze([0.92, 0.85, 0.75, 0.6]);

/** A problem with the picked file; the message is shown to the user (pt-BR). */
export class ImageError extends Error {}

/** @returns {ImageRef} */
export const imageRef = ({ id, name, type, size, width, height }) => ({ id, name, type, size, width, height });

const readAsDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error("leitura falhou"));
    reader.readAsDataURL(blob);
  });

/** "foto.webp" → "foto.jpg" */
const jpegName = (name) => `${String(name ?? "").replace(/\.[^./\\]*$/, "") || "imagem"}.jpg`;

const canvasToJpeg = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** Draws the image on white (JPEG has no transparency), scaled down to fit IMAGE_MAX_SIDE, and encodes it. */
async function toJpeg(bitmap) {
  const scale = Math.min(1, Limits.IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of JPEG_QUALITIES) {
    const blob = await canvasToJpeg(canvas, quality);
    if (blob && blob.size <= Limits.IMAGE_MAX_BYTES) return { blob, width: canvas.width, height: canvas.height };
  }
  throw new ImageError("a imagem continua pesada demais mesmo comprimida");
}

/**
 * Reads an image picked by the user. JPEG and PNG within the limits are kept as they are;
 * other formats (WebP, GIF, AVIF…), heavier files and huge images are converted to JPEG.
 * @param {File} file
 * @returns {Promise<{ name: string, type: string, size: number, width: number, height: number, dataUrl: string, converted: boolean }>}
 * @throws {ImageError}
 */
export async function prepareImage(file) {
  if (!file?.type?.startsWith("image/")) throw new ImageError("o arquivo não é uma imagem");
  if (file.size > Limits.IMAGE_INPUT_MAX_BYTES) {
    throw new ImageError(`o arquivo passa de ${formatBytes(Limits.IMAGE_INPUT_MAX_BYTES)}`);
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageError("não consegui abrir a imagem");
  }
  try {
    const { width, height } = bitmap;
    const keep =
      KEPT_TYPES.has(file.type) && file.size <= Limits.IMAGE_MAX_BYTES && Math.max(width, height) <= Limits.IMAGE_MAX_SIDE;
    if (keep) {
      const dataUrl = await readAsDataUrl(file);
      return { name: file.name || "imagem", type: file.type, size: file.size, width, height, dataUrl, converted: false };
    }
    const jpeg = await toJpeg(bitmap);
    const dataUrl = await readAsDataUrl(jpeg.blob);
    return {
      name: jpegName(file.name),
      type: "image/jpeg",
      size: jpeg.blob.size,
      width: jpeg.width,
      height: jpeg.height,
      dataUrl,
      converted: true,
    };
  } finally {
    bitmap.close();
  }
}

/** The stored data URL back as a Blob. */
export function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(",");
  const type = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? "application/octet-stream";
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type });
}

/** A fresh File for one send. */
export const imageFile = (blob, { name, type }) => new File([blob], name, { type, lastModified: Date.now() });
