import {
  cancelCampaign,
  campaignStats,
  CampaignStatus,
  completeCampaign,
  createCampaign,
  isCampaignActive,
  pauseCampaign,
  Phase,
  RecipientStatus,
  removeRecipient,
} from "../../shared/campaign.js";
import { CampaignCommand } from "../../shared/messages.js";
import { INBOX_URL, Limits, Timing } from "../core/config.js";
import { log } from "../core/logger.js";
import { getTabId, isTabAlive, relayCommand, sleep } from "../core/runtime.js";
import { formatCountdown, formatDateTime, formatDuration, randomBetween, waitFor } from "../core/utils.js";
import {
  dismissDialogs,
  goToDirect,
  isDirectReady,
  isOnDirect,
  SendError,
  SendErrorCode,
  sendDirectMessage,
} from "../instagram/direct.js";
import { TEXT } from "../ui/texts.js";
import { dataUrlToBlob, imageFile } from "./image.js";
import { estimateDuration, LimitReason, limitWait } from "./rate-limiter.js";
import { RunControl } from "./run-control.js";
import { renderMessage } from "./template.js";

/** Result of one attempt to message one recipient. */
const Result = Object.freeze({
  SENT: "sent",
  /** The profile does not exist or does not accept messages: not the account's fault. */
  REJECTED: "rejected",
  ERROR: "error",
  /** The image could not be attached: the recipient stays pending. */
  ATTACH_FAILED: "attach-failed",
  RATE_LIMITED: "rate-limited",
});

const isPending = (recipient) => recipient.status === RecipientStatus.PENDING;

/**
 * Runs campaigns: one recipient at a time, with random intervals, hourly and daily limits,
 * pause/continue/cancel, and automatic resumption after a page reload.
 *
 * Only one tab sends a campaign. Commands issued in another tab (or the popup) are
 * forwarded to it; when that tab is gone they are applied directly to the stored campaign.
 *
 * @typedef {Object} SenderUi
 * @property {(text: string) => void} setStatus
 * @property {(options: object) => Promise<boolean>} confirm
 * @property {() => void} open
 * @property {(view: string) => void} showView
 */
export class Sender {
  /** @type {import("../app/state.js").AppState} */
  #state;
  /** @type {SenderUi} */
  #ui;
  #control = new RunControl();
  #tabId = null;
  /** The campaign this tab is sending, while it sends. */
  #campaign = null;
  #running = false;

  constructor(state, ui) {
    this.#state = state;
    this.#ui = ui;
  }

  get running() {
    return this.#running;
  }

  get tabId() {
    return this.#tabId;
  }

  /** Must be called once after construction: resumes a campaign interrupted by a page reload. */
  async init() {
    this.#tabId = await getTabId();
    await this.#releaseOrphan();
    await this.#resumeAfterReload();
  }

  /** True when another open tab is sending the campaign. */
  async isRunningElsewhere(campaign = this.#state.campaign) {
    return (
      campaign?.status === CampaignStatus.RUNNING &&
      campaign.tabId !== this.#tabId &&
      (await isTabAlive(campaign.tabId))
    );
  }

  // ───────────────────────────── actions ─────────────────────────────

