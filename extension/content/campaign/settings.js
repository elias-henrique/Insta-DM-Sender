import { SendingRules } from "../core/config.js";
import { clamp } from "../core/utils.js";

/**
 * @typedef {Object} SendingSettings
 * @property {number} minDelayS   shortest wait between two messages
 * @property {number} maxDelayS   longest wait (each wait is random between the two)
 * @property {number} hourlyLimit messages in any 60-minute window
 * @property {number} dailyLimit  messages in any 24-hour window
 * @property {boolean} skipContacted leave out people already messaged by an earlier campaign
 */

/** Conservative defaults: Instagram does not publish its limits. */
export const DEFAULT_SETTINGS = Object.freeze({
  minDelayS: 60,
  maxDelayS: 120,
  hourlyLimit: 15,
  dailyLimit: 40,
  skipContacted: true,
});

const integer = (value, fallback) => {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : fallback;
};

/** Fills gaps with defaults and keeps every value inside {@link SendingRules}. @returns {SendingSettings} */
export function normalizeSettings(raw = {}) {
  const minDelayS = clamp(
    integer(raw.minDelayS, DEFAULT_SETTINGS.minDelayS),
    SendingRules.MIN_DELAY_S,
    SendingRules.MAX_DELAY_S,
  );
  return {
    minDelayS,
    maxDelayS: clamp(integer(raw.maxDelayS, DEFAULT_SETTINGS.maxDelayS), minDelayS, SendingRules.MAX_DELAY_S),
    hourlyLimit: clamp(
      integer(raw.hourlyLimit, DEFAULT_SETTINGS.hourlyLimit),
      SendingRules.MIN_HOURLY_LIMIT,
      SendingRules.MAX_HOURLY_LIMIT,
    ),
    dailyLimit: clamp(
      integer(raw.dailyLimit, DEFAULT_SETTINGS.dailyLimit),
      SendingRules.MIN_DAILY_LIMIT,
      SendingRules.MAX_DAILY_LIMIT,
    ),
    skipContacted: typeof raw.skipContacted === "boolean" ? raw.skipContacted : DEFAULT_SETTINGS.skipContacted,
  };
}
