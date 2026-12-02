import { DEFAULT_SETTINGS } from "../campaign/settings.js";
import { StorageKey } from "../core/config.js";
import { createStore } from "../core/storage.js";

/**
 * Everything the extension keeps, one chrome.storage slot each.
 *
 * Shapes:
 *  - templates: [{ id, name, body, image, createdAt, updatedAt }]
 *  - draft:     { templateId, name, body, image }     message in the editor
 *               image = ImageRef|null (campaign/image.js); the image data has its own key per image
 *               (igdsImage:<id>, see app/images.js), so these slots stay small
 *  - blacklist: ["username", …]
 *  - settings:  SendingSettings
 *  - lists:     { followers: InstagramList|null, following: InstagramList|null }
 *               InstagramList = { ownerId, users: [{ username, fullName }], nextMaxId, complete, fetchedAt }
 *  - imported:  { users: [{ username, fullName }], files: [{ name, count, duplicates, invalid, at }] }
 *  - audience:  { segment, excluded: ["username", …] }  people unchecked by the user
 *  - campaign:  Campaign|null                          the current (or last) campaign
 *  - history:   [HistoryEntry]                         newest first
 *  - sendLog:   [timestamp, …]                         messages sent in the last 24 h (all campaigns)
 *  - guard:     { lastBlockAt }                        last Instagram limit warning
 */
export const stores = Object.freeze({
  templates: createStore(StorageKey.TEMPLATES, []),
  draft: createStore(StorageKey.DRAFT, { templateId: null, name: "", body: "", image: null }),
  blacklist: createStore(StorageKey.BLACKLIST, []),
  settings: createStore(StorageKey.SETTINGS, DEFAULT_SETTINGS),
  lists: createStore(StorageKey.INSTAGRAM_LISTS, { followers: null, following: null }),
  imported: createStore(StorageKey.IMPORTED, { users: [], files: [] }),
  audience: createStore(StorageKey.AUDIENCE, { segment: "none", excluded: [] }),
  campaign: createStore(StorageKey.CAMPAIGN, null),
  history: createStore(StorageKey.HISTORY, []),
  sendLog: createStore(StorageKey.SEND_LOG, []),
  guard: createStore(StorageKey.GUARD, { lastBlockAt: null }),
});
