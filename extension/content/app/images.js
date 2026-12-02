import { imageRef } from "../campaign/image.js";
import { StorageKey } from "../core/config.js";
import { log } from "../core/logger.js";

/** Unused images younger than this are kept: another tab may be about to use one. */
const PRUNE_GRACE_MS = 10 * 60_000;
const ID_BYTES = 12;

const keyOf = (id) => `${StorageKey.IMAGE_PREFIX}${id}`;

/** First bytes of the SHA-256 of the contents, in hex: the same image always gets the same id. */
async function contentId(dataUrl) {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dataUrl));
    return [...new Uint8Array(digest, 0, ID_BYTES)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
}

async function storedKeys() {
  const local = chrome.storage.local;
  return typeof local.getKeys === "function" ? local.getKeys() : Object.keys(await local.get(null));
}

/**
 * Message images. Their data is large, so each one lives in its own chrome.storage key
 * (igdsImage:<id>) and drafts, templates, campaigns and history keep only an
 * {@link import("../campaign/image.js").ImageRef}.
 */
export const imageStore = Object.freeze({
  /**
   * Stores an image (once per content: saving it again only refreshes it).
   * @returns {Promise<import("../campaign/image.js").StoredImage>}
   */
  async save({ name, type, size, width, height, dataUrl }) {
    const id = await contentId(dataUrl);
    const stored = { ...imageRef({ id, name, type, size, width, height }), dataUrl, savedAt: Date.now() };
    await chrome.storage.local.set({ [keyOf(id)]: stored });
    return stored;
  },

  /** @returns {Promise<import("../campaign/image.js").StoredImage|null>} */
  async load(id) {
    try {
      return (await chrome.storage.local.get(keyOf(id)))[keyOf(id)] ?? null;
    } catch {
      return null;
    }
  },

  /**
   * Deletes the stored images whose id is not in `referenced` (except recent ones).
   * @param {Set<string>} referenced
   * @returns {Promise<number>} how many were deleted
   */
  async prune(referenced, now = Date.now()) {
    try {
      const unused = (await storedKeys()).filter(
        (key) => key.startsWith(StorageKey.IMAGE_PREFIX) && !referenced.has(key.slice(StorageKey.IMAGE_PREFIX.length)),
      );
      if (!unused.length) return 0;
      const found = await chrome.storage.local.get(unused);
      const stale = unused.filter((key) => now - (found[key]?.savedAt ?? 0) > PRUNE_GRACE_MS);
      if (stale.length) await chrome.storage.local.remove(stale);
      return stale.length;
    } catch (error) {
      log("não consegui limpar as imagens sem uso:", error.message);
      return 0;
    }
  },
});
