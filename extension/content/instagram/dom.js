import { ROOT_ELEMENT_ID } from "../core/config.js";
import { normalize } from "../core/utils.js";
import { CLICKABLE_SELECTOR, DIALOG_SELECTOR, Layout, Text, TEXT_CANDIDATE_SELECTOR } from "./selectors.js";

const CLICK_SEQUENCE = ["pointerover", "mouseover", "pointerdown", "mousedown", "pointerup", "mouseup"];

export const isVisible = (el) => {
  const { width, height } = el.getBoundingClientRect();
  return width > 0 && height > 0;
};

/** True for our own UI (the Shadow DOM host), which must never be touched by the automation. */
export const isOwnElement = (el) => Boolean(el.closest(`#${ROOT_ELEMENT_ID}`));

/** True for elements in the conversation pane (right of the inbox list). */
export const isInThreadPane = (el) =>
  el.getBoundingClientRect().left >= window.innerWidth * Layout.THREAD_MIN_LEFT_RATIO;

export const visibleDialogs = () =>
  [...document.querySelectorAll(DIALOG_SELECTOR)].filter((el) => !isOwnElement(el) && isVisible(el));

/** The page area with the inbox and the open conversation. */
export const mainArea = () => document.querySelector('[role="main"]') ?? document.querySelector("main") ?? document.body;

const centerOf = (el) => {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

function dispatchPointerEvent(el, type, { x, y }) {
  const init = {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX: x,
    clientY: y,
    pointerId: 1,
    isPrimary: true,
    button: 0,
  };
  el.dispatchEvent(type.startsWith("pointer") ? new PointerEvent(type, init) : new MouseEvent(type, init));
}

/** Clicks like a user would: pointer and mouse events first (React listens to them), then click(). */
export function simulateClick(el, point = centerOf(el)) {
  for (const type of CLICK_SEQUENCE) dispatchPointerEvent(el, type, point);
  el.click();
}

export function pressKey(target, key, keyCode) {
  for (const type of ["keydown", "keyup"]) {
    target.dispatchEvent(new KeyboardEvent(type, { key, code: key, keyCode, which: keyCode, bubbles: true, cancelable: true }));
  }
}

export const pressEscape = () => pressKey(document.activeElement || document.body, "Escape", 27);

/** Sets the value of a React-controlled input and lets React know. */
export function setInputValue(input, value) {
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * Finds the innermost visible element whose whole text matches `pattern`.
 * @param {RegExp} pattern tested against normalized text
 */
export function findElementByText(pattern, { root = document, maxLength = Text.MAX_NOTICE_LENGTH, where = null } = {}) {
  const matches = [...root.querySelectorAll(TEXT_CANDIDATE_SELECTOR)].filter((el) => {
    if (isOwnElement(el) || !isVisible(el)) return false;
    const text = normalize(el.innerText);
    return text.length > 0 && text.length <= maxLength && pattern.test(text) && (!where || where(el));
  });
  return matches.find((el) => !matches.some((other) => other !== el && el.contains(other))) ?? null;
}

/** Like {@link findElementByText} for short labels, returning the clickable ancestor. */
export function findClickableByText(pattern, root = document) {
  const label = findElementByText(pattern, { root, maxLength: Text.MAX_LABEL_LENGTH });
  return label ? label.closest(CLICKABLE_SELECTOR) || label : null;
}

/** Finds a visible element whose aria-label matches and returns its clickable ancestor. */
export function findClickableByLabel(pattern, root = document) {
  const labelled = [...root.querySelectorAll("[aria-label]")].find(
    (el) => !isOwnElement(el) && isVisible(el) && pattern.test(normalize(el.getAttribute("aria-label"))),
  );
  return labelled ? labelled.closest(CLICKABLE_SELECTOR) || labelled : null;
}
