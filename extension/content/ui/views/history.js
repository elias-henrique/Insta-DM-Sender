import { Part } from "../../app/state.js";
import { formatDateTime } from "../../core/utils.js";
import { toCsv } from "../../import/csv.js";
import { RECIPIENT_ICON, recipientDetail, STATUS_VARIANT } from "../campaign-format.js";
import { badge, downloadFile, emptyItem, h } from "../render.js";
import { TEXT } from "../texts.js";

/** Recipients shown when a history entry is expanded (the CSV has all of them). */
const DETAIL_ROWS = 300;

const fileName = (entry) =>
  `${entry.name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\w-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "campanha"}.csv`;

/** Histórico: finished and cancelled campaigns, with per-recipient results. */
export class HistoryView {
  parts = new Set([Part.HISTORY]);
  #state;
  #panel;
  #el;
  #expanded = new Set();

  /** @param {HTMLElement} section */
  constructor(section, { state, panel }) {
    this.#state = state;
    this.#panel = panel;
    this.#el = {
      count: section.querySelector("[data-history-count]"),
      list: section.querySelector("[data-history-list]"),
      clear: section.querySelector('[data-action="history-clear"]'),
    };

    section.addEventListener("click", (event) => {
      const button = event.target.closest("[data-history]");
      if (button) {
        this.#act(button.dataset.history, button.dataset.id);
        return;
      }
      if (event.target.closest('[data-action="history-clear"]')) this.#clear();
    });
  }

  render() {
    const { history } = this.#state;
    this.#el.count.textContent = TEXT.historyCount(history.length);
    this.#el.clear.disabled = !history.length;
    this.#el.list.replaceChildren(...(history.length ? history.map((entry) => this.#item(entry)) : [emptyItem(TEXT.historyEmpty)]));
  }

  #item(entry) {
    const expanded = this.#expanded.has(entry.id);
    const action = (name, text, extra = "") =>
      h("button", { className: `btn btn--ghost btn--sm ${extra}`, text, attrs: { type: "button" }, dataset: { history: name, id: entry.id } });

    return h(
      "li",
      { className: "history__item" },
      h("div", { className: "card__head" }, h("h3", { className: "card__title", text: entry.name }), badge(TEXT.status[entry.status], STATUS_VARIANT[entry.status])),
      h("span", { className: "history__meta", text: `${formatDateTime(entry.finishedAt)} · ${TEXT.historyStats(entry.stats)}` }),
      entry.image && h("p", { className: "history__image", text: TEXT.imageLabel(entry.image.name) }),
      Boolean(entry.message) && h("p", { className: "history__message", text: entry.message }),
      h(
        "div",
        { className: "history__actions" },
        action("toggle", expanded ? "Ocultar" : "Detalhes"),
        action("export", "Exportar CSV"),
        action("reuse", "Reusar mensagem"),
        action("delete", "Excluir", "btn--danger-link"),
      ),
      expanded && this.#details(entry),
    );
  }

  #details(entry) {
    const rows = entry.recipients.slice(0, DETAIL_ROWS).map((recipient) =>
      h(
        "li",
        { className: recipient.status === "failed" ? "person person--failed" : "person" },
        h("span", { className: "person__state", text: RECIPIENT_ICON[recipient.status] ?? "•", attrs: { "aria-hidden": "true" } }),
        h(
          "span",
          { className: "person__body" },
          h("span", { className: "person__name", text: `@${recipient.username}` }),
          h("span", { className: "person__meta", text: recipientDetail(recipient) }),
        ),
      ),
    );
    const rest = entry.recipients.length - rows.length;
    if (rest > 0) rows.push(emptyItem(`… e mais ${rest}. Exporte o CSV para ver todos.`));
    return h("ul", { className: "people people--compact" }, rows);
  }

  async #act(name, id) {
    const entry = this.#state.history.find((item) => item.id === id);
    if (!entry) return;
    switch (name) {
      case "toggle":
        if (!this.#expanded.delete(id)) this.#expanded.add(id);
        this.render();
        break;
      case "export":
        this.#export(entry);
        break;
      case "reuse":
        await this.#reuse(entry);
        break;
      case "delete":
        if (await this.#panel.confirm(TEXT.confirmDeleteHistory(entry.name))) await this.#state.deleteHistoryEntry(id);
        break;
      default:
        break;
    }
  }

  #export(entry) {
    const rows = entry.recipients.map((recipient) => [
      recipient.username,
      recipient.fullName,
      TEXT.recipientStatus[recipient.status] ?? recipient.status,
      recipient.sentAt ? formatDateTime(recipient.sentAt) : "",
      recipient.error ?? "",
    ]);
    downloadFile(fileName(entry), toCsv([TEXT.csvHeader, ...rows]), "text/csv;charset=utf-8");
  }

  async #reuse(entry) {
    if (this.#state.isDraftDirty() && !(await this.#panel.confirm(TEXT.confirmDiscardDraft))) return;
    await this.#state.updateDraft({ templateId: null, name: "", body: entry.message, image: entry.image ?? null });
    this.#panel.showView("message");
    this.#panel.setStatus(TEXT.messageReused);
  }

  async #clear() {
    if (await this.#panel.confirm(TEXT.confirmClearHistory)) {
      this.#expanded.clear();
      await this.#state.clearHistory();
    }
  }
}
