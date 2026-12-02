import { campaignStats, CampaignStatus, isCampaignActive, Phase, RecipientStatus } from "../../../shared/campaign.js";
import { Part } from "../../app/state.js";
import { estimateDuration } from "../../campaign/rate-limiter.js";
import { SendingRules } from "../../core/config.js";
import { formatDuration, formatNumber } from "../../core/utils.js";
import { activityText, RECIPIENT_ICON, recipientDetail, STATUS_VARIANT } from "../campaign-format.js";
import { avatar, BatchedList, h, isFocused } from "../render.js";
import { TEXT } from "../texts.js";

const SETTING_BOUNDS = Object.freeze({
  minDelayS: [SendingRules.MIN_DELAY_S, SendingRules.MAX_DELAY_S],
  maxDelayS: [SendingRules.MIN_DELAY_S, SendingRules.MAX_DELAY_S],
  hourlyLimit: [SendingRules.MIN_HOURLY_LIMIT, SendingRules.MAX_HOURLY_LIMIT],
  dailyLimit: [SendingRules.MIN_DAILY_LIMIT, SendingRules.MAX_DAILY_LIMIT],
});

const MONITOR_FILTERS = Object.freeze({
  all: () => true,
  sent: (recipient) => recipient.status === RecipientStatus.SENT,
  pending: (recipient) => recipient.status === RecipientStatus.PENDING,
  failed: (recipient) => recipient.status === RecipientStatus.FAILED,
});

/** Envio: review and start a campaign, then follow it live. */
export class CampaignView {
  parts = new Set([
    Part.CAMPAIGN,
    Part.DRAFT,
    Part.AUDIENCE,
    Part.LISTS,
    Part.IMPORTED,
    Part.BLACKLIST,
    Part.SETTINGS,
    Part.SEND_LOG,
    Part.HISTORY,
  ]);
  #state;
  #sender;
  #el;
  #reviewList;
  #monitorList;
  #filter = "all";

