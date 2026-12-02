import { Limits } from "../core/config.js";
import { TEXT } from "./texts.js";

/**
 * Builds an element. Text always goes through textContent, never innerHTML,
 * so names coming from spreadsheets or Instagram cannot inject markup.
 *
 * @param {string} tag
 * @param {{ className?: string, text?: string, title?: string, dataset?: object, attrs?: object }} [options]
 * @param {...(Node|string|null|false|Array)} children
 */
export function h(tag, options = {}, ...children) {
  const el = document.createElement(tag);
  const { className, text, title, dataset, attrs } = options;
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = text;
  if (title) el.title = title;
  for (const [key, value] of Object.entries(dataset ?? {})) el.dataset[key] = value;
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    el.setAttribute(key, value === true ? "" : String(value));
  }
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

const AVATAR_COLORS = ["#8a3ffc", "#e1306c", "#f77737", "#1f9d61", "#3b82f6", "#d9a21b", "#0ea5a4", "#c026d3"];

/** Round avatar with the person's initial, colored by username. */
export function avatar(username, fullName = "", size = "sm") {
  const initial = (String(fullName).trim() || String(username)).charAt(0) || "?";
  let hash = 7;
  for (const char of String(username)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const el = h("span", { className: size === "sm" ? "avatar avatar--sm" : "avatar", text: initial, attrs: { "aria-hidden": "true" } });
  el.style.setProperty("--avatar-color", AVATAR_COLORS[hash % AVATAR_COLORS.length]);
  return el;
}

export const badge = (text, variant = null) => h("span", { className: variant ? `badge badge--${variant}` : "badge", text });

export const emptyItem = (text) => h("li", { className: "empty", text });

/** Updates an avatar element in place (used by the preview). */
export function paintAvatar(el, username, fullName = "") {
  const fresh = avatar(username, fullName);
  el.textContent = fresh.textContent;
  el.style.setProperty("--avatar-color", fresh.style.getPropertyValue("--avatar-color"));
}

/** True when `el` has the keyboard focus inside the panel's Shadow DOM. */
export const isFocused = (el) => el.getRootNode().activeElement === el;

/** Renders long lists in batches, with a "show more" button. */
export class BatchedList {
  #list;
  #more;
  #renderItem;
  #batch;
  #limit;
  #items = [];
  #emptyText = "";

  /**
   * @param {HTMLElement} list
   * @param {HTMLButtonElement} moreButton
   * @param {(item: any) => Node} renderItem
   */
  constructor(list, moreButton, renderItem, batch = Limits.LIST_BATCH) {
    this.#list = list;
    this.#more = moreButton;
    this.#renderItem = renderItem;
    this.#batch = batch;
    this.#limit = batch;
    moreButton.addEventListener("click", () => {
      this.#limit += this.#batch;
      this.render(this.#items, this.#emptyText);
    });
  }

  /** Back to the first batch (after the filter changes). */
  reset() {
    this.#limit = this.#batch;
  }

  render(items, emptyText = "") {
    this.#items = items;
    this.#emptyText = emptyText;
    const visible = items.slice(0, this.#limit);
    const fragment = document.createDocumentFragment();
    for (const item of visible) fragment.append(this.#renderItem(item));
    if (!items.length && emptyText) fragment.append(emptyItem(emptyText));
    this.#list.replaceChildren(fragment);
    const rest = items.length - visible.length;
    this.#more.hidden = rest <= 0;
    if (rest > 0) this.#more.textContent = TEXT.showMore(rest);
  }
}

/** Saves a file through the browser's download. */
export function downloadFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = h("a", { attrs: { href: url, download: name } });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
