/** CSV reading: encoding, delimiter detection (Excel in pt-BR saves with ";") and quoted fields. */

/** UTF-8 when valid, otherwise Windows-1252 (what Excel uses for "CSV" on Windows). */
export function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const [best] = [";", ",", "\t"]
    .map((delimiter) => ({ delimiter, count: firstLine.split(delimiter).length - 1 }))
    .sort((a, b) => b.count - a.count);
  return best.count > 0 ? best.delimiter : ",";
}

/**
 * RFC 4180 parser (quotes, escaped quotes, line breaks inside quotes).
 * @returns {string[][]} non-empty rows
 */
export function parseCsv(text, delimiter = detectDelimiter(text)) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

const csvCell = (value) => {
  const text = String(value ?? "");
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Builds a CSV that Excel in pt-BR opens correctly (";" and a UTF-8 BOM). */
export const toCsv = (rows) => `﻿${rows.map((cells) => cells.map(csvCell).join(";")).join("\r\n")}\r\n`;
