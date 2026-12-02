import { readZip } from "./zip.js";

const RELATIONSHIPS_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Elements by local name, whatever the namespace prefix. */
const byTag = (node, tag) => [...node.getElementsByTagNameNS("*", tag)];

function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("a planilha tem um XML inválido");
  return doc;
}

/** "AB12" → 27 (zero-based column index) */
function columnIndex(reference) {
  let index = 0;
  for (const char of reference.replace(/\d+$/, "").toUpperCase()) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

/** Resolves a relationship target ("worksheets/sheet1.xml", "/xl/…", "../…") against the xl/ folder. */
function resolveTarget(target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = ["xl"];
  for (const segment of target.split("/")) {
    if (segment === "..") parts.pop();
    else if (segment && segment !== ".") parts.push(segment);
  }
  return parts.join("/");
}

async function readSharedStrings(zip) {
  const xml = await zip.text("xl/sharedStrings.xml");
  if (!xml) return [];
  return byTag(parseXml(xml), "si").map((item) =>
    byTag(item, "t")
      .filter((t) => t.parentNode.localName !== "rPh") // phonetic hints are not part of the text
      .map((t) => t.textContent)
      .join(""),
  );
}

/** Worksheet paths in workbook order. */
async function sheetPaths(zip) {
  const [workbook, relationships] = await Promise.all([zip.text("xl/workbook.xml"), zip.text("xl/_rels/workbook.xml.rels")]);
  if (workbook && relationships) {
    const targets = new Map(
      byTag(parseXml(relationships), "Relationship").map((rel) => [rel.getAttribute("Id"), rel.getAttribute("Target")]),
    );
    const paths = byTag(parseXml(workbook), "sheet")
      .map((sheet) => targets.get(sheet.getAttributeNS(RELATIONSHIPS_NS, "id") ?? sheet.getAttribute("r:id")))
      .filter(Boolean)
      .map(resolveTarget)
      .filter((path) => zip.has(path));
    if (paths.length) return paths;
  }
  return zip.names.filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name)).sort();
}

function cellValue(cell, sharedStrings) {
  const type = cell.getAttribute("t");
  if (type === "inlineStr") return byTag(cell, "t").map((t) => t.textContent).join("");
  const value = byTag(cell, "v")[0]?.textContent ?? "";
  if (type === "s") return sharedStrings[Number(value)] ?? "";
  if (type === "b") return value === "1" ? "VERDADEIRO" : "FALSO";
  return value;
}

function readSheet(doc, sharedStrings) {
  return byTag(doc, "row").map((row) => {
    const cells = [];
    let next = 0;
    for (const cell of byTag(row, "c")) {
      const reference = cell.getAttribute("r");
      const index = reference ? columnIndex(reference) : next;
      cells[index] = cellValue(cell, sharedStrings);
      next = index + 1;
    }
    return Array.from(cells, (value) => value ?? "");
  });
}

/**
 * Reads every worksheet of an .xlsx file.
 * @param {ArrayBuffer} buffer
 * @returns {Promise<string[][][]>} one table (rows of cells) per worksheet
 */
export async function readXlsx(buffer) {
  const zip = await readZip(buffer);
  const sharedStrings = await readSharedStrings(zip);
  const tables = [];
  for (const path of await sheetPaths(zip)) {
    const xml = await zip.text(path);
    if (xml) tables.push(readSheet(parseXml(xml), sharedStrings));
  }
  return tables;
}
