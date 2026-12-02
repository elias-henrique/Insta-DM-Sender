import { Timing } from "../core/config.js";
import { log } from "../core/logger.js";
import { sleep } from "../core/runtime.js";
import { randomBetween } from "../core/utils.js";
import { fetchFriendshipPage, getViewerId } from "../instagram/api.js";
import { TEXT } from "../ui/texts.js";
import { listsFor } from "./audience.js";

/**
 * Loads the followers/following lists of the logged-in account, page by page.
 * Every page is saved, so an interrupted load continues where it stopped.
 */
export class AudienceLoader {
  /** @type {import("../app/state.js").AppState} */
  #state;
  #running = false;
  #stopRequested = false;

  constructor(state) {
    this.#state = state;
  }

  get running() {
    return this.#running;
  }

  stop() {
    this.#stopRequested = true;
  }

  /** Lists of the current segment that are missing or incomplete. */
  pendingKinds() {
    const viewerId = getViewerId();
    return listsFor(this.#state.segment).filter((kind) => {
      const list = this.#state.lists[kind];
      return !list?.complete || list.ownerId !== viewerId;
    });
  }

  /**
   * @param {{ refresh?: boolean }} options refresh: start over instead of continuing
   */
  async load({ refresh = false } = {}) {
    if (this.#running) return;
    const kinds = listsFor(this.#state.segment);
    if (!kinds.length) return;
    const viewerId = getViewerId();
    if (!viewerId) {
      this.#state.setLoading({ error: TEXT.listsLoginRequired });
      return;
    }

    this.#running = true;
    this.#stopRequested = false;
    let outcome;
    try {
      for (const kind of kinds) {
        await this.#loadList(kind, viewerId, refresh);
        if (this.#stopRequested) break;
      }
      outcome = { done: this.#stopRequested ? TEXT.listsStopped : TEXT.listsLoaded };
    } catch (error) {
      log("erro ao carregar a lista:", error.message);
      let message = TEXT.listsFailed(error.message);
      if (error.rateLimited) message = TEXT.listsRateLimited;
      else if (error.loginRequired) message = TEXT.listsLoginRequired;
      outcome = { error: message };
    } finally {
      this.#running = false;
    }
    this.#state.setLoading(outcome);
  }

  async #loadList(kind, viewerId, refresh) {
    const stored = this.#state.lists[kind];
    const fresh = refresh || !stored || stored.ownerId !== viewerId;
    if (!fresh && stored.complete) return;

    const list = fresh
      ? { ownerId: viewerId, users: [], nextMaxId: null, complete: false, fetchedAt: null }
      : { ...stored, users: [...stored.users] };
    const seen = new Set(list.users.map((user) => user.username));
    const name = TEXT.listName[kind];
    log(`carregando ${name} (${list.users.length} já salvos)`);

    while (!this.#stopRequested) {
      this.#state.setLoading({ kind, count: list.users.length, text: TEXT.listsLoading(name, list.users.length) });
      const page = await fetchFriendshipPage(kind, viewerId, list.nextMaxId);
      for (const user of page.users) {
        if (seen.has(user.username)) continue;
        seen.add(user.username);
        list.users.push(user);
      }
      list.nextMaxId = page.nextMaxId;
      list.complete = !page.nextMaxId;
      list.fetchedAt = Date.now();
      await this.#state.setList(kind, { ...list, users: [...list.users] });
      if (list.complete) break;
      await sleep(randomBetween(...Timing.LIST_PAGE_DELAY_MS));
    }
    log(`${name}: ${list.users.length} perfis${list.complete ? "" : " (incompleto)"}`);
  }
}
