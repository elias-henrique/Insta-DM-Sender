import { log } from "./logger.js";

const copy = (value) => (value === undefined || value === null ? value : structuredClone(value));

/**
 * A typed slot in chrome.storage.local. Everything the extension keeps lives in one of these,
 * so it survives page reloads and is shared by every Instagram tab and the popup.
 *
 * @template T
 * @param {string} key
 * @param {T} fallback returned (as a copy) while nothing is stored
 */
export function createStore(key, fallback) {
  return Object.freeze({
    key,

    /** @returns {Promise<T>} */
    async load() {
      try {
        const value = (await chrome.storage.local.get(key))[key];
        return value === undefined ? copy(fallback) : value;
      } catch {
        return copy(fallback);
      }
    },

    /** @param {T} value */
    async save(value) {
      try {
        await chrome.storage.local.set({ [key]: value });
        return true;
      } catch (error) {
        log(`não consegui salvar ${key}:`, error.message);
        return false;
      }
    },

    async clear() {
      try {
        await chrome.storage.local.remove(key);
      } catch {
        // nothing to clear
      }
    },

    /**
     * Calls `callback(newValue)` whenever any tab or the popup changes this key.
     * @returns {() => void} unsubscribe
     */
    subscribe(callback) {
      const listener = (changes, area) => {
        if (area !== "local" || !(key in changes)) return;
        const { newValue } = changes[key];
        callback(newValue === undefined ? copy(fallback) : newValue);
      };
      chrome.storage.onChanged.addListener(listener);
      return () => chrome.storage.onChanged.removeListener(listener);
    },
  });
}
