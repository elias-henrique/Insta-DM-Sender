import { MessageType } from "../shared/messages.js";
import { AppState } from "./app/state.js";
import { AudienceLoader } from "./campaign/audience-loader.js";
import { Sender } from "./campaign/sender.js";
import { StorageKey } from "./core/config.js";
import { getLogReport, log } from "./core/logger.js";
import { Panel } from "./ui/panel.js";
import { TEXT } from "./ui/texts.js";
import { BlacklistView } from "./ui/views/blacklist.js";
import { CampaignView } from "./ui/views/campaign.js";
import { DashboardView } from "./ui/views/dashboard.js";
import { HistoryView } from "./ui/views/history.js";
import { MessageView } from "./ui/views/message.js";
import { RecipientsView } from "./ui/views/recipients.js";

/** The popup asks for the panel when it opens a new Instagram tab; the request expires after this. */
const OPEN_ON_LOAD_MAX_AGE_MS = 60_000;

const VIEWS = Object.freeze({
  dashboard: DashboardView,
  message: MessageView,
  recipients: RecipientsView,
  blacklist: BlacklistView,
  campaign: CampaignView,
  history: HistoryView,
});

/** Builds the app, wires the panel and resumes a campaign interrupted by a page reload. */
export async function start() {
  const state = await AppState.load();
  const panel = await Panel.mount();
  const sender = new Sender(state, panel);
  const loader = new AudienceLoader(state);
  const context = { state, sender, loader, panel };

  for (const [name, View] of Object.entries(VIEWS)) panel.registerView(name, new View(panel.section(name), context));
  panel.on({ "copy-log": () => copyLog(panel) });

  const updateIndicators = () =>
    panel.setIndicators({
      recipients: state.campaignRecipients().length,
      campaignStatus: state.campaign?.status ?? null,
    });
  state.on("change", (parts) => {
    panel.render(parts);
    updateIndicators();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    switch (message?.type) {
      case MessageType.TOGGLE_PANEL:
        panel.toggle();
        sendResponse({ handled: true });
        return false;
      case MessageType.OPEN_PANEL:
        panel.open();
        sendResponse({ handled: true });
        return false;
      case MessageType.CAMPAIGN_COMMAND:
        sender.handleCommand(message.command, message.payload).then(
          () => sendResponse({ handled: true }),
          (error) => {
            log("comando falhou:", message.command, error.message);
            sendResponse({ handled: false });
          },
        );
        return true; // async response
      default:
        return false;
    }
  });

  panel.showView("dashboard");
  updateIndicators();
  if (globalThis.__igdsOpenOnLoad || (await consumeOpenOnLoad())) panel.open();
  log("carregado em", location.href);
  await sender.init();
}

/** True (once) when the popup asked for the panel right before opening this tab. */
async function consumeOpenOnLoad() {
  try {
    const requestedAt = (await chrome.storage.local.get(StorageKey.OPEN_ON_LOAD))[StorageKey.OPEN_ON_LOAD];
    if (!requestedAt) return false;
    await chrome.storage.local.remove(StorageKey.OPEN_ON_LOAD);
    return Date.now() - requestedAt < OPEN_ON_LOAD_MAX_AGE_MS;
  } catch {
    return false;
  }
}

async function copyLog(panel) {
  try {
    await navigator.clipboard.writeText(getLogReport());
    panel.setStatus(TEXT.logCopied);
  } catch {
    panel.setStatus(TEXT.logCopyFailed);
  }
}
