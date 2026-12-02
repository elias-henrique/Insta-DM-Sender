import { Timing } from "../core/config.js";
import { sleep } from "../core/runtime.js";
import { normalize, waitFor } from "../core/utils.js";
import {
  findClickableByLabel,
  findClickableByText,
  isOwnElement,
  isVisible,
  pressKey,
  setInputValue,
  simulateClick,
} from "./dom.js";
import { DIALOG_SELECTOR, Thread } from "./selectors.js";

const SNIPPET_LENGTH = 40;
/** Rich editors may render emojis as images, so the typed text can look a bit shorter. */
const MIN_LENGTH_RATIO = 0.6;
const SEND_BUTTON_SEARCH_DEPTH = 6;
/** How far up from the message field to look for the photo button's file input. */
const ATTACHMENT_SEARCH_DEPTH = 10;
const REMOVE_ATTACHMENT_ATTEMPTS = 5;
const REMOVE_BUTTON_SEARCH_DEPTH = 3;
/** Wait after an attachment shows up, to see whether the page added it twice. */
const ATTACH_SETTLE_MS = 800;

const isTextField = (el) => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

/** First characters of a message, whitespace-normalized: used to find it on the page. */
export const snippetOf = (text) => normalize(text).slice(0, SNIPPET_LENGTH);

/** The message field of the open conversation. */
export function findComposer() {
  const candidates = [...document.querySelectorAll(Thread.COMPOSER)].filter(
    (el) => !isOwnElement(el) && isVisible(el) && !el.closest(DIALOG_SELECTOR),
  );
  const labelled = candidates.filter((el) =>
    Thread.COMPOSER_LABEL.test(
      el.getAttribute("aria-label") || el.getAttribute("aria-placeholder") || el.getAttribute("placeholder") || "",
    ),
  );
  return (labelled.length ? labelled : candidates).at(-1) ?? null;
}

export const composerText = (el) => (isTextField(el) ? el.value : el.innerText) ?? "";

export const isComposerEmpty = (el) => !el.isConnected || normalize(composerText(el)) === "";

function holds(el, text) {
  const current = normalize(composerText(el));
  const expected = normalize(text);
  return current.includes(snippetOf(text)) && current.length >= expected.length * MIN_LENGTH_RATIO;
}

function selectContents(el) {
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaretAtEnd(el) {
  selectContents(el);
  window.getSelection().collapseToEnd();
}

export async function clearComposer(el) {
  if (isComposerEmpty(el)) return;
  if (isTextField(el)) {
    setInputValue(el, "");
    return;
  }
  selectContents(el);
  document.execCommand("delete");
  await waitFor(() => isComposerEmpty(el), { timeout: 1500, interval: 100 });
}

/** Rich editors (Lexical, Draft) handle paste events and keep line breaks. */
function pasteText(el, text) {
  const data = new DataTransfer();
  data.setData("text/plain", text);
  el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
}

/** Fallback: types line by line through the editing commands (they fire the input events editors expect). */
function typeText(text) {
  text.split("\n").forEach((line, index) => {
    if (index > 0 && !document.execCommand("insertLineBreak")) document.execCommand("insertParagraph");
    if (line) document.execCommand("insertText", false, line);
  });
}

/**
 * Writes `text` into the message field, replacing whatever was there.
 * @returns {Promise<boolean>} true when the field holds the message
 */
export async function writeMessage(el, text) {
  await clearComposer(el);
  if (isTextField(el)) {
    el.focus();
    setInputValue(el, text);
    return holds(el, text);
  }

  placeCaretAtEnd(el);
  pasteText(el, text);
  if (await waitFor(() => holds(el, text), { timeout: 1500, interval: 100 })) return true;

  await clearComposer(el);
  placeCaretAtEnd(el);
  typeText(text);
  return Boolean(await waitFor(() => holds(el, text), { timeout: 1500, interval: 100 }));
}

/** The "Enviar"/"Send" button next to the message field. */
function findSendButton(composer) {
  let scope = composer.parentElement;
  for (let depth = 0; scope && depth < SEND_BUTTON_SEARCH_DEPTH; depth++, scope = scope.parentElement) {
    const button = findClickableByText(Thread.SEND_BUTTON, scope) ?? findClickableByLabel(Thread.SEND_BUTTON, scope);
    if (button && !button.contains(composer)) return button;
  }
  return null;
}

/** Sends what is in the message field: the send button when there is one, Enter otherwise. */
export async function submitMessage(composer) {
  const button = findSendButton(composer);
  if (button) {
    simulateClick(button);
    return;
  }
  composer.focus();
  await sleep(100);
  pressKey(composer, "Enter", 13);
}

export const hasSendButton = (composer) => Boolean(findSendButton(composer));

// ───────────────────────────── attachments ─────────────────────────────

/** The box around the message field, with its attachment tray: its ancestors up to this height (px). */
const COMPOSER_AREA_MAX_HEIGHT = 280;
/** Thumbnails are at least this big (px); icons drawn as images are smaller. */
const THUMBNAIL_MIN_SIZE = 24;

/**
 * The box around the message field (with the tray of attached files), not the conversation above it:
 * the outermost ancestor of the field that is still short.
 */
export function composerArea(composer) {
  let area = composer;
  for (let el = composer.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.getBoundingClientRect().height > COMPOSER_AREA_MAX_HEIGHT) break;
    area = el;
  }
  return area;
}

