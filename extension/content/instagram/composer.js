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
