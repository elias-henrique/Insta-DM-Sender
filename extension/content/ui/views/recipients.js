import { Part } from "../../app/state.js";
import { listsFor, Segment, Source } from "../../campaign/audience.js";
import { log } from "../../core/logger.js";
import { normalize } from "../../core/utils.js";
import { importFile, importText } from "../../import/importer.js";
import { avatar, badge, BatchedList, h } from "../render.js";
import { TEXT } from "../texts.js";

const Filter = Object.freeze({
  ALL: "all",
  CHECKED: "checked",
  UNCHECKED: "unchecked",
  CONTACTED: "contacted",
  BLOCKED: "blocked",
});

/** Destinatários: Instagram segment, spreadsheet import and the selectable list. */
export class RecipientsView {
  parts = new Set([
    Part.AUDIENCE,
    Part.LISTS,
    Part.IMPORTED,
    Part.BLACKLIST,
    Part.HISTORY,
    Part.CAMPAIGN,
    Part.LOADING,
    Part.SETTINGS,
  ]);
  #state;
  #loader;
  #panel;
  #el;
  #list;
  #importReport = "";

  /** @param {HTMLElement} section */
  constructor(section, { state, loader, panel }) {
    this.#state = state;
    this.#loader = loader;
    this.#panel = panel;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      segments: [...section.querySelectorAll('input[name="segment"]')],
      segmentHint: $("[data-segment-hint]"),
      listsInfo: $("[data-lists-info]"),
      listsStatus: $("[data-lists-status]"),
      load: $('[data-action="load-lists"]'),
      refresh: $('[data-action="refresh-lists"]'),
      stop: $('[data-action="stop-lists"]'),
      dropzone: $("[data-dropzone]"),
      file: $('[data-field="import-file"]'),
      paste: $('[data-field="paste"]'),
      report: $("[data-import-report]"),
      files: $("[data-import-files]"),
      clearImported: $('[data-action="clear-imported"]'),
      search: $('[data-field="recipient-search"]'),
      filter: $('[data-field="recipient-filter"]'),
      count: $("[data-recipient-count]"),
    };
    this.#list = new BatchedList($("[data-recipient-list]"), $('[data-action="more-recipients"]'), (entry) => this.#row(entry));

