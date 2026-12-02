import { stores } from "../content/app/stores.js";
import { recentSends } from "../content/campaign/rate-limiter.js";
import { normalizeSettings } from "../content/campaign/settings.js";
import { Limits } from "../content/core/config.js";
import { formatNumber } from "../content/core/utils.js";
import { activityText, STATUS_VARIANT } from "../content/ui/campaign-format.js";
import { TEXT } from "../content/ui/texts.js";
import {
  campaignStats,
  CampaignStatus,
  cancelCampaign,
  isCampaignActive,
  pauseCampaign,
  stamp,
  toHistoryEntry,
  upsertHistory,
} from "../shared/campaign.js";
import { INBOX_URL, INSTAGRAM_ORIGIN, StorageKey } from "../shared/constants.js";
import { CampaignCommand, MessageType } from "../shared/messages.js";

/** "Cancelar" needs a second click within this time. */
const CONFIRM_WINDOW_MS = 4000;
const INSTAGRAM_TABS = `${INSTAGRAM_ORIGIN}*`;

const $ = (selector) => document.querySelector(selector);

let campaign = null;
let settings = normalizeSettings();
let sendLog = [];
let cancelArmedUntil = 0;

// ───────────────────────────── rendering ─────────────────────────────

function render() {
  const stats = campaignStats(campaign);
  const active = isCampaignActive(campaign);
  const running = campaign?.status === CampaignStatus.RUNNING;
  const paused = campaign?.status === CampaignStatus.PAUSED;

  $("[data-name]").textContent = campaign ? campaign.name : TEXT.noCampaign;
  const status = $("[data-status]");
  status.hidden = !campaign;
  if (campaign) {
    status.textContent = TEXT.status[campaign.status];
    status.className = `badge badge--${STATUS_VARIANT[campaign.status]}`;
  }

  $("[data-progress]").hidden = !campaign;
  $("[data-progress-bar]").style.width = `${stats.percent}%`;
  $("[data-counts]").hidden = !campaign;
  for (const name of ["sent", "pending", "failed"]) $(`[data-count="${name}"]`).textContent = formatNumber(stats[name]);

  const activity = $("[data-activity]");
  activity.textContent = campaign ? activityText(campaign) : TEXT.noCampaignHint;
  activity.classList.toggle("activity--warning", paused);

  $('[data-action="pause"]').hidden = !running;
  $('[data-action="resume"]').hidden = !paused;
  const cancel = $('[data-action="cancel"]');
  cancel.hidden = !active;
  cancel.textContent = Date.now() < cancelArmedUntil ? "Confirmar cancelamento" : "■ Cancelar";

  $("[data-quota]").textContent =
    `${formatNumber(recentSends(sendLog).length)} de ${settings.dailyLimit} mensagens nas últimas 24 h`;
}

async function load() {
  const [storedCampaign, storedSettings, storedLog] = await Promise.all([
    stores.campaign.load(),
    stores.settings.load(),
    stores.sendLog.load(),
  ]);
  campaign = storedCampaign;
  settings = normalizeSettings(storedSettings);
  sendLog = storedLog;
  render();
}

// ───────────────────────────── tabs ─────────────────────────────

/** An Instagram tab, preferring the active one in this window. */
async function findInstagramTab() {
  const tabs = await chrome.tabs.query({ url: INSTAGRAM_TABS });
  return tabs.find((tab) => tab.active && tab.highlighted) ?? tabs[0] ?? null;
}

async function message(tabId, payload) {
  try {
    return (await chrome.tabs.sendMessage(tabId, payload)) ?? null;
  } catch {
    return null; // tab closed, or no content script in it
  }
}

/** Loads the content script into a tab that does not have it yet (e.g. Brave with site access "on click"). */
async function injectPanel(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        globalThis.__igdsOpenOnLoad = true;
      },
    });
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content/loader.js"] });
  } catch (error) {
    console.error("[IGDS] Could not inject the content script:", error);
  }
}

async function focusTab(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

async function openPanel() {
  const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = current?.url?.startsWith(INSTAGRAM_ORIGIN) ? current : await findInstagramTab();
  if (!tab) {
    await chrome.storage.local.set({ [StorageKey.OPEN_ON_LOAD]: Date.now() });
    await chrome.tabs.create({ url: INBOX_URL });
  } else {
    await focusTab(tab);
    if (!(await message(tab.id, { type: MessageType.OPEN_PANEL }))?.handled) await injectPanel(tab.id);
  }
  window.close();
}

// ───────────────────────────── campaign commands ─────────────────────────────

/** Sends the command to the tab that runs (or last ran) the campaign. */
async function commandCampaignTab(command) {
  const current = await stores.campaign.load();
  if (!isCampaignActive(current) || current.tabId === null || current.tabId === undefined) return false;
  return (await message(current.tabId, { type: MessageType.CAMPAIGN_COMMAND, command }))?.handled === true;
}

async function pause() {
  if (await commandCampaignTab(CampaignCommand.PAUSE)) return;
  // No tab answered: the campaign's tab is gone, so pause the stored campaign directly.
  const current = await stores.campaign.load();
  if (current?.status === CampaignStatus.RUNNING) await stores.campaign.save(stamp(pauseCampaign(current, TEXT.pausedByUser)));
}

async function cancel() {
  if (Date.now() >= cancelArmedUntil) {
    cancelArmedUntil = Date.now() + CONFIRM_WINDOW_MS;
    render();
    setTimeout(render, CONFIRM_WINDOW_MS + 50);
    return;
  }
  cancelArmedUntil = 0;
  if (await commandCampaignTab(CampaignCommand.CANCEL)) return;
  const current = await stores.campaign.load();
  if (!isCampaignActive(current)) return;
  const cancelled = stamp(cancelCampaign(current));
  const history = await stores.history.load();
  await stores.campaign.save(cancelled);
  await stores.history.save(upsertHistory(history, toHistoryEntry(cancelled), Limits.HISTORY_ENTRIES));
}

/** Continues in the campaign's tab, or in an Instagram tab (the campaign resumes when that page loads). */
async function resume() {
  const current = await stores.campaign.load();
  if (!isCampaignActive(current)) return;
  const tabs = [current.tabId, (await findInstagramTab())?.id].filter((id) => id !== null && id !== undefined);
  for (const tabId of new Set(tabs)) {
    const response = await message(tabId, { type: MessageType.CAMPAIGN_COMMAND, command: CampaignCommand.RESUME });
    if (response?.handled) {
      await focusTab(await chrome.tabs.get(tabId));
      window.close();
      return;
    }
  }

  const existing = await findInstagramTab();
  const tab = existing ?? (await chrome.tabs.create({ url: "about:blank", active: true }));
  Object.assign(current, { status: CampaignStatus.RUNNING, tabId: tab.id, pausedReason: null });
  await stores.campaign.save(stamp(current));
  if (existing) await chrome.tabs.reload(tab.id);
  else await chrome.tabs.update(tab.id, { url: INBOX_URL });
  await focusTab(tab);
  window.close();
}

// ───────────────────────────── wiring ─────────────────────────────

const ACTIONS = { "open-panel": openPanel, pause, resume, cancel };

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (button && !button.disabled) ACTIONS[button.dataset.action]?.();
});

stores.campaign.subscribe((value) => {
  campaign = value;
  render();
});
stores.settings.subscribe((value) => {
  settings = normalizeSettings(value);
  render();
});
stores.sendLog.subscribe((value) => {
  sendLog = value;
  render();
});

setInterval(render, 1000); // countdowns
load();
