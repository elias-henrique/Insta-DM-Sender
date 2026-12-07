import { ROOT_ELEMENT_ID, StorageKey } from "../core/config.js";
import { makeDraggable } from "./launcher-drag.js";

const MARKUP_PATH = "content/ui/panel.html";
const STYLE_PATHS = ["shared/styles/tokens.css", "shared/styles/components.css", "content/ui/panel.css"];
const LOGO_PATH = "icons/symbol128.png";
const TICK_MS = 1000;

const assetUrl = (path) => chrome.runtime.getURL(path);

async function fetchText(path) {
  const response = await fetch(assetUrl(path));
  if (!response.ok) throw new Error(`Falha ao carregar ${path}: HTTP ${response.status}`);
  return response.text();
}

/**
 * @typedef {Object} View
 * @property {Set<string>} parts           state parts that require a re-render
 * @property {(parts: Set<string>|null) => void} render  null: render everything
 * @property {() => void} [tick]          called every second while the view is visible (countdowns)
 */

/**
 * Floating launcher + side panel with tabs.
 *
 * Markup lives in panel.html and styles in the CSS files; both are rendered inside a
 * Shadow DOM so Instagram's styles and ours never affect each other.
 * The panel holds no business logic: views render state and report user actions.
 */
export class Panel {
  #root;
  #panel;
  #body;
  #status;
  #modal;
  /** @type {Map<string, View>} */
  #views = new Map();
  #active = "dashboard";
  #stale = true;
  #ticker = null;
  #modalResolve = null;
  #handlers = {};

  /** Creates the host element, loads markup and styles, and returns the ready panel. */
  static async mount() {
    const [markup, ...styles] = await Promise.all([fetchText(MARKUP_PATH), ...STYLE_PATHS.map(fetchText)]);

    const host = document.createElement("div");
    host.id = ROOT_ELEMENT_ID;
    const root = host.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = styles.join("\n");
    const template = document.createElement("template");
    template.innerHTML = markup; // trusted: packaged with the extension
    root.append(style, template.content.cloneNode(true));
    document.documentElement.append(host);
    return new Panel(root);
  }

  /** @param {ShadowRoot} root */
  constructor(root) {
    this.#root = root;
    this.#panel = root.querySelector("[data-panel]");
    this.#body = root.querySelector("[data-body]");
    this.#status = root.querySelector("[data-status]");
    this.#modal = root.querySelector("[data-modal]");
    for (const logo of root.querySelectorAll("[data-logo]")) logo.src = assetUrl(LOGO_PATH);
    makeDraggable(root.querySelector(".launcher"), StorageKey.LAUNCHER_POSITION);

    root.addEventListener("click", (event) => this.#onClick(event));
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !this.#modal.hidden) this.#closeModal(false);
    });
  }

  /** The section element of a view. */
  section(name) {
    return this.#root.querySelector(`[data-view="${name}"]`);
  }

  registerView(name, view) {
    this.#views.set(name, view);
  }

  /** Handlers for panel-wide actions (data-action outside the views), e.g. "copy-log". */
  on(handlers) {
    Object.assign(this.#handlers, handlers);
  }

  get isOpen() {
    return !this.#panel.hidden;
  }

  open() {
    if (this.isOpen) return;
    this.#panel.hidden = false;
    this.#startTicker();
    if (this.#stale) this.#renderActive(null);
  }

  close() {
    this.#panel.hidden = true;
    clearInterval(this.#ticker);
    this.#ticker = null;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  showView(name) {
    if (!this.#views.has(name)) return;
    this.#active = name;
    for (const tab of this.#root.querySelectorAll("[data-tab]")) {
      tab.setAttribute("aria-selected", String(tab.dataset.tab === name));
    }
    for (const section of this.#root.querySelectorAll("[data-view]")) section.hidden = section.dataset.view !== name;
    this.#body.scrollTop = 0;
    this.#renderActive(null);
  }

  /** Re-renders the visible view if it depends on any of `parts` (later, if the panel is closed). */
  render(parts) {
    if (!this.isOpen) {
      this.#stale = true;
      return;
    }
    const view = this.#views.get(this.#active);
    if (view && [...parts].some((part) => view.parts.has(part))) view.render(parts);
  }

  getStatus() {
    return this.#status.textContent;
  }

  setStatus(text) {
    this.#status.textContent = text;
  }

  /** Small markers outside the views: count on the Destinatários tab, campaign dots. */
  setIndicators({ recipients = 0, campaignStatus = null }) {
    const count = this.#root.querySelector('[data-tab-count="recipients"]');
    count.hidden = recipients === 0;
    count.textContent = recipients > 999 ? "999+" : String(recipients);

    const running = campaignStatus === "running";
    const paused = campaignStatus === "paused";
    for (const dot of this.#root.querySelectorAll('[data-tab-dot="campaign"], [data-launcher-dot]')) {
      dot.hidden = !running && !paused;
      dot.classList.toggle(dot.matches("[data-launcher-dot]") ? "launcher__dot--paused" : "tab__dot--paused", paused);
    }
  }

  /**
   * Asks for confirmation inside the panel.
   * @param {{ title: string, body?: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean }} options
   * @returns {Promise<boolean>}
   */
  confirm({ title, body = "", confirmLabel = "Confirmar", cancelLabel = "Cancelar", danger = false }) {
    this.open();
    if (this.#modalResolve) this.#closeModal(false);
    this.#modal.querySelector("[data-modal-title]").textContent = title;
    this.#modal.querySelector("[data-modal-body]").textContent = body;
    const ok = this.#modal.querySelector("[data-modal-ok]");
    ok.textContent = confirmLabel;
    ok.className = `btn ${danger ? "btn--danger" : "btn--primary"}`;
    this.#modal.querySelector("[data-modal-cancel]").textContent = cancelLabel;
    this.#modal.hidden = false;
    ok.focus();
    return new Promise((resolve) => {
      this.#modalResolve = resolve;
    });
  }

  #closeModal(result) {
    this.#modal.hidden = true;
    const resolve = this.#modalResolve;
    this.#modalResolve = null;
    resolve?.(result);
  }

  #renderActive(parts) {
    this.#stale = false;
    this.#views.get(this.#active)?.render(parts);
  }

  #startTicker() {
    clearInterval(this.#ticker);
    this.#ticker = setInterval(() => this.#views.get(this.#active)?.tick?.(), TICK_MS);
  }

  #onClick(event) {
    const target = event.target;
    if (target === this.#modal || target.closest("[data-modal-cancel]")) {
      this.#closeModal(false);
      return;
    }
    if (target.closest("[data-modal-ok]")) {
      this.#closeModal(true);
      return;
    }
    const tab = target.closest("[data-tab]");
    if (tab) {
      this.showView(tab.dataset.tab);
      return;
    }
    const go = target.closest("[data-go]");
    if (go) {
      this.showView(go.dataset.go);
      return;
    }
    const button = target.closest("[data-action]");
    if (!button || button.disabled) return;
    const { action } = button.dataset;
    if (action === "toggle") this.toggle();
    else if (action === "close") this.close();
    else this.#handlers[action]?.();
  }
}
