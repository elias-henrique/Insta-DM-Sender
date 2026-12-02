import { campaignStats, CampaignStatus } from "../shared/campaign.js";
import { StorageKey } from "../shared/constants.js";
import { MessageType } from "../shared/messages.js";

const MAX_SLEEP_MS = 25_000;
const BADGE_COLOR = Object.freeze({ running: "#e1306c", paused: "#d9a21b" });

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message?.type) {
    case MessageType.SLEEP:
      setTimeout(() => sendResponse(true), clamp(Number(message.ms) || 0, 0, MAX_SLEEP_MS));
      return true; // keeps the channel open for the async response

    case MessageType.GET_TAB_ID:
      sendResponse(sender.tab?.id ?? null);
      return false;

    case MessageType.IS_TAB_ALIVE:
      chrome.tabs.get(Number(message.tabId)).then(
        () => sendResponse(true),
        () => sendResponse(false),
      );
      return true;

    case MessageType.RELAY_COMMAND:
      chrome.tabs
        .sendMessage(Number(message.tabId), {
          type: MessageType.CAMPAIGN_COMMAND,
          command: message.command,
          payload: message.payload ?? null,
        })
        .then(
          (response) => sendResponse(response ?? null),
          () => sendResponse(null), // the tab is gone or has no content script
        );
      return true;

    default:
      return false;
  }
});

/** Toolbar badge: pending messages while a campaign runs, "II" while it is paused. */
async function updateBadge(campaign) {
  let text = "";
  let color = BADGE_COLOR.running;
  if (campaign?.status === CampaignStatus.RUNNING) {
    const { pending } = campaignStats(campaign);
    text = pending > 999 ? "999+" : String(pending);
  } else if (campaign?.status === CampaignStatus.PAUSED) {
    text = "II";
    color = BADGE_COLOR.paused;
  }
  try {
    await chrome.action.setBadgeBackgroundColor({ color });
    await chrome.action.setBadgeText({ text });
  } catch {
    // the action API is unavailable while the browser shuts down
  }
}

async function refreshBadge() {
  const stored = await chrome.storage.local.get(StorageKey.CAMPAIGN);
  await updateBadge(stored[StorageKey.CAMPAIGN] ?? null);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && StorageKey.CAMPAIGN in changes) updateBadge(changes[StorageKey.CAMPAIGN].newValue ?? null);
});

chrome.runtime.onStartup.addListener(refreshBadge);
chrome.runtime.onInstalled.addListener(refreshBadge);
