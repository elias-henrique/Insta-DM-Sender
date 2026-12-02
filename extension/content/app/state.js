import { RecipientStatus, stamp, toHistoryEntry, upsertHistory } from "../../shared/campaign.js";
import { buildAudience, Segment } from "../campaign/audience.js";
import { imageRef } from "../campaign/image.js";
import { recentSends } from "../campaign/rate-limiter.js";
import { normalizeSettings } from "../campaign/settings.js";
import { Limits, SendingRules } from "../core/config.js";
import { Emitter } from "../core/emitter.js";
import { log } from "../core/logger.js";
import { imageStore } from "./images.js";
import { stores } from "./stores.js";

/** Names of the state parts, sent with every "change" event. */
export const Part = Object.freeze({
  TEMPLATES: "templates",
  DRAFT: "draft",
  BLACKLIST: "blacklist",
  SETTINGS: "settings",
  LISTS: "lists",
  IMPORTED: "imported",
  AUDIENCE: "audience",
  CAMPAIGN: "campaign",
  HISTORY: "history",
  SEND_LOG: "sendLog",
  GUARD: "guard",
  /** Transient: progress of loading followers/following (never stored). */
  LOADING: "loading",
});

/** Parts that change who is in the recipient list. */
const AUDIENCE_INPUTS = new Set([Part.LISTS, Part.IMPORTED, Part.AUDIENCE, Part.BLACKLIST, Part.HISTORY, Part.CAMPAIGN]);

/** Stored images kept in memory (each can weigh megabytes). */
const IMAGE_CACHE_SIZE = 3;

const EMPTY_DRAFT = Object.freeze({ templateId: null, name: "", body: "", image: null });

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * In-memory copy of everything the extension stores, kept in sync with chrome.storage
 * (changes made by other tabs or the popup arrive through storage events).
 *
 * Emits `change` with a Set of {@link Part} names after every update.
 */
export class AppState extends Emitter {
  templates = [];
  /** @type {{ templateId: string|null, name: string, body: string, image: import("../campaign/image.js").ImageRef|null }} */
  draft = { ...EMPTY_DRAFT };
  /** @type {Set<string>} */
  blacklist = new Set();
  settings = normalizeSettings();
  lists = { followers: null, following: null };
  imported = { users: [], files: [] };
  segment = Segment.NONE;
  /** People the user unchecked. @type {Set<string>} */
  excluded = new Set();
  /** @type {import("../../shared/campaign.js").Campaign|null} */
  campaign = null;
  history = [];
  sendLog = [];
  guard = { lastBlockAt: null };
  /** @type {{ kind?: string, count?: number, error?: string, done?: string }|null} */
  loading = null;

  /** JSON of our own writes whose storage events have not arrived yet, with how many are in flight. @type {Map<string, Map<string, number>>} */
  #pendingEchoes = new Map();
  /** JSON of what storage holds for each part, as far as this tab knows. @type {Map<string, string>} */
  #stored = new Map();
  #audienceMemo = null;
  #contactedMemo = null;
  /** Image id → the stored image (or null), loaded once. @type {Map<string, Promise<object|null>>} */
  #images = new Map();

  static async load() {
    const state = new AppState();
    const entries = await Promise.all(Object.entries(stores).map(async ([name, store]) => [name, await store.load()]));
    for (const [name, value] of entries) {
      state.#apply(name, value);
      state.#stored.set(name, JSON.stringify(value ?? null));
    }
    state.#subscribe();
    void state.pruneImages();
    return state;
  }

  // ───────────────────────────── message ─────────────────────────────

  get currentTemplate() {
    return this.templates.find((template) => template.id === this.draft.templateId) ?? null;
  }

  /** True when the editor has text (or an image) that is not saved in its template. */
  isDraftDirty() {
    const template = this.currentTemplate;
    const imageId = this.draft.image?.id ?? null;
    if (!template) return this.draft.body.trim() !== "" || imageId !== null;
    return (
      template.body !== this.draft.body || template.name !== this.draft.name || (template.image?.id ?? null) !== imageId
    );
  }

  /** True when the editor has something to send: text, an image or both. */
  hasDraftMessage() {
    return this.draft.body.trim() !== "" || Boolean(this.draft.image);
  }