  /** @param {HTMLElement} section */
  constructor(section, { state, sender }) {
    this.#state = state;
    this.#sender = sender;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      review: $("[data-campaign-review]"),
      monitor: $("[data-campaign-monitor]"),
      message: $("[data-review-message]"),
      count: $("[data-review-count]"),
      estimate: $("[data-review-estimate]"),
      settings: [...section.querySelectorAll("[data-setting]")],
      settingsHint: $("[data-settings-hint]"),
      reviewCount: $("[data-review-list-count]"),
      name: $('[data-field="campaign-name"]'),
      start: $('[data-action="start-campaign"]'),
      monitorName: $("[data-monitor-name]"),
      monitorStatus: $("[data-monitor-status]"),
      progress: $("[data-monitor-progress]"),
      counts: (name) => $(`[data-count="${name}"]`),
      activity: $("[data-monitor-activity]"),
      button: (action) => $(`[data-action="${action}"]`),
      filters: [...section.querySelectorAll("[data-filter]")],
    };
    this.#reviewList = new BatchedList($("[data-review-list]"), $('[data-action="more-review"]'), (entry) =>
      this.#reviewRow(entry),
    );
    this.#monitorList = new BatchedList($("[data-monitor-list]"), $('[data-action="more-monitor"]'), (recipient) =>
      this.#monitorRow(recipient),
    );

    for (const input of this.#el.settings) {
      const key = input.dataset.setting;
      if (SETTING_BOUNDS[key]) [input.min, input.max] = SETTING_BOUNDS[key].map(String);
      input.addEventListener("change", () =>
        this.#state.updateSettings({ [key]: input.type === "checkbox" ? input.checked : input.value }),
      );
    }
    this.#el.settingsHint.textContent = TEXT.settingsHint(SendingRules);

    section.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-remove]");
      if (remove) {
        this.#sender.removeRecipient(remove.dataset.remove);
        return;
      }
      const uncheck = event.target.closest("[data-uncheck]");
      if (uncheck) {
        this.#state.setChecked([uncheck.dataset.uncheck], false);
        return;
      }
      const filter = event.target.closest("[data-filter]");
      if (filter) {
        this.#filter = filter.dataset.filter;
        this.#monitorList.reset();
        this.#renderMonitor();
        return;
      }
      switch (event.target.closest("[data-action]")?.dataset.action) {
        case "start-campaign":
          this.#start();
          break;
        case "pause-campaign":
          this.#sender.pause();
          break;
        case "resume-campaign":
          this.#sender.resume();
          break;
        case "cancel-campaign":
          this.#sender.cancel();
          break;
        case "retry-failed":
          this.#sender.retryFailed();
          break;
        case "new-campaign":
          this.#sender.dismiss();
          break;
        default:
          break;
      }
    });
  }

  render() {
    const monitoring = Boolean(this.#state.campaign);
    this.#el.review.hidden = monitoring;
    this.#el.monitor.hidden = !monitoring;
    if (monitoring) this.#renderMonitor();
    else this.#renderReview();
  }

  tick() {
    const campaign = this.#state.campaign;
    if (campaign?.status === CampaignStatus.RUNNING) this.#el.activity.textContent = this.#activity(campaign);
  }

  async #start() {
    if (await this.#sender.start({ name: this.#el.name.value })) this.#el.name.value = "";
  }

  // ───────────── review ─────────────

  #renderReview() {
    const state = this.#state;
    const body = state.draft.body.trim();
    const image = state.draft.image;
    const summary = [image && TEXT.imageLabel(image.name), body.split("\n")[0]].filter(Boolean).join(" · ");
    this.#el.message.textContent = summary || TEXT.messageEmpty;
    this.#el.message.classList.toggle("summary__link--empty", !summary);

    const audience = state.audience();
    const recipients = state.campaignRecipients();
    const blocked = audience.filter((entry) => entry.blocked).length;
    const contacted = state.settings.skipContacted ? audience.filter((entry) => entry.checked && entry.contacted).length : 0;
    this.#el.count.textContent =
      TEXT.reviewRecipients(recipients.length) + (blocked || contacted ? ` · ${TEXT.reviewSkipped(blocked, contacted)}` : "");
    this.#el.count.classList.toggle("summary__link--empty", !recipients.length);

    this.#el.estimate.textContent = recipients.length
      ? `${TEXT.estimate(formatDuration(estimateDuration(recipients.length, state.settings, state.sendLog)))} (${TEXT.estimateLimits})`
      : "—";

    for (const input of this.#el.settings) {
      const value = state.settings[input.dataset.setting];
      if (input.type === "checkbox") input.checked = Boolean(value);
      else if (!isFocused(input)) input.value = String(value);
    }

    this.#el.reviewCount.textContent = formatNumber(recipients.length);
    this.#reviewList.render(recipients, TEXT.noRecipients);
    this.#el.start.disabled = !state.hasDraftMessage() || !recipients.length;
  }

  #reviewRow(entry) {
    return h(
      "li",
      { className: "person" },
      avatar(entry.username, entry.fullName),
      h(
        "span",
        { className: "person__body" },
        h("span", { className: "person__name", text: entry.fullName || `@${entry.username}` }),
        h("span", { className: "person__meta", text: `@${entry.username}` }),
      ),
      h("button", {
        className: "icon-button",
        text: "✕",
        title: TEXT.removeFromCampaign,
        attrs: { type: "button", "aria-label": `${TEXT.removeFromCampaign}: @${entry.username}` },
        dataset: { uncheck: entry.username },
      }),
    );
  }

  // ───────────── monitor ─────────────

  #activity(campaign) {
    const text = activityText(campaign);
    const elsewhere = campaign.status === CampaignStatus.RUNNING && campaign.tabId !== this.#sender.tabId;
    return elsewhere ? `${text} ${TEXT.runningElsewhere}` : text;
  }

  #renderMonitor() {
    const campaign = this.#state.campaign;
    const stats = campaignStats(campaign);
    const active = isCampaignActive(campaign);
    const running = campaign.status === CampaignStatus.RUNNING;
    const paused = campaign.status === CampaignStatus.PAUSED;

    this.#el.monitorName.textContent = campaign.name;
    this.#el.monitorStatus.textContent = TEXT.status[campaign.status];
    this.#el.monitorStatus.className = `badge badge--${STATUS_VARIANT[campaign.status]}`;
    this.#el.progress.style.width = `${stats.percent}%`;
    for (const name of ["sent", "pending", "failed", "skipped"]) this.#el.counts(name).textContent = formatNumber(stats[name]);
    this.#el.activity.textContent = this.#activity(campaign);
    this.#el.activity.classList.toggle("activity--warning", paused);

    this.#el.button("pause-campaign").hidden = !running;
    this.#el.button("resume-campaign").hidden = !paused;
    this.#el.button("cancel-campaign").hidden = !active;
    this.#el.button("retry-failed").hidden = active || !stats.failed;
    this.#el.button("new-campaign").hidden = active;

    for (const button of this.#el.filters) button.setAttribute("aria-pressed", String(button.dataset.filter === this.#filter));
    const filter = MONITOR_FILTERS[this.#filter] ?? MONITOR_FILTERS.all;
    this.#monitorList.render(campaign.recipients.filter(filter), TEXT.emptyFilter);
  }

  #monitorRow(recipient) {
    const campaign = this.#state.campaign;
    const current = campaign.phase === Phase.SENDING && campaign.current === recipient.username;
    const removable = isCampaignActive(campaign) && recipient.status === RecipientStatus.PENDING && !current;
    const muted = ![RecipientStatus.PENDING, RecipientStatus.SENT, RecipientStatus.FAILED].includes(recipient.status);
    let className = "person";
    if (recipient.status === RecipientStatus.FAILED) className += " person--failed";
    if (muted) className += " person--muted";

    return h(
      "li",
      { className, title: recipient.error ?? "" },
      h("span", { className: "person__state", text: current ? "➤" : RECIPIENT_ICON[recipient.status], attrs: { "aria-hidden": "true" } }),
      avatar(recipient.username, recipient.fullName),
      h(
        "span",
        { className: "person__body" },
        h("span", { className: "person__name", text: recipient.fullName || `@${recipient.username}` }),
        h("span", { className: "person__meta", text: `@${recipient.username} · ${recipientDetail(recipient, campaign)}` }),
      ),
      removable &&
        h("button", {
          className: "icon-button",
          text: "✕",
          title: TEXT.removeFromCampaign,
          attrs: { type: "button", "aria-label": `${TEXT.removeFromCampaign}: @${recipient.username}` },
          dataset: { remove: recipient.username },
        }),
    );
  }
}