    for (const radio of this.#el.segments) {
      radio.addEventListener("change", () => radio.checked && this.#state.setSegment(radio.value));
    }
    this.#el.file.addEventListener("change", () => {
      const [file] = this.#el.file.files;
      if (file) this.#importFile(file);
      this.#el.file.value = "";
    });
    for (const type of ["dragenter", "dragover"]) {
      this.#el.dropzone.addEventListener(type, () => this.#el.dropzone.classList.add("dropzone--over"));
    }
    for (const type of ["dragleave", "drop"]) {
      this.#el.dropzone.addEventListener(type, () => this.#el.dropzone.classList.remove("dropzone--over"));
    }
    this.#el.search.addEventListener("input", () => this.#renderList(true));
    this.#el.filter.addEventListener("change", () => this.#renderList(true));

    section.addEventListener("change", (event) => {
      const { username } = event.target.dataset ?? {};
      if (username) this.#state.setChecked([username], event.target.checked);
    });
    section.addEventListener("click", (event) => {
      const block = event.target.closest("[data-block]");
      if (block) {
        this.#block(block.dataset.block);
        return;
      }
      switch (event.target.closest("[data-action]")?.dataset.action) {
        case "load-lists":
          this.#loader.load();
          break;
        case "refresh-lists":
          this.#loader.load({ refresh: true });
          break;
        case "stop-lists":
          this.#loader.stop();
          break;
        case "paste-import":
          this.#importPasted();
          break;
        case "clear-imported":
          this.#clearImported();
          break;
        case "check-all":
          this.#checkFiltered(true);
          break;
        case "uncheck-all":
          this.#checkFiltered(false);
          break;
        default:
          break;
      }
    });
  }

  render(parts) {
    if (!parts || parts.has(Part.AUDIENCE) || parts.has(Part.LISTS) || parts.has(Part.LOADING)) this.#renderSource();
    if (!parts || parts.has(Part.IMPORTED)) this.#renderImported();
    this.#renderList(false);
  }

  // ───────────── Instagram lists ─────────────

  #renderSource() {
    const { segment, lists, loading } = this.#state;
    for (const radio of this.#el.segments) radio.checked = radio.value === segment;
    this.#el.segmentHint.textContent = TEXT.segmentHints[segment] ?? "";

    const kinds = listsFor(segment);
    const loaded = kinds.filter((kind) => lists[kind]?.users?.length);
    const running = this.#loader.running;
    const pending = this.#loader.pendingKinds();

    this.#el.listsInfo.textContent = !kinds.length
      ? ""
      : loaded.length
        ? loaded.map((kind) => TEXT.listSummary(TEXT.listName[kind], lists[kind])).join(" · ")
        : TEXT.listsNotLoaded;
    this.#el.load.hidden = !kinds.length || running || !pending.length;
    this.#el.load.textContent = loaded.length ? TEXT.continueButton : TEXT.loadButton;
    this.#el.refresh.hidden = !kinds.length || running || !loaded.length;
    this.#el.stop.hidden = !running;

    const message = loading?.error ?? loading?.text ?? loading?.done ?? "";
    this.#el.listsStatus.textContent = kinds.length ? message : "";
    this.#el.listsStatus.classList.toggle("activity--warning", Boolean(loading?.error));
  }

  // ───────────── import ─────────────

  #renderImported() {
    const { files, users } = this.#state.imported;
    this.#el.files.replaceChildren(...files.map((file) => h("li", { className: "file-list__item", text: TEXT.importedFile(file) })));
    this.#el.clearImported.hidden = !users.length;
    this.#el.report.textContent = this.#importReport;
  }

  async #importFile(file) {
    try {
      const result = await importFile(file);
      await this.#applyImport(result, file.name);
    } catch (error) {
      log("falha ao importar", file.name, error.message);
      this.#report(TEXT.importFailed(file.name, error.message));
    }
  }

  async #importPasted() {
    const text = this.#el.paste.value;
    if (!text.trim()) return;
    if (await this.#applyImport(importText(text), TEXT.pastedSource)) this.#el.paste.value = "";
  }

  async #applyImport(result, source) {
    if (!result.columnFound || !result.users.length) {
      this.#report(TEXT.importNoColumn(source));
      return false;
    }
    const { added } = await this.#state.addImported(result, source);
    this.#report(TEXT.importResult(source, result, added));
    log("importado:", source, `${result.users.length} perfis, ${added} novos`);
    return true;
  }

  #report(text) {
    this.#importReport = text;
    this.#el.report.textContent = text;
    this.#panel.setStatus(text);
  }

  async #clearImported() {
    if (!(await this.#panel.confirm(TEXT.confirmClearImported))) return;
    this.#importReport = "";
    await this.#state.clearImported();
  }

  // ───────────── list ─────────────

  #filtered() {
    const query = normalize(this.#el.search.value).replace(/^@/, "");
    const filter = this.#el.filter.value;
    return this.#state.audience().filter((entry) => {
      if (filter === Filter.CHECKED && !entry.checked) return false;
      if (filter === Filter.UNCHECKED && (entry.checked || entry.blocked)) return false;
      if (filter === Filter.CONTACTED && !entry.contacted) return false;
      if (filter === Filter.BLOCKED && !entry.blocked) return false;
      return !query || entry.username.includes(query) || normalize(entry.fullName).includes(query);
    });
  }

  #renderList(resetBatch) {
    const entries = this.#state.audience();
    const selected = entries.filter((entry) => entry.checked);
    const skipped = this.#state.settings.skipContacted ? selected.filter((entry) => entry.contacted).length : 0;
    this.#el.count.textContent = TEXT.recipientCount(selected.length, entries.length) + (skipped ? TEXT.willSkipContacted(skipped) : "");

    if (resetBatch) this.#list.reset();
    const empty = entries.length ? TEXT.emptyFilter : this.#state.segment === Segment.NONE ? TEXT.emptyRecipients : TEXT.listsNotLoaded;
    this.#list.render(this.#filtered(), empty);
  }

  async #checkFiltered(checked) {
    const usernames = this.#filtered()
      .filter((entry) => !entry.blocked)
      .map((entry) => entry.username);
    if (usernames.length) await this.#state.setChecked(usernames, checked);
  }

  async #block(username) {
    await this.#state.addToBlacklist([username]);
    this.#panel.setStatus(TEXT.movedToBlacklist(username));
  }

  /** @param {import("../../campaign/audience.js").AudienceEntry} entry */
  #row(entry) {
    const checkbox = h("input", {
      className: "person__check",
      attrs: { type: "checkbox", "aria-label": `Selecionar @${entry.username}` },
      dataset: { username: entry.username },
    });
    checkbox.checked = entry.checked;
    checkbox.disabled = entry.blocked;

    const follower = entry.sources.includes(Source.FOLLOWER);
    const following = entry.sources.includes(Source.FOLLOWING);
    const badges = [
      follower && following && badge(TEXT.source.mutual, "soft"),
      follower && !following && badge(TEXT.source.follower, "soft"),
      following && !follower && badge(TEXT.source.following, "soft"),
      entry.sources.includes(Source.IMPORT) && badge(TEXT.source.import, "soft"),
      entry.contacted && badge(TEXT.badgeContacted, "success"),
      entry.blocked && badge(TEXT.badgeBlocked, "danger"),
    ];

    return h(
      "li",
      { className: entry.checked ? "person" : "person person--muted" },
      h(
        "label",
        { className: "person__label" },
        checkbox,
        avatar(entry.username, entry.fullName),
        h(
          "span",
          { className: "person__body" },
          h("span", { className: "person__name", text: entry.fullName || `@${entry.username}` }),
          h("span", { className: "person__meta", text: `@${entry.username}` }),
        ),
      ),
      h("span", { className: "person__badges" }, badges),
      !entry.blocked &&
        h("button", {
          className: "icon-button",
          text: "⛔",
          title: TEXT.blockAction,
          attrs: { type: "button", "aria-label": `${TEXT.blockAction}: @${entry.username}` },
          dataset: { block: entry.username },
        }),
    );
  }
}
