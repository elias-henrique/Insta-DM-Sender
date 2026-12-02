/** Central configuration: element ids, limits, sending rules and timings. */

export { INBOX_URL, StorageKey } from "../../shared/constants.js";

export const ROOT_ELEMENT_ID = "igds-root";

export const Limits = Object.freeze({
  LOG_ENTRIES: 400,
  /** Attempts per recipient before it is marked as failed (only for errors that may be temporary). */
  TRIES_PER_RECIPIENT: 2,
  CONSECUTIVE_ERRORS_BEFORE_RELOAD: 3,
  /** Failed attempts in a row to attach the image before the campaign pauses (it would fail for everyone). */
  ATTACH_FAILURES_BEFORE_PAUSE: 2,
  MAX_RELOAD_BACKOFF_MINUTES: 30,
  /** A running campaign older than this is not resumed automatically after a reload. */
  RUN_MAX_AGE_MS: 48 * 60 * 60 * 1000,
  /** Instagram rejects direct messages longer than this. */
  MESSAGE_MAX_LENGTH: 1000,
  TEMPLATE_NAME_LENGTH: 60,
  /** Images bigger than this, or wider or taller than IMAGE_MAX_SIDE, are converted to JPEG before they are stored. */
  IMAGE_MAX_BYTES: 8 * 1024 * 1024,
  IMAGE_MAX_SIDE: 4096,
  /** Files bigger than this are not even opened. */
  IMAGE_INPUT_MAX_BYTES: 50 * 1024 * 1024,
  HISTORY_ENTRIES: 100,
  /** Rows rendered at once in long lists ("Mostrar mais" renders the next batch). */
  LIST_BATCH: 200,
});

/**
 * Bounds for the sending pace. Instagram does not publish its limits; these bounds keep
 * the pace close to what a person typing by hand could do.
 */
export const SendingRules = Object.freeze({
  MIN_DELAY_S: 30,
  MAX_DELAY_S: 900,
  MIN_HOURLY_LIMIT: 1,
  MAX_HOURLY_LIMIT: 30,
  MIN_DAILY_LIMIT: 1,
  MAX_DAILY_LIMIT: 120,
  /** After Instagram shows a limit warning, starting again within this period asks for confirmation. */
  BLOCK_COOLDOWN_MS: 24 * 60 * 60 * 1000,
  /** Rough time spent opening a conversation and typing, used for estimates. */
  ESTIMATED_SEND_MS: 20_000,
});

export const Timing = Object.freeze({
  RESUME_COUNTDOWN_S: 5,
  DIRECT_READY_TIMEOUT_MS: 30_000,
  /** Wait after a failed attempt before the next recipient. */
  AFTER_FAILURE_MS: 8_000,
  /** How long Instagram gets to show an attached image. */
  ATTACH_TIMEOUT_MS: 8_000,
  /** How long a sent image gets to show up in the conversation (it is uploaded first). */
  IMAGE_DELIVERY_TIMEOUT_MS: 20_000,
  /** Random pause between pages when loading followers/following. */
  LIST_PAGE_DELAY_MS: Object.freeze([1500, 3500]),
});
