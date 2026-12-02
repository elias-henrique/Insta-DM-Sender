/** Values shared by the service worker, the popup and the content scripts. */

export const INSTAGRAM_ORIGIN = "https://www.instagram.com/";
export const INBOX_URL = `${INSTAGRAM_ORIGIN}direct/inbox/`;

/** chrome.storage.local keys (LOGS lives in the tab's sessionStorage). */
export const StorageKey = Object.freeze({
  TEMPLATES: "igdsTemplates",
  DRAFT: "igdsDraft",
  BLACKLIST: "igdsBlacklist",
  SETTINGS: "igdsSettings",
  INSTAGRAM_LISTS: "igdsInstagramLists",
  IMPORTED: "igdsImported",
  AUDIENCE: "igdsAudience",
  CAMPAIGN: "igdsCampaign",
  HISTORY: "igdsHistory",
  SEND_LOG: "igdsSendLog",
  GUARD: "igdsGuard",
  /** Set by the popup before it opens a new Instagram tab: the panel opens when the page loads. */
  OPEN_ON_LOAD: "igdsOpenOnLoad",
  LOGS: "igds-logs",
});
