import { CampaignStatus, Phase, RecipientStatus } from "../../shared/campaign.js";
import { formatCountdown, formatTime } from "../core/utils.js";
import { TEXT } from "./texts.js";

/** Badge variant per campaign status (see components.css). */
export const STATUS_VARIANT = Object.freeze({
  [CampaignStatus.RUNNING]: "running",
  [CampaignStatus.PAUSED]: "paused",
  [CampaignStatus.DONE]: "done",
  [CampaignStatus.CANCELLED]: "cancelled",
});

export const RECIPIENT_ICON = Object.freeze({
  [RecipientStatus.PENDING]: "•",
  [RecipientStatus.SENT]: "✓",
  [RecipientStatus.FAILED]: "✕",
  [RecipientStatus.SKIPPED]: "–",
  [RecipientStatus.REMOVED]: "–",
  [RecipientStatus.CANCELLED]: "–",
});

/** What the campaign is doing right now, with live countdowns. */
export function activityText(campaign, now = Date.now()) {
  if (!campaign) return "";
  if (campaign.status === CampaignStatus.PAUSED) return campaign.pausedReason ?? TEXT.paused;
  if (campaign.status !== CampaignStatus.RUNNING) return "";
  const clock = formatCountdown(campaign.nextAt ? (campaign.nextAt - now) / 1000 : 0);
  switch (campaign.phase) {
    case Phase.SENDING:
      return TEXT.phase.sending(campaign.current);
    case Phase.INTERVAL:
      return TEXT.phase.interval(clock);
    case Phase.HOURLY_LIMIT:
      return TEXT.phase.hourly(clock);
    case Phase.DAILY_LIMIT:
      return TEXT.phase.daily(clock);
    case Phase.HIDDEN_TAB:
      return TEXT.phase.hidden;
    case Phase.RELOADING:
      return TEXT.phase.reloading;
    default:
      return TEXT.phase.starting;
  }
}

/** Second line of a recipient row: when it was sent, or why it failed. */
export function recipientDetail(recipient, campaign = null) {
  if (campaign?.phase === Phase.SENDING && campaign.current === recipient.username && recipient.status === RecipientStatus.PENDING) {
    return TEXT.phase.sending(recipient.username);
  }
  if (recipient.status === RecipientStatus.SENT) {
    const sent = recipient.confirmed === false ? TEXT.unconfirmed : TEXT.sentAt(formatTime(recipient.sentAt));
    return recipient.error ? `${sent} · ${recipient.error}` : sent; // what did not go, e.g. the image
  }
  const status = TEXT.recipientStatus[recipient.status] ?? recipient.status;
  return recipient.error ? `${status} · ${recipient.error}` : status;
}
