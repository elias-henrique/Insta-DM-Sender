import { Part } from "../../app/state.js";
import { log } from "../../core/logger.js";
import { normalize } from "../../core/utils.js";
import { importFile } from "../../import/importer.js";
import { parseUsernameList } from "../../import/usernames.js";
import { avatar, BatchedList, h } from "../render.js";
import { TEXT } from "../texts.js";

/** Blacklist: people who never receive messages. */
export class BlacklistView {
  parts = new Set([Part.BLACKLIST]);
  #state;
  #panel;
  #el;
  #list;

  /** @param {HTMLElement} section */
  constructor(section, { state, panel }) {
    this.#state = state;
    this.#panel = panel;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      input: $('[data-field="blacklist-input"]'),
      file: $('[data-field="blacklist-file"]'),
      search: $('[data-field="blacklist-search"]'),
      count: $("[data-blacklist-count]"),
      clear: $('[data-action="blacklist-clear"]'),
    };
    this.#list = new BatchedList($("[data-blacklist-list]"), $('[data-action="more-blacklist"]'), (username) => this.#row(username));

    this.#el.search.addEventListener("input", () => this.#renderList(true));
    this.#el.file.addEventListener("change", () => {
      const [file] = this.#el.file.files;
      if (file) this.#importFile(file);
      this.#el.file.value = "";
    });
    section.addEventListener("click", (event) => {
      const unblock = event.target.closest("[data-unblock]");
      if (unblock) {
        this.#state.removeFromBlacklist(unblock.dataset.unblock);
        return;
      }
      const action = event.target.closest("[data-action]")?.dataset.action;
      if (action === "blacklist-add") this.#addTyped();
      else if (action === "blacklist-clear") this.#clear();
    });
  }

  render() {
    this.#renderList(false);
  }

  #renderList(resetBatch) {
    const all = [...this.#state.blacklist].sort();
    const query = normalize(this.#el.search.value).replace(/^@/, "");
    this.#el.count.textContent = TEXT.blacklistCount(all.length);
    this.#el.clear.disabled = !all.length;
    if (resetBatch) this.#list.reset();
    this.#list.render(
      query ? all.filter((username) => username.includes(query)) : all,
      all.length ? TEXT.emptyFilter : TEXT.blacklistEmpty,
    );
  }

  async #addTyped() {
    const { usernames, invalid } = parseUsernameList(this.#el.input.value);
    if (!usernames.length) {
      this.#panel.setStatus(TEXT.blacklistNothing);
      return;
    }
    const added = await this.#state.addToBlacklist(usernames);
    this.#el.input.value = "";
    this.#panel.setStatus(TEXT.blacklistAdded(added, invalid.length));
  }

  async #importFile(file) {
    try {
      const result = await importFile(file);
      if (!result.users.length) {
        this.#panel.setStatus(TEXT.importNoColumn(file.name));
        return;
      }
      const added = await this.#state.addToBlacklist(result.users.map((user) => user.username));
      this.#panel.setStatus(TEXT.blacklistAdded(added, result.invalid));
    } catch (error) {
      log("falha ao importar a blacklist", file.name, error.message);
      this.#panel.setStatus(TEXT.importFailed(file.name, error.message));
    }
  }

  async #clear() {
    if (await this.#panel.confirm(TEXT.confirmClearBlacklist)) await this.#state.clearBlacklist();
  }

  #row(username) {
    return h(
      "li",
      { className: "person" },
      avatar(username),
      h("span", { className: "person__body" }, h("span", { className: "person__name", text: `@${username}` })),
      h("button", {
        className: "btn btn--link",
        text: TEXT.removeAction,
        attrs: { type: "button", "aria-label": `${TEXT.removeAction} @${username}` },
        dataset: { unblock: username },
      }),
    );
  }
}
