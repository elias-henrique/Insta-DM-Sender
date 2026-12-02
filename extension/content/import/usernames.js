/** Recognising Instagram usernames in whatever people put in spreadsheets. */

/** 1–30 chars of letters, digits, "." and "_"; no leading, trailing or doubled ".". */
const USERNAME = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{1,30}$/;

/** First path segments of instagram.com links that are not profiles. */
const RESERVED_PATHS = new Set([
  "p",
  "reel",
  "reels",
  "stories",
  "explore",
  "direct",
  "accounts",
  "tv",
  "about",
  "developer",
  "legal",
  "web",
  "emails",
  "challenge",
  "privacy",
  "help",
  "api",
  "static",
]);

const PROFILE_LINK = /(?:instagram\.com|instagr\.am)\/([^/?#\s]+)/i;
const DIRECT_LINK = /ig\.me\/m\/([^/?#\s]+)/i;

/** True when the value is written as a handle or a link (stronger evidence than a bare word). */
export const looksExplicit = (value) => /^\s*@/.test(String(value ?? "")) || PROFILE_LINK.test(String(value ?? ""));

/**
 * "@Ana.Souza", "https://www.instagram.com/ana.souza/?hl=pt" or "ana.souza" → "ana.souza".
 * @returns {string|null} null when the value cannot be a username
 */
export function parseUsername(value) {
  let text = String(value ?? "").trim();
  if (!text) return null;
  const link = text.match(PROFILE_LINK) ?? text.match(DIRECT_LINK);
  if (link) {
    text = link[1];
    if (RESERVED_PATHS.has(text.toLowerCase())) return null;
  }
  text = text.replace(/^@/, "").toLowerCase();
  return USERNAME.test(text) ? text : null;
}

/**
 * Splits free text (one per line, or separated by commas, semicolons or spaces) into usernames.
 * @returns {{ usernames: string[], invalid: string[], duplicates: number }}
 */
export function parseUsernameList(text) {
  const usernames = new Set();
  const invalid = [];
  let duplicates = 0;
  for (const token of String(text ?? "").split(/[\s,;]+/)) {
    if (!token) continue;
    const username = parseUsername(token);
    if (!username) invalid.push(token);
    else if (usernames.has(username)) duplicates++;
    else usernames.add(username);
  }
  return { usernames: [...usernames], invalid, duplicates };
}
