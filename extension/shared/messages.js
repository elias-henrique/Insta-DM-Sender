/** Message types exchanged between the content script, the popup and the service worker. */
export const MessageType = Object.freeze({
  /** Content → worker: resolve after `ms` (worker timers are not throttled in background tabs). */
  SLEEP: "IGDS_SLEEP",
  /** Content → worker: which tab am I? A campaign runs (and resumes) only in its own tab. */
  GET_TAB_ID: "IGDS_TABID",
  /** Content → worker: is the tab with this id still open? */
  IS_TAB_ALIVE: "IGDS_TAB_ALIVE",
  /** Content → worker → other tab: forwards a campaign command to the tab that runs the campaign. */
  RELAY_COMMAND: "IGDS_RELAY",
  /** Popup/worker → content: pause, resume, cancel or edit the campaign. */
  CAMPAIGN_COMMAND: "IGDS_COMMAND",
  /** Popup → content: open the panel. */
  OPEN_PANEL: "IGDS_OPEN",
  /** Popup → content: show or hide the panel. */
  TOGGLE_PANEL: "IGDS_TOGGLE",
});

/** Commands accepted by CAMPAIGN_COMMAND. */
export const CampaignCommand = Object.freeze({
  PAUSE: "pause",
  RESUME: "resume",
  CANCEL: "cancel",
  /** payload: { username } — takes a pending recipient out of the campaign. */
  REMOVE_RECIPIENT: "remove-recipient",
});
