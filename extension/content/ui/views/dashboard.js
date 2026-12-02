import { campaignStats, CampaignStatus, isCampaignActive } from "../../../shared/campaign.js";
import { Part } from "../../app/state.js";
import { formatNumber, formatRelative } from "../../core/utils.js";
import { activityText, STATUS_VARIANT } from "../campaign-format.js";
import { badge, emptyItem, h } from "../render.js";
import { TEXT } from "../texts.js";

const RECENT_CAMPAIGNS = 3;

/** Início: current campaign, numbers, the three steps and the latest campaigns. */
export class DashboardView {
  parts = new Set(Object.values(Part));
  #state;
  #sender;
  #el;

  /** @param {HTMLElement} section */
  constructor(section, { state, sender }) {
    this.#state = state;
    this.#sender = sender;
    this.#el = {
      campaign: section.querySelector("[data-dash-campaign]"),
      history: section.querySelector("[data-dash-history]"),
      stat: (name) => section.querySelector(`[data-stat="${name}"]`),
      step: (name) => section.querySelector(`[data-step="${name}"]`),
      detail: (name) => section.querySelector(`[data-step-detail="${name}"]`),
    };

    section.addEventListener("click", (event) => {
      const action = event.target.closest("[data-action]")?.dataset.action;
      if (action === "dash-pause") this.#sender.pause();
      else if (action === "dash-resume") this.#sender.resume();
      else if (action === "dash-new") this.#sender.dismiss();
    });
  }

  render() {
    this.#renderCampaign();
    this.#renderStats();
    this.#renderSteps();
    this.#renderHistory();
  }

  tick() {
    const activity = this.#el.campaign.querySelector("[data-activity]");
    if (activity && this.#state.campaign) activity.textContent = activityText(this.#state.campaign);
  }

  #renderCampaign() {
    const campaign = this.#state.campaign;
    if (!campaign) {
      this.#el.campaign.replaceChildren(
        h(
          "div",
          { className: "dash-campaign__empty" },
          h("h3", { className: "card__title", text: TEXT.noCampaign }),
          h("p", { text: TEXT.noCampaignHint }),
          h("div", { className: "actions" }, h("button", { className: "btn btn--primary btn--sm", text: "Nova campanha", attrs: { type: "button" }, dataset: { go: "campaign" } })),
        ),
      );
      return;
    }

    const stats = campaignStats(campaign);
    const active = isCampaignActive(campaign);
    const bar = h("div", { className: "progress__bar" });
    bar.style.width = `${stats.percent}%`;
    const button = (text, className, dataset) => h("button", { className: `btn btn--sm ${className}`, text, attrs: { type: "button" }, dataset });

    this.#el.campaign.replaceChildren(
      h("div", { className: "card__head" }, h("h3", { className: "card__title", text: campaign.name }), badge(TEXT.status[campaign.status], STATUS_VARIANT[campaign.status])),
      h("div", { className: "progress" }, bar),
      h(
        "div",
        { className: "counts counts--three" },
        h("div", { className: "count count--sent" }, h("strong", { text: formatNumber(stats.sent) }), h("span", { text: "Enviadas" })),
        h("div", { className: "count count--pending" }, h("strong", { text: formatNumber(stats.pending) }), h("span", { text: "Pendentes" })),
        h("div", { className: "count count--failed" }, h("strong", { text: formatNumber(stats.failed) }), h("span", { text: "Falhas" })),
      ),
      h("p", {
        className: campaign.status === CampaignStatus.PAUSED ? "activity activity--warning" : "activity",
        text: activityText(campaign),
        dataset: { activity: "" },
      }),
      h(
        "div",
        { className: "actions" },
        campaign.status === CampaignStatus.RUNNING && button("❚❚ Pausar", "btn--ghost", { action: "dash-pause" }),
        campaign.status === CampaignStatus.PAUSED && button("▶ Continuar", "btn--success", { action: "dash-resume" }),
        button("Ver envio", "btn--ghost", { go: "campaign" }),
        !active && button("+ Nova campanha", "btn--primary", { action: "dash-new", go: "campaign" }),
      ),
    );
  }

  #renderStats() {
    const state = this.#state;
    this.#el.stat("sent-24h").textContent = formatNumber(state.sentLast24h());
    this.#el.stat("daily-limit").textContent = TEXT.sentLast24h(state.sentLast24h(), state.settings.dailyLimit);
    this.#el.stat("selected").textContent = formatNumber(state.campaignRecipients().length);
    this.#el.stat("templates").textContent = formatNumber(state.templates.length);
    this.#el.stat("blacklist").textContent = formatNumber(state.blacklist.size);
  }

  #renderSteps() {
    const state = this.#state;
    const body = state.draft.body.trim();
    const image = state.draft.image;
    const selected = state.campaignRecipients().length;
    const active = isCampaignActive(state.campaign);
    const messageDetail = body
      ? TEXT.stepMessageDone(body.length) + (image ? ` · ${TEXT.stepMessageImage}` : "")
      : image
        ? TEXT.stepMessageImageOnly
        : TEXT.stepMessageTodo;
    const steps = {
      message: [state.hasDraftMessage(), messageDetail],
      recipients: [selected > 0, selected ? TEXT.stepRecipientsDone(selected) : TEXT.stepRecipientsTodo],
      campaign: [active, active ? TEXT.stepCampaignActive : TEXT.stepCampaignTodo],
    };
    for (const [name, [done, detail]] of Object.entries(steps)) {
      this.#el.step(name).classList.toggle("step--done", done);
      this.#el.detail(name).textContent = detail;
    }
  }

  #renderHistory() {
    const recent = this.#state.history.slice(0, RECENT_CAMPAIGNS);
    this.#el.history.replaceChildren(
      ...(recent.length
        ? recent.map((entry) =>
            h(
              "li",
              { className: "mini-list__item" },
              h("span", { className: "mini-list__name", text: entry.name }),
              h("span", { className: "mini-list__meta", text: `${TEXT.historyStats(entry.stats)} · ${formatRelative(entry.finishedAt)}` }),
            ),
          )
        : [emptyItem(TEXT.noHistory)]),
    );
  }
}
