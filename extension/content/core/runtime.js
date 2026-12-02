import { MessageType } from "../../shared/messages.js";

/** Sends a message to the service worker; resolves with its response (or null). */
export function sendMessage(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        void chrome.runtime.lastError; // "receiving end does not exist" is not an error here
        resolve(response ?? null);
      });
    } catch {
      resolve(null); // extension was reloaded while the page stayed open
    }
  });
}

export const getTabId = () => sendMessage({ type: MessageType.GET_TAB_ID });

export const isTabAlive = async (tabId) =>
  tabId !== null && tabId !== undefined && (await sendMessage({ type: MessageType.IS_TAB_ALIVE, tabId })) === true;

/** Forwards a campaign command to another tab. Resolves with `{ handled: true }` when that tab took it. */
export const relayCommand = (tabId, command, payload = null) =>
  sendMessage({ type: MessageType.RELAY_COMMAND, tabId, command, payload });

/**
 * Waits using a timer in the service worker.
 *
 * Browsers throttle timers of background tabs (down to once per minute), which would
 * freeze a long run; the worker's timers are not throttled. A local timer is the fallback.
 */
export function sleep(ms) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    try {
      chrome.runtime.sendMessage({ type: MessageType.SLEEP, ms }, (response) => {
        if (chrome.runtime.lastError || response !== true) return;
        done();
      });
    } catch {
      // extension context gone: the local timer below still resolves
    }
    setTimeout(done, ms + 50);
  });
}
