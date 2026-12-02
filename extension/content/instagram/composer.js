import { Timing } from "../core/config.js";
import { sleep } from "../core/runtime.js";
import { normalize, waitFor } from "../core/utils.js";
import {
  findClickableByLabel,
  findClickableByText,
  isInThreadPane,
  isOwnElement,
  isVisible,
  mainArea,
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
const REMOVE_BUTTON_SEARCH_DEPTH = 4;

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

/**
 * Previews of files attached to the message and not sent yet: a local (blob:) picture with a "remove" button
 * next to it. Sent pictures can be blob: too for a moment, but they have no such button.
 */
const attachmentPreviews = () =>
  [...mainArea().querySelectorAll(Thread.ATTACHMENT_PREVIEW)].filter(
    (el) => !isOwnElement(el) && isVisible(el) && isInThreadPane(el) && removeButtonOf(el),
  );

export const attachmentCount = () => attachmentPreviews().length;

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

/** Ways to attach a file, in order: the photo button's file input, pasting it, dropping it on the field. */
const ATTACH_METHODS = Object.freeze([
  [
    "file-input",
    (composer, file) => {
      const input = findAttachmentInput(composer);
      if (!input) return false;
      input.files = transferOf(file).files;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    },
  ],
  [
    "paste",
    (composer, file) => {
      composer.focus();
      composer.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: transferOf(file), bubbles: true, cancelable: true }),
      );
      return true;
    },
  ],
  [
    "drop",
    (composer, file) => {
      const data = transferOf(file);
      for (const type of ["dragenter", "dragover", "drop"]) {
        composer.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
      }
      return true;
    },
  ],
]);

/**
 * Attaches `file` to the message in the open conversation.
 * Attached means a preview appeared, or the send button appeared next to the (empty) field.
 * @returns {Promise<string|null>} the method that worked, or null when none did
 */
export async function attachFile(composer, file) {
  const previewsBefore = attachmentCount();
  const sendShownBefore = hasSendButton(composer);
  const attached = () => {
    const field = findComposer() ?? composer;
    return attachmentCount() > previewsBefore || (!sendShownBefore && hasSendButton(field));
  };
  for (const [method, attach] of ATTACH_METHODS) {
    if (!attach(findComposer() ?? composer, file)) continue;
    if (await waitFor(attached, { timeout: Timing.ATTACH_TIMEOUT_MS, interval: 200 })) return method;
  }
  return null;
}

/** The "remove" button drawn next to an attachment preview (only there: never a button elsewhere on the page). */
function removeButtonOf(preview) {
  for (const scope of scopesAround(preview, REMOVE_BUTTON_SEARCH_DEPTH)) {
    const button = findClickableByLabel(Thread.ATTACHMENT_REMOVE_LABEL, scope);
    if (button) return button;
  }
  return null;
}

/** Takes attached files out of the message, so a failed send does not leave them for the next one. */
export async function removeAttachments() {
  for (let attempt = 0; attempt < REMOVE_ATTACHMENT_ATTEMPTS; attempt++) {
    const button = attachmentPreviews().map(removeButtonOf).find(Boolean);
    if (!button) return;
    simulateClick(button);
    await sleep(300);
  }
}
