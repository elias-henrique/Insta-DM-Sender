import { Limits, StorageKey } from "./config.js";

const entries = restoreEntries();

function restoreEntries() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(StorageKey.LOGS) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function stringify(part) {
  if (part instanceof Error) return part.message;
  return typeof part === "string" ? part : JSON.stringify(part);
}

/** Logs to the console and to a per-tab history that survives page reloads. */
export function log(...parts) {
  entries.push(`${new Date().toLocaleTimeString()} ${parts.map(stringify).join(" ")}`);
  if (entries.length > Limits.LOG_ENTRIES) entries.splice(0, entries.length - Limits.LOG_ENTRIES);
  try {
    sessionStorage.setItem(StorageKey.LOGS, JSON.stringify(entries));
  } catch {
    // storage full or blocked: the console still has it
  }
  console.log("[IGDS]", ...parts);
}

/** Text the user can paste when reporting a problem. */
export const getLogReport = () => [location.href, ...entries].join("\n");