  /**
   * Starts a campaign with the message in the editor and the selected recipients.
   * @param {{ recipients?: object[], name?: string, message?: string, image?: object|null }} [options]
   *   overrides (used by "retry failed"); image is an ImageRef, or null for none
   */
  async start({ recipients = null, name = "", message = null, image = undefined } = {}) {
    if (this.#running) return false;
    if (isCampaignActive(this.#state.campaign)) {
      this.#report(TEXT.campaignAlreadyActive);
      return false;
    }
    const text = (message ?? this.#state.draft.body).trim();
    const picture = image === undefined ? this.#state.draft.image : image;
    if ((!text && !picture) || text.length > Limits.MESSAGE_MAX_LENGTH) {
      this.#report(text ? TEXT.messageTooLong(Limits.MESSAGE_MAX_LENGTH) : TEXT.messageEmpty);
      this.#ui.showView("message");
      return false;
    }
    if (picture && !(await this.#state.loadImage(picture.id))) {
      this.#report(TEXT.imageMissing);
      this.#ui.showView("message");
      return false;
    }
    const list = recipients ?? this.#state.campaignRecipients();
    if (!list.length) {
      this.#report(TEXT.noRecipients);
      this.#ui.showView("recipients");
      return false;
    }

    const settings = this.#state.settings;
    const duration = formatDuration(estimateDuration(list.length, settings, this.#state.sendLog));
    const confirmText = TEXT.confirmStart(list.length, TEXT.estimate(duration), Boolean(picture));
    if (!(await this.#ui.confirm(confirmText))) return false;
    if (this.#state.recentlyBlocked() && !(await this.#ui.confirm(TEXT.confirmAfterBlock))) return false;
    if (this.#running || isCampaignActive(this.#state.campaign)) return false; // started elsewhere meanwhile

    const campaign = createCampaign({
      name: name.trim() || TEXT.defaultCampaignName(formatDateTime(Date.now())),
      message: text,
      image: picture,
      recipients: list,
      settings,
      tabId: this.#tabId,
    });
    log(`nova campanha “${campaign.name}”: ${list.length} destinatários`);
    this.#report(TEXT.started(list.length));
    await this.#begin(campaign);
    return true;
  }

  async pause(reason = TEXT.pausedByUser) {
    this.#control.stop();
    if (this.#running && this.#campaign) {
      if (this.#campaign.status === CampaignStatus.RUNNING) {
        pauseCampaign(this.#campaign, reason);
        await this.#save();
      }
      return;
    }
    const campaign = this.#state.campaign;
    if (campaign?.status !== CampaignStatus.RUNNING) return;
    if (await this.#relayIfElsewhere(campaign, CampaignCommand.PAUSE)) return;
    await this.#state.saveCampaign(pauseCampaign(structuredClone(campaign), reason));
    this.#report(TEXT.paused);
  }

  /** Continues a paused campaign in this tab. */
  async resume() {
    if (this.#running) return false;
    const campaign = this.#state.campaign;
    if (!isCampaignActive(campaign)) return false;
    if (await this.isRunningElsewhere(campaign)) {
      this.#report(TEXT.runningElsewhere);
      return false;
    }
    if (this.#state.recentlyBlocked() && !(await this.#ui.confirm(TEXT.confirmAfterBlock))) return false;
    const current = this.#state.campaign;
    if (this.#running || !isCampaignActive(current)) return false;
    this.#report(TEXT.resumed);
    log(`continuando “${current.name}”`);
    await this.#begin(structuredClone(current));
    return true;
  }

  async cancel({ ask = true } = {}) {
    const target = this.#running ? this.#campaign : this.#state.campaign;
    if (!isCampaignActive(target)) return false;
    if (ask && !(await this.#ui.confirm(TEXT.confirmCancel))) return false;
    this.#control.stop();
    if (this.#running && this.#campaign) {
      cancelCampaign(this.#campaign); // the run loop ends and archives it
      await this.#save();
      return true;
    }
    const campaign = this.#state.campaign;
    if (!isCampaignActive(campaign)) return false;
    if (await this.#relayIfElsewhere(campaign, CampaignCommand.CANCEL)) return true;
    const cancelled = cancelCampaign(structuredClone(campaign));
    await this.#state.saveCampaign(cancelled);
    await this.#state.archiveCampaign(cancelled);
    this.#report(TEXT.cancelled(campaignStats(cancelled)));
    return true;
  }

  /** Takes a pending recipient out of the active campaign. */
  async removeRecipient(username) {
    if (this.#running && this.#campaign) {
      if (removeRecipient(this.#campaign, username)) await this.#save();
      return;
    }
    const campaign = this.#state.campaign;
    if (!isCampaignActive(campaign)) return;
    if (await this.#relayIfElsewhere(campaign, CampaignCommand.REMOVE_RECIPIENT, { username })) return;
    const copy = structuredClone(campaign);
    if (removeRecipient(copy, username)) await this.#state.saveCampaign(copy);
  }

  /** Starts a new campaign, with the same message, for those who failed in the last one. */
  async retryFailed() {
    const campaign = this.#state.campaign;
    if (!campaign || isCampaignActive(campaign)) return false;
    const failed = campaign.recipients.filter((recipient) => recipient.status === RecipientStatus.FAILED);
    if (!failed.length) return false;
    return this.start({
      recipients: failed,
      name: TEXT.retryFailedName(campaign.name),
      message: campaign.message,
      image: campaign.image ?? null,
    });
  }

  /** Clears a finished campaign from the "Envio" tab (it stays in the history). */
  async dismiss() {
    if (!this.#running && !isCampaignActive(this.#state.campaign)) await this.#state.clearCampaign();
  }

  /** Commands from the popup or from another tab. */
  async handleCommand(command, payload) {
    switch (command) {
      case CampaignCommand.PAUSE:
        await this.pause();
        break;
      case CampaignCommand.RESUME:
        this.#ui.open();
        void this.resume(); // runs for as long as the campaign lasts: do not hold the reply
        break;
      case CampaignCommand.CANCEL:
        await this.cancel({ ask: false });
        break;
      case CampaignCommand.REMOVE_RECIPIENT:
        if (payload?.username) await this.removeRecipient(payload.username);
        break;
      default:
        break;
    }
  }

  // ───────────────────────────── the run loop ─────────────────────────────

  /** Makes sure the Direct page is open (navigating if needed), then runs. */
  async #begin(campaign) {
    Object.assign(campaign, { status: CampaignStatus.RUNNING, tabId: this.#tabId, pausedReason: null });
    this.#campaign = campaign;
    if (!isOnDirect() && !(await goToDirect())) {
      campaign.phase = Phase.RELOADING;
      await this.#save();
      location.href = INBOX_URL; // the campaign resumes when the page loads
      return;
    }
    await this.#run();
  }

  async #run() {
    const campaign = this.#campaign;
    const control = this.#control;
    control.reset();
    this.#running = true;
    campaign.startedAt ??= Date.now();
    this.#setPhase(Phase.STARTING);
    await this.#save();
    const { sent, pending } = campaignStats(campaign);
    log(`enviando “${campaign.name}”: ${sent} enviadas, ${pending} pendentes`);

    let consecutiveErrors = 0;
    let attachFailures = 0;
    let reloadReason = null;
    try {
      const image = await this.#campaignImage(campaign);
      if (image === false) {
        pauseCampaign(campaign, TEXT.imageMissingPause);
        await this.#save();
        control.stop();
      }

      while (!control.stopped) {
        const recipient = campaign.recipients.find(isPending);
        if (!recipient) break;

        if (this.#state.blacklist.has(recipient.username)) {
          Object.assign(recipient, { status: RecipientStatus.SKIPPED, error: TEXT.blacklistedSkip });
          log("pulado (blacklist):", recipient.username);
          await this.#save();
          continue;
        }

        if (!(await this.#waitForLimits()) || !(await this.#waitUntilVisible())) break;

        if (!isOnDirect() && !(await goToDirect())) {
          this.#setPhase(Phase.RELOADING);
          await this.#save();
          location.href = INBOX_URL;
          return; // resumes when the page loads
        }

        this.#setPhase(Phase.SENDING, recipient.username);
        await this.#save();
        this.#report(TEXT.phase.sending(recipient.username), { quiet: true });

        const result = await this.#attempt(recipient, {
          text: renderMessage(campaign.message, recipient),
          image: image ? imageFile(image, campaign.image) : null,
        });
        if (result === Result.RATE_LIMITED) {
          campaign.blockedAt = Date.now();
          await this.#state.recordBlock(campaign.blockedAt);
          pauseCampaign(campaign, TEXT.rateLimitedPause);
          await this.#save();
          control.stop();
          break;
        }
        attachFailures = result === Result.ATTACH_FAILED ? attachFailures + 1 : 0;
        if (attachFailures >= Limits.ATTACH_FAILURES_BEFORE_PAUSE) {
          pauseCampaign(campaign, TEXT.imageAttachPause(recipient.error));
          await this.#save();
          control.stop();
          break;
        }
        consecutiveErrors = result === Result.ERROR || result === Result.ATTACH_FAILED ? consecutiveErrors + 1 : 0;
        await this.#save();

        if (consecutiveErrors >= Limits.CONSECUTIVE_ERRORS_BEFORE_RELOAD) {
          reloadReason = TEXT.tooManyErrors;
          break;
        }
        if (!campaign.recipients.some(isPending)) break;
        await this.#waitAfter(result);
      }
    } catch (error) {
      log("erro inesperado:", error.stack || error.message);
      reloadReason = TEXT.unexpectedError(error.message);
    }
    await this.#finish(reloadReason);
  }

  /**
   * The campaign's image as a Blob: null when the campaign has none, false when it is no longer stored.
   * @returns {Promise<Blob|null|false>}
   */
  async #campaignImage(campaign) {
    if (!campaign.image) return null;
    const stored = await this.#state.loadImage(campaign.image.id);
    if (!stored) {
      log("a imagem da campanha não está mais salva:", campaign.image.name);
      return false;
    }
    return dataUrlToBlob(stored.dataUrl);
  }

  /** One attempt for one recipient. Never throws: failures become a {@link Result}. */
  async #attempt(recipient, message) {
    try {
      const { confirmed, imageMissing } = await sendDirectMessage(recipient, message);
      const now = Date.now();
      const error = imageMissing ? TEXT.imageNotDelivered : null; // the text went: sent, with a note
      Object.assign(recipient, { status: RecipientStatus.SENT, sentAt: now, error, confirmed });
      await this.#state.recordSend(now);
      this.#report(imageMissing ? TEXT.sentWithoutImage(recipient.username) : TEXT.sent(recipient.username, confirmed));
      return Result.SENT;
    } catch (caught) {
      if (!(caught instanceof SendError)) log("erro inesperado no envio:", caught.stack || caught.message);
      const error = caught instanceof SendError ? caught : new SendError(SendErrorCode.FAILED, caught.message);
      await dismissDialogs().catch(() => {});

      if (error.code === SendErrorCode.RATE_LIMITED) {
        log("o Instagram mostrou um aviso de limite em", recipient.username);
        if (error.afterSubmit) Object.assign(recipient, { status: RecipientStatus.FAILED, error: TEXT.rateLimitedAfterSend });
        this.#report(TEXT.rateLimitedPause);
        return Result.RATE_LIMITED;
      }

      if (error.code === SendErrorCode.ATTACH_FAILED) {
        recipient.error = error.message; // not the recipient's fault: stays pending
        this.#report(TEXT.failed(recipient.username, error.message));
        return Result.ATTACH_FAILED;
      }

      recipient.tries = (recipient.tries ?? 0) + 1;
      recipient.error = error.message;
      if (error.final || recipient.tries >= Limits.TRIES_PER_RECIPIENT) recipient.status = RecipientStatus.FAILED;
      this.#report(TEXT.failed(recipient.username, error.message));
      const recipientProblem = error.code === SendErrorCode.NOT_FOUND || error.code === SendErrorCode.CANNOT_MESSAGE;
      return recipientProblem ? Result.REJECTED : Result.ERROR;
    }
  }

  /** Waits while the hourly or daily limit is reached. Returns false if stopped. */
  async #waitForLimits() {
    for (;;) {
      if (this.#control.stopped) return false;
      const { waitMs, reason } = limitWait(this.#state.sendLog, this.#state.settings);
      if (!waitMs) return true;
      const phase = reason === LimitReason.DAILY ? Phase.DAILY_LIMIT : Phase.HOURLY_LIMIT;
      this.#setPhase(phase, null, Date.now() + waitMs);
      await this.#save();
      log(`limite (${reason}) atingido; esperando ${formatDuration(waitMs)}`);
      await this.#control.countdown(waitMs, (seconds) =>
        this.#report(TEXT.phase[phase](formatCountdown(seconds)), { quiet: true }),
      );
    }
  }

  async #waitUntilVisible() {
    await this.#control.waitUntilVisible(() => {
      this.#setPhase(Phase.HIDDEN_TAB);
      void this.#save();
      this.#report(TEXT.hiddenTab, { quiet: true });
    });
    return !this.#control.stopped;
  }

  /** Random interval after a message; a short pause after a failure. */
  async #waitAfter(result) {
    const { minDelayS, maxDelayS } = this.#state.settings;
    const ms = result === Result.SENT ? randomBetween(minDelayS, maxDelayS) * 1000 : Timing.AFTER_FAILURE_MS;
    this.#setPhase(Phase.INTERVAL, null, Date.now() + ms);
    await this.#save();
    await this.#control.countdown(ms, (seconds) =>
      this.#report(TEXT.phase.interval(formatCountdown(seconds)), { quiet: true }),
    );
  }

  async #finish(reloadReason) {
    const campaign = this.#campaign;
    const canReload = reloadReason && !this.#control.stopped && campaign.status === CampaignStatus.RUNNING;
    if (canReload && (await this.#reloadLater(reloadReason))) return;

    if (campaign.status === CampaignStatus.RUNNING) {
      if (campaign.recipients.some(isPending)) pauseCampaign(campaign, reloadReason ?? TEXT.pausedByUser);
      else completeCampaign(campaign);
      await this.#save();
    }
    if (campaign.status === CampaignStatus.DONE || campaign.status === CampaignStatus.CANCELLED) {
      await this.#state.archiveCampaign(campaign);
    }

    const stats = campaignStats(campaign);
    if (campaign.status === CampaignStatus.DONE) this.#report(TEXT.finished(stats));
    else if (campaign.status === CampaignStatus.CANCELLED) this.#report(TEXT.cancelled(stats));
    else this.#report(campaign.pausedReason ?? TEXT.paused);
    this.#running = false;
    this.#campaign = null;
  }

  /** Saves the campaign, waits (longer each time reloads do not help: 1, 2, 4 … 30 min) and reloads. */
  async #reloadLater(reason) {
    const campaign = this.#campaign;
    const { sent } = campaignStats(campaign);
    campaign.badReloads = sent === campaign.sentAtLastReload ? (campaign.badReloads ?? 0) + 1 : 0;
    campaign.sentAtLastReload = sent;
    const ms = Math.min(Limits.MAX_RELOAD_BACKOFF_MINUTES, 2 ** campaign.badReloads) * 60_000;
    this.#setPhase(Phase.RELOADING, null, Date.now() + ms);
    await this.#save();
    log(`${reason} Recarregando em ${formatDuration(ms)}.`);
    await this.#control.countdown(ms, (seconds) =>
      this.#report(TEXT.reloadCountdown(reason, formatCountdown(seconds)), { quiet: true }),
    );
    if (this.#control.stopped) return false;
    location.reload();
    return true;
  }

  // ───────────────────────────── page reloads ─────────────────────────────

  /** A campaign left "running" by a tab that no longer exists is paused. */
  async #releaseOrphan() {
    const campaign = this.#state.campaign;
    if (campaign?.status !== CampaignStatus.RUNNING || campaign.tabId === this.#tabId) return;
    if (await isTabAlive(campaign.tabId)) return;
    log("a aba que enviava a campanha foi fechada; campanha pausada");
    await this.#state.saveCampaign(pauseCampaign(structuredClone(campaign), TEXT.tabClosedPause));
  }

  async #resumeAfterReload() {
    const saved = this.#state.campaign;
    if (saved?.status !== CampaignStatus.RUNNING || saved.tabId !== this.#tabId) return;
    if (Date.now() - (saved.updatedAt ?? 0) > Limits.RUN_MAX_AGE_MS) {
      await this.#state.saveCampaign(pauseCampaign(structuredClone(saved), TEXT.stalePause));
      return;
    }

    const control = this.#control;
    control.reset();
    this.#ui.open();
    const { sent } = campaignStats(saved);
    log(`página carregou de novo; retomando “${saved.name}” (${sent} enviadas até agora)`);
    for (let seconds = Timing.RESUME_COUNTDOWN_S; seconds > 0 && !control.stopped; seconds--) {
      this.#report(TEXT.resumeCountdown(seconds, sent), { quiet: true });
      await sleep(1000);
    }
    if (control.stopped) return; // paused during the countdown
    if (!isOnDirect() && !(await goToDirect())) {
      location.href = INBOX_URL;
      return;
    }

    const ready = await waitFor(isDirectReady, { timeout: Timing.DIRECT_READY_TIMEOUT_MS, interval: 500 });
    const current = this.#state.campaign;
    if (control.stopped || current?.status !== CampaignStatus.RUNNING || current.tabId !== this.#tabId) return;
    this.#campaign = structuredClone(current);
    if (!ready) {
      this.#running = true;
      if (!(await this.#reloadLater(TEXT.directNotReady))) {
        this.#running = false;
        this.#campaign = null;
      }
      return;
    }
    await sleep(1000);
    await this.#run();
  }

  // ───────────────────────────── helpers ─────────────────────────────

  async #relayIfElsewhere(campaign, command, payload = null) {
    if (campaign.status !== CampaignStatus.RUNNING || campaign.tabId === this.#tabId || campaign.tabId === null) {
      return false;
    }
    const response = await relayCommand(campaign.tabId, command, payload);
    return response?.handled === true;
  }

  #setPhase(phase, current = null, nextAt = null) {
    Object.assign(this.#campaign, { phase, current, nextAt });
  }

  #save() {
    return this.#state.saveCampaign(this.#campaign);
  }

  #report(text, { quiet = false } = {}) {
    this.#ui.setStatus(text);
    if (!quiet) log(text);
  }
}
