/**
 * The campaign model: plain, serializable objects plus pure helpers.
 * Shared by the content script (which runs campaigns), the popup and the service worker.
 *
 * @typedef {Object} Recipient
 * @property {string} username
 * @property {string} fullName
 * @property {string} status      one of RecipientStatus
 * @property {number} tries       failed attempts so far
 * @property {string|null} error why it failed; for a sent one, what did not go (the image)
 * @property {number|null} sentAt
 * @property {boolean} [confirmed] the sent message was seen in the conversation
 *
 * @typedef {Object} Campaign
 * @property {string} id
 * @property {string} name
 * @property {string} message     template text, with {nome}-style variables (may be empty when there is an image)
 * @property {Object|null} image  { id, name, type, size, width, height } of the image sent with the text, or null
 * @property {Object} settings    sending pace used when it started
 * @property {Recipient[]} recipients
 * @property {string} status      one of CampaignStatus
 * @property {number|null} tabId  tab that runs (or last ran) the campaign
 * @property {string|null} phase  what the running campaign is doing (Phase)
 * @property {string|null} current username being messaged
 * @property {number|null} nextAt when the current wait ends
 * @property {string|null} pausedReason
 * @property {number} rev         incremented on every save; stale storage echoes are ignored
 */

export const CampaignStatus = Object.freeze({
  RUNNING: "running",
  PAUSED: "paused",
  DONE: "done",
  CANCELLED: "cancelled",
});

export const RecipientStatus = Object.freeze({
  PENDING: "pending",
  SENT: "sent",
  FAILED: "failed",
  /** In the blacklist when its turn came. */
  SKIPPED: "skipped",
  /** Taken out of the campaign by the user. */
  REMOVED: "removed",
  /** Still pending when the campaign was cancelled. */
  CANCELLED: "cancelled",
});

export const Phase = Object.freeze({
  STARTING: "starting",
  SENDING: "sending",
  INTERVAL: "interval",
  HOURLY_LIMIT: "hourly",
  DAILY_LIMIT: "daily",
  HIDDEN_TAB: "hidden",
  RELOADING: "reloading",
});

export const isCampaignActive = (campaign) =>
  campaign?.status === CampaignStatus.RUNNING || campaign?.status === CampaignStatus.PAUSED;

/** Counts per status, plus overall progress. */
export function campaignStats(campaign) {
  const stats = { total: 0, sent: 0, failed: 0, pending: 0, skipped: 0 };
  for (const recipient of campaign?.recipients ?? []) {
    stats.total++;
    if (recipient.status === RecipientStatus.SENT) stats.sent++;
    else if (recipient.status === RecipientStatus.FAILED) stats.failed++;
    else if (recipient.status === RecipientStatus.PENDING) stats.pending++;
    else stats.skipped++;
  }
  stats.processed = stats.total - stats.pending;
  stats.percent = stats.total ? Math.round((stats.processed / stats.total) * 100) : 0;
  return stats;
}

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** @returns {Campaign} */
export function createCampaign({ name, message, image = null, recipients, settings, tabId = null, now = Date.now() }) {
  return {
    id: newId(),
    name,
    message,
    image: image ? { ...image } : null,
    settings: { ...settings },
    recipients: recipients.map(({ username, fullName }) => ({
      username,
      fullName: fullName ?? "",
      status: RecipientStatus.PENDING,
      tries: 0,
      error: null,
      sentAt: null,
    })),
    status: CampaignStatus.RUNNING,
    tabId,
    phase: Phase.STARTING,
    current: null,
    nextAt: null,
    pausedReason: null,
    blockedAt: null,
    badReloads: 0,
    sentAtLastReload: null,
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    updatedAt: now,
    rev: 0,
  };
}

/** Marks a new revision; every save goes through here. */
export function stamp(campaign) {
  campaign.rev = (campaign.rev ?? 0) + 1;
  campaign.updatedAt = Date.now();
  return campaign;
}

function clearActivity(campaign) {
  campaign.phase = null;
  campaign.current = null;
  campaign.nextAt = null;
}

export function pauseCampaign(campaign, reason) {
  campaign.status = CampaignStatus.PAUSED;
  campaign.pausedReason = reason ?? null;
  clearActivity(campaign);
  return campaign;
}

export function cancelCampaign(campaign) {
  for (const recipient of campaign.recipients) {
    if (recipient.status === RecipientStatus.PENDING) recipient.status = RecipientStatus.CANCELLED;
  }
  campaign.status = CampaignStatus.CANCELLED;
  campaign.finishedAt = Date.now();
  clearActivity(campaign);
  return campaign;
}

export function completeCampaign(campaign) {
  campaign.status = CampaignStatus.DONE;
  campaign.finishedAt = Date.now();
  clearActivity(campaign);
  return campaign;
}

/** Takes a pending recipient out of the campaign. Returns false if it cannot be removed now. */
export function removeRecipient(campaign, username) {
  const recipient = campaign.recipients.find((entry) => entry.username === username);
  if (recipient?.status !== RecipientStatus.PENDING) return false;
  if (campaign.phase === Phase.SENDING && campaign.current === username) return false;
  recipient.status = RecipientStatus.REMOVED;
  return true;
}

/** Snapshot of a finished (or cancelled) campaign for the history. */
export function toHistoryEntry(campaign) {
  return {
    id: campaign.id,
    name: campaign.name,
    message: campaign.message,
    image: campaign.image ?? null,
    status: campaign.status,
    settings: campaign.settings,
    createdAt: campaign.createdAt,
    startedAt: campaign.startedAt,
    finishedAt: campaign.finishedAt ?? Date.now(),
    blockedAt: campaign.blockedAt ?? null,
    stats: campaignStats(campaign),
    recipients: campaign.recipients.map(({ username, fullName, status, error, sentAt }) => ({
      username,
      fullName,
      status,
      error,
      sentAt,
    })),
  };
}

/** Puts the entry first (replacing an older copy of the same campaign) and caps the list. */
export function upsertHistory(history, entry, maxEntries) {
  return [entry, ...history.filter((item) => item.id !== entry.id)].slice(0, maxEntries);
}