/** Thumbnails of the files attached to the message (outside the text itself), outermost only. */
function attachmentThumbnails(composer) {
  const found = [...composerArea(composer).querySelectorAll(Thread.ATTACHMENT_THUMBNAIL)].filter((el) => {
    if (isOwnElement(el) || composer.contains(el)) return false;
    const { width, height } = el.getBoundingClientRect();
    return width >= THUMBNAIL_MIN_SIZE && height >= THUMBNAIL_MIN_SIZE;
  });
  return found.filter((el) => !found.some((other) => other !== el && other.contains(el)));
}

/** How many files are attached to the message. */
export const attachmentCount = (composer) => attachmentThumbnails(findComposer() ?? composer).length;

/** Each ancestor of `el`, nearest first, up to `depth` levels. */
function* scopesAround(el, depth) {
  let scope = el.parentElement;
  for (let level = 0; scope && level < depth; level++, scope = scope.parentElement) yield scope;
}

/** The file input behind the photo button of the message field. */
function findAttachmentInput(composer) {
  const takesImages = (input) =>
    !isOwnElement(input) && !input.disabled && (!input.accept || Thread.ATTACHMENT_ACCEPT.test(input.accept));
  for (const scope of scopesAround(composer, ATTACHMENT_SEARCH_DEPTH)) {
    const input = [...scope.querySelectorAll(Thread.ATTACHMENT_INPUT)].find(takesImages);
    if (input) return input;
  }
  return null;
}

const transferOf = (file) => {
  const data = new DataTransfer();
  data.items.add(file);
  return data;
};

/**
 * Attaches `file` to the message, once: through the photo button's file input or, when there is none, by
 * pasting it into the field. Never both: a second way could add a second copy when the first one worked late.
 * Attached means a new thumbnail showed up, or the send button appeared next to the (empty) field.
 * @returns {Promise<{ method: string, added: number, sendShownBefore: boolean }|null>} null when nothing showed up
 *   in time; added: new thumbnails (0 when only the send button showed it)
 */
export async function attachFile(composer, file) {
  const field = () => findComposer() ?? composer;
  const before = attachmentCount(composer);
  const sendShownBefore = hasSendButton(composer);

  const input = findAttachmentInput(composer);
  let method;
  if (input) {
    method = "file-input";
    input.files = transferOf(file).files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  } else {
    method = "paste";
    composer.focus();
    const paste = new ClipboardEvent("paste", { clipboardData: transferOf(file), bubbles: true, cancelable: true });
    composer.dispatchEvent(paste);
  }

  const attached = () => attachmentCount(composer) > before || (!sendShownBefore && hasSendButton(field()));
  if (!(await waitFor(attached, { timeout: Timing.ATTACH_TIMEOUT_MS, interval: 200 }))) return null;
  await sleep(ATTACH_SETTLE_MS); // a second copy, if the page added one, shows up now
  return { method, added: attachmentCount(composer) - before, sendShownBefore };
}

/** The "remove" button drawn on (or next to) a thumbnail, and only there: never a button elsewhere on the page. */
function removeButtonOf(thumbnail) {
  for (const scope of scopesAround(thumbnail, REMOVE_BUTTON_SEARCH_DEPTH)) {
    const button = findClickableByLabel(Thread.ATTACHMENT_REMOVE_LABEL, scope);
    if (button) return button;
  }
  return null;
}

/**
 * Takes every attached file out of the message.
 * @returns {Promise<boolean>} true when none is left
 */
export async function removeAttachments(composer) {
  for (let attempt = 0; attempt < REMOVE_ATTACHMENT_ATTEMPTS; attempt++) {
    const thumbnails = attachmentThumbnails(findComposer() ?? composer);
    if (!thumbnails.length) return true;
    const button = thumbnails.map(removeButtonOf).find(Boolean);
    if (!button) return false;
    simulateClick(button);
    await waitFor(() => attachmentCount(composer) < thumbnails.length, { timeout: 1500, interval: 100 });
  }
  return attachmentCount(composer) === 0;
}

/** What the message box holds, for the log when an image goes wrong. */
export function describeComposerArea(composer) {
  const field = findComposer() ?? composer;
  const area = composerArea(field);
  const thumbnails = attachmentThumbnails(field).map((el) => {
    const { width, height } = el.getBoundingClientRect();
    const source = el.currentSrc || el.getAttribute("src") || el.style?.backgroundImage || "";
    const label = removeButtonOf(el)?.getAttribute("aria-label") ?? "sem botão de remover";
    return `${el.tagName.toLowerCase()} ${Math.round(width)}×${Math.round(height)} ${source.slice(0, 12)} (${label})`;
  });
  const labels = [...area.querySelectorAll("[aria-label]")]
    .filter((el) => !isOwnElement(el) && isVisible(el))
    .map((el) => normalize(el.getAttribute("aria-label")).slice(0, 30));
  return (
    `caixa ${area.tagName.toLowerCase()} ${Math.round(area.getBoundingClientRect().height)}px; ` +
    `miniaturas: ${thumbnails.join(" | ") || "nenhuma"}; rótulos: ${[...new Set(labels)].join(" | ") || "nenhum"}; ` +
    `botão enviar: ${hasSendButton(field) ? "sim" : "não"}`
  );
}