  async updateDraft(patch) {
    this.draft = { ...this.draft, ...patch };
    this.#changed(Part.DRAFT);
    await this.#write("draft", this.draft);
  }

  /** Saves the editor into its template, or into a new one. */
  async saveTemplate(fallbackName) {
    const now = Date.now();
    const name = this.draft.name.trim().slice(0, Limits.TEMPLATE_NAME_LENGTH) || fallbackName;
    const { body, image } = this.draft;
    let template = this.currentTemplate;
    if (template) {
      template = { ...template, name, body, image, updatedAt: now };
      this.templates = this.templates.map((item) => (item.id === template.id ? template : item));
    } else {
      template = { id: newId(), name, body, image, createdAt: now, updatedAt: now };
      this.templates = [...this.templates, template];
    }
    this.draft = { templateId: template.id, name, body, image };
    this.#changed(Part.TEMPLATES, Part.DRAFT);
    await Promise.all([this.#write("templates", this.templates), this.#write("draft", this.draft)]);
    return template;
  }

  /** Loads a template into the editor (null: empty editor). */
  async openTemplate(id) {
    const template = this.templates.find((item) => item.id === id);
    this.draft = template
      ? { templateId: template.id, name: template.name, body: template.body, image: template.image ?? null }
      : { ...EMPTY_DRAFT };
    this.#changed(Part.DRAFT);
    await this.#write("draft", this.draft);
  }

  /** Deletes a template; the text and the image stay in the editor. */
  async deleteTemplate(id) {
    this.templates = this.templates.filter((template) => template.id !== id);
    if (this.draft.templateId === id) this.draft = { ...this.draft, templateId: null };
    this.#changed(Part.TEMPLATES, Part.DRAFT);
    await Promise.all([this.#write("templates", this.templates), this.#write("draft", this.draft)]);
    void this.pruneImages();
  }

  // ───────────────────────────── images ─────────────────────────────

  /**
   * Stores an image read by `prepareImage` (campaign/image.js) and attaches it to the editor's message.
   * @returns {Promise<import("../campaign/image.js").StoredImage>}
   */
  async setDraftImage(image) {
    const stored = await imageStore.save(image);
    this.#cacheImage(stored.id, Promise.resolve(stored));
    await this.updateDraft({ image: imageRef(stored) });
    void this.pruneImages();
    return stored;
  }

  async removeDraftImage() {
    if (!this.draft.image) return;
    await this.updateDraft({ image: null });
    void this.pruneImages();
  }

  /**
   * A stored image with its data, or null when it is no longer stored.
   * @returns {Promise<import("../campaign/image.js").StoredImage|null>}
   */
  loadImage(id) {
    if (!id) return Promise.resolve(null);
    const cached = this.#images.get(id);
    if (cached) return cached;
    const loading = imageStore.load(id).then((image) => {
      if (!image) this.#images.delete(id);
      return image;
    });
    this.#cacheImage(id, loading);
    return loading;
  }

  /**
   * Deletes the stored images that no draft, template, campaign or history entry uses.
   * Reads those parts from storage, so references just written by other tabs count too.
   */
  async pruneImages() {
    try {
      const [draft, templates, campaign, history] = await Promise.all(
        ["draft", "templates", "campaign", "history"].map((name) => stores[name].load()),
      );
      const owners = [draft, campaign, ...(templates ?? []), ...(history ?? [])];
      const used = new Set(owners.map((owner) => owner?.image?.id).filter(Boolean));
      const removed = await imageStore.prune(used);
      if (removed) log(`${removed} imagem(ns) sem uso apagada(s) do armazenamento`);
    } catch (error) {
      log("não consegui limpar as imagens sem uso:", error.message);
    }
  }

  #cacheImage(id, promise) {
    this.#images.delete(id);
    this.#images.set(id, promise);
    while (this.#images.size > IMAGE_CACHE_SIZE) this.#images.delete(this.#images.keys().next().value);
  }

  // ───────────────────────────── blacklist ─────────────────────────────

  /** @returns {Promise<number>} how many were not there yet */
  async addToBlacklist(usernames) {
    const fresh = usernames.filter((username) => !this.blacklist.has(username));
    if (!fresh.length) return 0;
    for (const username of fresh) this.blacklist.add(username);
    this.#changed(Part.BLACKLIST);
    await this.#write("blacklist", [...this.blacklist]);
    return fresh.length;
  }

  async removeFromBlacklist(username) {
    if (!this.blacklist.delete(username)) return;
    this.#changed(Part.BLACKLIST);
    await this.#write("blacklist", [...this.blacklist]);
  }

  async clearBlacklist() {
    this.blacklist = new Set();
    this.#changed(Part.BLACKLIST);
    await this.#write("blacklist", []);
  }

  // ───────────────────────────── recipients ─────────────────────────────

  async setSegment(segment) {
    this.segment = Object.values(Segment).includes(segment) ? segment : Segment.NONE;
    this.#changed(Part.AUDIENCE);
    await this.#writeAudience();
  }

  /** Checks or unchecks people in the recipient list. */
  async setChecked(usernames, checked) {
    for (const username of usernames) {
      if (checked) this.excluded.delete(username);
      else this.excluded.add(username);
    }
    this.#changed(Part.AUDIENCE);
    await this.#writeAudience();
  }

  /** Stores a (partial or complete) followers/following list. */
  async setList(kind, list) {
    this.lists = { ...this.lists, [kind]: list };
    this.#changed(Part.LISTS);
    await this.#write("lists", this.lists);
  }

  setLoading(loading) {
    this.loading = loading;
    this.#changed(Part.LOADING);
  }

  /**
   * Adds imported people to the list (those already imported are kept once).
   * @param {import("../import/importer.js").ImportResult} result
   * @returns {Promise<{ added: number, alreadyListed: number }>}
   */
  async addImported(result, source) {
    const known = new Set(this.imported.users.map((user) => user.username));
    const fresh = result.users.filter((user) => !known.has(user.username));
    const file = {
      name: source,
      count: result.users.length,
      added: fresh.length,
      duplicates: result.duplicates,
      invalid: result.invalid,
      at: Date.now(),
    };
    this.imported = { users: [...this.imported.users, ...fresh], files: [...this.imported.files, file] };
    this.#changed(Part.IMPORTED);
    await this.#write("imported", this.imported);
    return { added: fresh.length, alreadyListed: result.users.length - fresh.length };
  }

  async clearImported() {
    this.imported = { users: [], files: [] };
    this.#changed(Part.IMPORTED);
    await this.#write("imported", this.imported);
  }

  /** Usernames already messaged by a campaign (finished or current). */
  get contacted() {
    if (!this.#contactedMemo) {
      const sent = new Set();
      const collect = (recipients) => {
        for (const recipient of recipients ?? []) if (recipient.status === RecipientStatus.SENT) sent.add(recipient.username);
      };
      for (const entry of this.history) collect(entry.recipients);
      collect(this.campaign?.recipients);
      this.#contactedMemo = sent;
    }
    return this.#contactedMemo;
  }

  /** @returns {import("../campaign/audience.js").AudienceEntry[]} */
  audience() {
    this.#audienceMemo ??= buildAudience({
      segment: this.segment,
      lists: this.lists,
      imported: this.imported.users,
      blacklist: this.blacklist,
      excluded: this.excluded,
      contacted: this.contacted,
    });
    return this.#audienceMemo;
  }

  selectedRecipients() {
    return this.audience().filter((entry) => entry.checked);
  }

  /** Who a new campaign would message: selected, minus already contacted when that setting is on. */
  campaignRecipients() {
    const skipContacted = this.settings.skipContacted;
    return this.selectedRecipients().filter((entry) => !(skipContacted && entry.contacted));
  }

  // ───────────────────────────── sending ─────────────────────────────

  async updateSettings(patch) {
    this.settings = normalizeSettings({ ...this.settings, ...patch });
    this.#changed(Part.SETTINGS);
    await this.#write("settings", this.settings);
  }

  async saveCampaign(campaign) {
    stamp(campaign);
    this.campaign = campaign;
    this.#changed(Part.CAMPAIGN);
    await this.#write("campaign", campaign);
  }

  async clearCampaign() {
    this.campaign = null;
    this.#changed(Part.CAMPAIGN);
    await this.#write("campaign", null);
  }

  async archiveCampaign(campaign) {
    this.history = upsertHistory(this.history, toHistoryEntry(campaign), Limits.HISTORY_ENTRIES);
    this.#changed(Part.HISTORY);
    await this.#write("history", this.history);
  }

  async deleteHistoryEntry(id) {
    this.history = this.history.filter((entry) => entry.id !== id);
    this.#changed(Part.HISTORY);
    await this.#write("history", this.history);
    void this.pruneImages();
  }

  async clearHistory() {
    this.history = [];
    this.#changed(Part.HISTORY);
    await this.#write("history", []);
    void this.pruneImages();
  }

  async recordSend(time = Date.now()) {
    this.sendLog = [...recentSends(this.sendLog, time), time];
    this.#changed(Part.SEND_LOG);
    await this.#write("sendLog", this.sendLog);
  }

  sentLast24h(now = Date.now()) {
    return recentSends(this.sendLog, now).length;
  }

  async recordBlock(time = Date.now()) {
    this.guard = { lastBlockAt: time };
    this.#changed(Part.GUARD);
    await this.#write("guard", this.guard);
  }

  /** True if Instagram showed a limit warning recently. */
  recentlyBlocked(now = Date.now()) {
    return Boolean(this.guard.lastBlockAt) && now - this.guard.lastBlockAt < SendingRules.BLOCK_COOLDOWN_MS;
  }

  // ───────────────────────────── sync ─────────────────────────────

  #apply(name, value) {
    switch (name) {
      case "templates":
        this.templates = Array.isArray(value) ? value : [];
        return Part.TEMPLATES;
      case "draft":
        this.draft = { ...EMPTY_DRAFT, ...value };
        return Part.DRAFT;
      case "blacklist":
        this.blacklist = new Set(Array.isArray(value) ? value : []);
        return Part.BLACKLIST;
      case "settings":
        this.settings = normalizeSettings(value ?? {});
        return Part.SETTINGS;
      case "lists":
        this.lists = { followers: null, following: null, ...value };
        return Part.LISTS;
      case "imported":
        this.imported = { users: [], files: [], ...value };
        return Part.IMPORTED;
      case "audience":
        this.segment = Object.values(Segment).includes(value?.segment) ? value.segment : Segment.NONE;
        this.excluded = new Set(Array.isArray(value?.excluded) ? value.excluded : []);
        return Part.AUDIENCE;
      case "campaign":
        this.campaign = value ?? null;
        return Part.CAMPAIGN;
      case "history":
        this.history = Array.isArray(value) ? value : [];
        return Part.HISTORY;
      case "sendLog":
        this.sendLog = Array.isArray(value) ? value : [];
        return Part.SEND_LOG;
      case "guard":
        this.guard = { lastBlockAt: null, ...value };
        return Part.GUARD;
      default:
        return null;
    }
  }

  #subscribe() {
    for (const [name, store] of Object.entries(stores)) {
      store.subscribe((value) => {
        const json = JSON.stringify(value ?? null);
        const pending = this.#pendingEchoes.get(name);
        const count = pending?.get(json) ?? 0;
        if (count) {
          // our own write
          if (count > 1) pending.set(json, count - 1);
          else pending.delete(json);
          return;
        }
        this.#stored.set(name, json);
        const part = this.#apply(name, value);
        if (part) this.#changed(part);
      });
    }
  }

  /**
   * Saves a part. Writing what storage already holds is skipped: Chrome sends no change event
   * for it, so its echo would never arrive. Identical writes in flight are counted one by one,
   * so a late echo of an older write is never mistaken for a change from another tab.
   */
  async #write(name, value) {
    const json = JSON.stringify(value ?? null);
    if (this.#stored.get(name) === json) return;
    this.#stored.set(name, json);
    if (!this.#pendingEchoes.has(name)) this.#pendingEchoes.set(name, new Map());
    const pending = this.#pendingEchoes.get(name);
    pending.set(json, (pending.get(json) ?? 0) + 1);
    await stores[name].save(value);
  }

  #writeAudience() {
    return this.#write("audience", { segment: this.segment, excluded: [...this.excluded] });
  }

  #changed(...parts) {
    if (parts.some((part) => AUDIENCE_INPUTS.has(part))) this.#audienceMemo = null;
    if (parts.includes(Part.HISTORY) || parts.includes(Part.CAMPAIGN)) this.#contactedMemo = null;
    this.emit("change", new Set(parts));
  }
}
