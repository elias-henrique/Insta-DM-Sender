import { sleep } from "./runtime.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const randomBetween = (min, max) => min + Math.random() * (max - min);

export const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** Lowercase, trimmed, single-spaced text: used to compare names and labels. */
export const normalize = (text) =>
  String(text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** "Usuário" → "Usuario" */
export const stripAccents = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

export const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 125 → "2:05", 3725 → "1:02:05" */
export function formatCountdown(totalSeconds) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** 5_400_000 → "1 h 30 min" */
export function formatDuration(ms) {
  if (ms < MINUTE) return `${Math.max(1, Math.round(ms / 1000))} s`;
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  const minutes = Math.round((ms % HOUR) / MINUTE);
  if (days) return hours ? `${days} d ${hours} h` : `${days} d`;
  if (hours) return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
  return `${minutes} min`;
}

export const formatNumber = (value) => Number(value ?? 0).toLocaleString("pt-BR");

/** 2_400_000 → "2,3 MB", 51_200 → "50 KB" */
export function formatBytes(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

export const formatDateTime = (timestamp) =>
  new Date(timestamp).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export const formatTime = (timestamp) =>
  new Date(timestamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** "agora", "há 5 min", "há 3 h", "há 2 dias" */
export function formatRelative(timestamp, now = Date.now()) {
  const elapsed = now - timestamp;
  if (elapsed < MINUTE) return "agora";
  if (elapsed < HOUR) return `há ${Math.floor(elapsed / MINUTE)} min`;
  if (elapsed < DAY) return `há ${Math.floor(elapsed / HOUR)} h`;
  const days = Math.floor(elapsed / DAY);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

export function debounce(fn, ms) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  /** Drops the pending call. */
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

/** Polls `predicate` until it returns something truthy (returned) or the timeout expires (null). */
export async function waitFor(predicate, { timeout = 5000, interval = 200 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = predicate();
    if (value) return value;
    await sleep(interval);
  }
  return predicate() || null;
}
