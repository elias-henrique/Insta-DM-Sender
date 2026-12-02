import { normalize, stripAccents } from "../core/utils.js";
import { decodeText, parseCsv } from "./csv.js";
import { looksExplicit, parseUsername, parseUsernameList } from "./usernames.js";
import { readXlsx } from "./xlsx.js";

/** Header names (accents removed, lowercase) recognised as the username column. */
const USERNAME_HEADER =
  /^(@|user|username|user name|usuario|usuarios|nome de usuario|usuario do instagram|perfil|perfis|profile|instagram|insta|ig|handle|arroba|conta|account|login|link|links|url|link do perfil|perfil do instagram|seguidores|seguidor|seguindo|contatos|leads|lista)$/;
const NAME_HEADER = /^(nome|name|full name|fullname|full_name|nome completo|first name|primeiro nome|cliente|contato|contact)$/;

/** Rows inspected to guess the username column of a sheet without a header. */
const SAMPLE_ROWS = 200;
const MIN_COLUMN_SCORE = 0.5;
const INVALID_SAMPLES = 5;

/**
 * @typedef {{ username: string, fullName: string }} ImportedUser
 * @typedef {Object} ImportResult
 * @property {ImportedUser[]} users  unique, in file order
 * @property {number} duplicates     repeated usernames removed
 * @property {number} invalid        values that are not usernames
 * @property {string[]} invalidSamples
 * @property {boolean} columnFound   false when no sheet had a username column
 */

class ResultBuilder {
  #users = new Map();
  duplicates = 0;
  invalid = 0;
  invalidSamples = [];
  columnFound = false;

  add(raw, fullName = "") {
    const username = parseUsername(raw);
    if (!username) {
      this.invalid++;
      if (this.invalidSamples.length < INVALID_SAMPLES) this.invalidSamples.push(String(raw).trim());
      return;
    }
    const existing = this.#users.get(username);
    if (existing) {
      this.duplicates++;
      if (!existing.fullName && fullName) existing.fullName = fullName;
      return;
    }
    this.#users.set(username, { username, fullName: String(fullName ?? "").trim() });
  }

  /** @returns {ImportResult} */
  build() {
    return {
      users: [...this.#users.values()],
      duplicates: this.duplicates,
      invalid: this.invalid,
      invalidSamples: this.invalidSamples,
      columnFound: this.columnFound,
    };
  }
}

const headerKey = (cell) => stripAccents(normalize(cell)).replace(/[:*]/g, "").trim();

/** Average "looks like a username" score of a column: 2 for @handles and links, 1 for bare words with a letter. */
function columnScore(rows, column) {
  let points = 0;
  let filled = 0;
  for (const row of rows) {
    const value = String(row[column] ?? "").trim();
    if (!value) continue;
    filled++;
    const username = parseUsername(value);
    if (!username) continue;
    if (looksExplicit(value)) points += 2;
    else if (/[a-z]/.test(username)) points += 1;
  }
  return filled ? points / filled : 0;
}

/** Finds the username (and name) column and whether the first row is a header. */
function detectColumns(table) {
  const header = (table[0] ?? []).map(headerKey);
  const nameColumn = header.findIndex((cell) => NAME_HEADER.test(cell));
  const usernameColumn = header.findIndex((cell) => USERNAME_HEADER.test(cell));
  if (usernameColumn >= 0) return { usernameColumn, nameColumn, startRow: 1 };

  const sample = table.slice(0, SAMPLE_ROWS);
  const width = Math.max(0, ...sample.map((row) => row.length));
  let best = -1;
  let bestScore = MIN_COLUMN_SCORE;
  for (let column = 0; column < width; column++) {
    const score = columnScore(sample, column);
    if (score > bestScore) {
      best = column;
      bestScore = score;
    }
  }
  if (best < 0) return { usernameColumn: -1, nameColumn, startRow: 0 };

  // Without a known header, the first row is data unless it is plain text above a column of @handles/links.
  const first = table[0]?.[best];
  const restExplicit = sample.slice(1).filter((row) => looksExplicit(row[best])).length;
  const firstIsHeader =
    nameColumn >= 0 ||
    !parseUsername(first) ||
    (sample.length > 1 && !looksExplicit(first) && restExplicit >= (sample.length - 1) * 0.6);
  return { usernameColumn: best, nameColumn, startRow: firstIsHeader ? 1 : 0 };
}

/**
 * Extracts usernames from spreadsheet tables (one per sheet).
 * @param {string[][][]} tables
 * @returns {ImportResult}
 */
export function extractUsers(tables) {
  const result = new ResultBuilder();
  for (const table of tables) {
    if (!table.length) continue;
    const { usernameColumn, nameColumn, startRow } = detectColumns(table);
    if (usernameColumn < 0) continue;
    result.columnFound = true;
    for (const row of table.slice(startRow)) {
      const raw = String(row[usernameColumn] ?? "").trim();
      if (raw) result.add(raw, nameColumn >= 0 ? row[nameColumn] : "");
    }
  }
  return result.build();
}

/**
 * Reads a CSV, TXT or XLSX file chosen by the user.
 * @param {File} file
 * @returns {Promise<ImportResult>}
 */
export async function importFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) throw new Error("o formato .xls antigo não é suportado: salve como .xlsx ou .csv");
  const buffer = await file.arrayBuffer();
  if (name.endsWith(".xlsx")) return extractUsers(await readXlsx(buffer));
  if (name.endsWith(".csv") || name.endsWith(".txt") || file.type.startsWith("text/")) {
    return extractUsers([parseCsv(decodeText(buffer))]);
  }
  throw new Error("formato não suportado: use CSV ou XLSX");
}

/**
 * Reads usernames typed or pasted by the user.
 * @returns {ImportResult}
 */
export function importText(text) {
  const { usernames, invalid, duplicates } = parseUsernameList(text);
  return {
    users: usernames.map((username) => ({ username, fullName: "" })),
    duplicates,
    invalid: invalid.length,
    invalidSamples: invalid.slice(0, INVALID_SAMPLES),
    columnFound: usernames.length > 0,
  };
}
