import { SendingRules } from "../core/config.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const LimitReason = Object.freeze({ HOURLY: "hourly", DAILY: "daily" });

/** Send timestamps of the last 24 hours, oldest first. */
export const recentSends = (sendLog, now = Date.now()) =>
  (sendLog ?? []).filter((time) => time > now - DAY).sort((a, b) => a - b);

/**
 * How long to wait before the next message so that neither the hourly nor the daily limit is passed.
 * @param {number[]} sendLog timestamps of sent messages
 * @param {{ hourlyLimit: number, dailyLimit: number }} settings
 * @returns {{ waitMs: number, reason: string|null }}
 */
export function limitWait(sendLog, { hourlyLimit, dailyLimit }, now = Date.now()) {
  const lastDay = recentSends(sendLog, now);
  const lastHour = lastDay.filter((time) => time > now - HOUR);
  let waitMs = 0;
  let reason = null;
  if (lastDay.length >= dailyLimit) {
    waitMs = lastDay[lastDay.length - dailyLimit] + DAY - now;
    reason = LimitReason.DAILY;
  }
  if (lastHour.length >= hourlyLimit) {
    const hourlyWait = lastHour[lastHour.length - hourlyLimit] + HOUR - now;
    if (hourlyWait > waitMs) {
      waitMs = hourlyWait;
      reason = LimitReason.HOURLY;
    }
  }
  return waitMs > 0 ? { waitMs, reason } : { waitMs: 0, reason: null };
}

/**
 * Estimated time to message `count` people with these settings, limits included.
 * @returns {number} milliseconds
 */
export function estimateDuration(count, settings, sendLog, now = Date.now()) {
  const averageDelay = ((settings.minDelayS + settings.maxDelayS) / 2) * 1000;
  let sends = recentSends(sendLog, now);
  let time = now;
  for (let i = 0; i < count; i++) {
    sends = sends.filter((sentAt) => sentAt > time - DAY);
    time += limitWait(sends, settings, time).waitMs + SendingRules.ESTIMATED_SEND_MS;
    sends.push(time);
    if (i < count - 1) time += averageDelay;
  }
  return time - now;
}
