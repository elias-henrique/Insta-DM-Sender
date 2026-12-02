import { Timing } from "../core/config.js";
import { log } from "../core/logger.js";
import { sleep } from "../core/runtime.js";
import { escapeRegExp, normalize, waitFor } from "../core/utils.js";
import {
  attachFile,
  attachmentCount,
  clearComposer,
  composerArea,
  composerText,
  describeComposerArea,
  findComposer,
  hasSendButton,
  isComposerEmpty,
  removeAttachments,
  snippetOf,
  submitMessage,
  writeMessage,
} from "./composer.js";
import {
  findClickableByLabel,
  findClickableByText,
  findElementByText,
  isInThreadPane,
  isOwnElement,
  isVisible,
  mainArea,
  pressEscape,
  setInputValue,
  simulateClick,
  visibleDialogs,
} from "./dom.js";
import {
  ALERT_SELECTOR,
  CLICKABLE_SELECTOR,
  DIRECT_LINK_SELECTOR,
  DIRECT_PATH,
  NewMessage,
  RATE_LIMIT_TEXT,
  Thread,
  THREAD_PATH,
} from "./selectors.js";

/** How long a search result must stay in place before it is clicked: the list may be drawn more than once. */
const SEARCH_SETTLE_MS = 600;
/** How long a search result that went away (the list was loading again) gets to come back. */
const SEARCH_RESULT_TIMEOUT_MS = 10_000;
/** How long the "New message" window gets to open after each click on its button. */
const NEW_MESSAGE_TIMEOUT_MS = 5_000;
/** The Direct page is drawn before it answers clicks. */
const DIRECT_SETTLE_MS = 1_000;
/** After the image shows in the conversation, how long it must stay there (a request drops it). */
const IMAGE_STAY_MS = 2_500;
const IMAGE_NOT_DELIVERED = "a imagem não apareceu na conversa (quem não te segue só recebe texto até aceitar sua mensagem)";

export const SendErrorCode = Object.freeze({
  /** No profile with this username: never retried. */
  NOT_FOUND: "not-found",
  /** The profile does not accept your messages: never retried. */
  CANNOT_MESSAGE: "cannot-message",
  /** Instagram showed a limit warning: the campaign pauses. */
  RATE_LIMITED: "rate-limited",
  /** The image could not be attached: may be retried, and the campaign pauses when it keeps happening. */
  ATTACH_FAILED: "attach-failed",
  /** Anything else; may be retried if nothing was sent yet. */
  FAILED: "failed",
});

export class SendError extends Error {
  /**
   * @param {string} code one of SendErrorCode
   * @param {string} message shown to the user (pt-BR)
   * @param {{ afterSubmit?: boolean }} details afterSubmit: the message may have gone out, so never retry
   */
  constructor(code, message, { afterSubmit = false } = {}) {
    super(message);
    this.code = code;
    this.afterSubmit = afterSubmit;
  }

  /** Errors that retrying cannot fix (or that could send the message twice). */
  get final() {
    return this.afterSubmit || this.code === SendErrorCode.NOT_FOUND || this.code === SendErrorCode.CANNOT_MESSAGE;
  }
}

export const isOnDirect = () => DIRECT_PATH.test(location.pathname);
const isThreadOpen = () => THREAD_PATH.test(location.pathname);

/** Goes to the Direct inbox through the page's own link (no reload). Returns false if it could not. */
export async function goToDirect() {
  if (isOnDirect()) return true;
  const link = [...document.querySelectorAll(DIRECT_LINK_SELECTOR)].find((el) => !isOwnElement(el) && isVisible(el));
  if (!link) return false;
  simulateClick(link);
  if (!(await waitFor(isOnDirect, { timeout: 8000 }))) return false;
  // The address changes before the page is drawn: a click right away would be lost.
  await waitFor(isDirectReady, { timeout: Timing.DIRECT_READY_TIMEOUT_MS, interval: 300 });
  await sleep(DIRECT_SETTLE_MS);
  return true;
}

/** The pencil icon that opens the "New message" dialog (or the button of an empty inbox). */
export function findNewMessageButton() {
  const button = findClickableByLabel(NewMessage.LABEL);
  if (button) return button;
  return location.pathname.startsWith("/direct/inbox") ? findClickableByText(NewMessage.EMPTY_INBOX_BUTTON) : null;
}

/** True when the Direct page has loaded enough to start a conversation. */
export const isDirectReady = () => isOnDirect() && Boolean(findNewMessageButton());

/** Instagram's own limit warnings ("Tente novamente mais tarde", "Ação bloqueada"…). */
export function isRateLimited() {
  return [...document.querySelectorAll(ALERT_SELECTOR)].some(
    (el) => !isOwnElement(el) && isVisible(el) && RATE_LIMIT_TEXT.test(normalize(el.innerText)),
  );
}

function throwIfRateLimited(afterSubmit = false) {
  if (isRateLimited()) {
    throw new SendError(SendErrorCode.RATE_LIMITED, "o Instagram mostrou um aviso de limite", { afterSubmit });
  }
}

/** Closes dialogs left open by Instagram (or by a failed attempt). */
export async function dismissDialogs() {
  for (let attempt = 0; attempt < 3 && visibleDialogs().length; attempt++) {
    const close = findClickableByLabel(NewMessage.CLOSE_LABEL, visibleDialogs().at(-1));
    if (close && attempt > 0) simulateClick(close);
    else pressEscape();
    await waitFor(() => visibleDialogs().length === 0, { timeout: 1500 });
  }
}

function searchDialog() {
  for (const dialog of visibleDialogs()) {
    const input = [...dialog.querySelectorAll(NewMessage.SEARCH_INPUT)].find(isVisible);
    if (input) return { dialog, input };
  }
  return null;
}

/** The search result whose username is exactly `username` (its clickable row). */
function findSearchResult(dialog, username) {
  // "ana.souza" or "ana.souza · Segue você": the username itself must match exactly
  const exact = new RegExp(`^@?${escapeRegExp(username)}(?:\\s*[·•|].*)?$`);
  const label = findElementByText(exact, { root: dialog, maxLength: 80 });
  if (!label) return null;
  return label.closest('[role="button"], [role="option"], [role="checkbox"], [role="listitem"], label') ?? label;
}

/** False when the element (or something around it) is marked as disabled. */
const isEnabled = (el) => !el.closest('[aria-disabled="true"], [disabled], [inert]');

const findChatButton = (dialog) => findClickableByText(NewMessage.CHAT_BUTTON, dialog);

function enabledChatButton(dialog) {
  const button = findChatButton(dialog);
  return button && isEnabled(button) ? button : null;
}

/** true or false from the result's checkbox (or aria state); null when the result shows no marker. */
function isPicked(row) {
  if (row.matches(NewMessage.SELECTED) || row.querySelector(NewMessage.SELECTED)) return true;
  const marked = row.matches(NewMessage.SELECTION_TOGGLE) || row.querySelector(NewMessage.SELECTION_TOGGLE);
  return marked || row.hasAttribute("aria-checked") || row.hasAttribute("aria-selected") ? false : null;
}

/** What the "New message" window shows, for the log when picking a profile fails. */
function describeSearch(dialog, username) {
  const buttons = [...dialog.querySelectorAll(CLICKABLE_SELECTOR)]
    .filter((el) => isVisible(el) && !el.querySelector(CLICKABLE_SELECTOR))
    .map((el) => {
      const text = normalize(el.getAttribute("aria-label") || el.innerText).slice(0, 30);
      return text && `${text}${isEnabled(el) ? "" : " (desativado)"}`;
    })
    .filter(Boolean);
  const row = findSearchResult(dialog, username);
  const result = row
    ? `${row.tagName.toLowerCase()}[role=${row.getAttribute("role") ?? "-"}], marcado: ${isPicked(row) ?? "sem marcador"}`
    : "sumiu";
  return `botões: ${[...new Set(buttons)].slice(0, 15).join(" | ") || "nenhum"}; resultado: ${result}`;
}

/**
 * The result for `username` once the list stops changing. Instagram may draw the results, replace them with a
 * loading line and draw them again: a row is only trusted after it stayed in place for a moment.
 * @returns {Promise<HTMLElement|null>} null when the result did not come back
 */
function settledSearchResult(dialog, username) {
  let row = null;
  let since = 0;
  const settled = () => {
    const current = findSearchResult(dialog, username);
    if (current !== row) {
      row = current;
      since = Date.now();
    }
    return row && Date.now() - since >= SEARCH_SETTLE_MS ? row : null;
  };
  return waitFor(settled, { timeout: SEARCH_RESULT_TIMEOUT_MS, interval: 150 });
}

/**
 * Picks `username` among the search results.
 * @returns {Promise<HTMLElement|null>} the enabled chat button, or null when Instagram opened the conversation by itself
 * @throws {SendError} when the profile could not be picked
 */
async function pickSearchResult(dialog, username) {
  const closed = () => !dialog.isConnected || !isVisible(dialog);
  const ready = () => (closed() ? "opened" : enabledChatButton(dialog));
  const chatButton = (value) => (value === "opened" ? null : value);

  const first = await settledSearchResult(dialog, username);
  if (!first) {
    log("busca de", `@${username}:`, describeSearch(dialog, username));
    throw new SendError(SendErrorCode.FAILED, "o perfil sumiu da busca");
  }
  simulateClick(first);
  const picked = await waitFor(ready, { timeout: 4000 });
  if (picked) return chatButton(picked);

  // The click did not take: the row was drawn again, or only its checkbox picks it.
  const row = findSearchResult(dialog, username);
  const state = row && isPicked(row);
  if (row && (state === false || (state === null && !first.isConnected))) {
    const toggle = row.matches(NewMessage.SELECTION_TOGGLE) ? row : row.querySelector(NewMessage.SELECTION_TOGGLE);
    simulateClick(toggle ?? row);
    const retried = await waitFor(ready, { timeout: 4000 });
    if (retried) return chatButton(retried);
  }

  log("busca de", `@${username}:`, describeSearch(dialog, username));
  const button = findChatButton(dialog);
  const reason = !button
    ? "não achei o botão “Conversa”"
    : isPicked(row ?? first) === false
      ? "o perfil não ficou marcado"
      : "o botão “Conversa” continuou desativado";
  await dismissDialogs();
  throw new SendError(SendErrorCode.FAILED, `não consegui selecionar o perfil na busca: ${reason}`);
}

/** True when the open conversation is with `username`: a link to the profile or the @ in the conversation pane. */
function threadIsWith(username) {
  const profileLink = [...mainArea().querySelectorAll(`a[href="/${username}/" i], a[href="/${username}" i]`)].find(
    (el) => !isOwnElement(el) && isVisible(el) && isInThreadPane(el),
  );
  if (profileLink) return true;
  const exact = new RegExp(`^@?${escapeRegExp(username)}$`);
  return Boolean(findElementByText(exact, { root: mainArea(), maxLength: 40, where: isInThreadPane }));
}

/** What the page showed when the "New message" window did not open, for the log. */
function describeNewMessage(button) {
  const label = normalize(button.getAttribute("aria-label") || button.innerText).slice(0, 30) || "sem rótulo";
  const dialogs = visibleDialogs().map((dialog) => normalize(dialog.innerText).slice(0, 40) || "vazia");
  return (
    `botão: ${label}${button.isConnected ? "" : " (saiu da página)"}; ` +
    `janelas: ${dialogs.join(" | ") || "nenhuma"}; endereço: ${location.pathname}`
  );
}

/** Opens (or creates) the conversation with `username` through the "New message" dialog. */
async function openConversation(username) {
  await dismissDialogs();
  const newMessage = await waitFor(findNewMessageButton, { timeout: 8000 });
  if (!newMessage) throw new SendError(SendErrorCode.FAILED, "botão “Nova mensagem” não encontrado");
  simulateClick(newMessage);

  let search = await waitFor(searchDialog, { timeout: NEW_MESSAGE_TIMEOUT_MS });
  if (!search && !visibleDialogs().length) {
    // The click came while the page was still loading: once more.
    const again = findNewMessageButton();
    if (again) simulateClick(again);
  }
  search ??= await waitFor(searchDialog, { timeout: NEW_MESSAGE_TIMEOUT_MS });
  if (!search) {
    log("a janela “Nova mensagem” não abriu:", describeNewMessage(newMessage));
    throw new SendError(SendErrorCode.FAILED, "a janela “Nova mensagem” não abriu");
  }
  search.input.focus();
  setInputValue(search.input, username);

  const row = await waitFor(() => findSearchResult(search.dialog, username), { timeout: 10_000, interval: 300 });
  if (!row) {
    const notFound = findElementByText(NewMessage.NO_RESULTS, { root: search.dialog });
    await dismissDialogs();
    throw notFound
      ? new SendError(SendErrorCode.NOT_FOUND, "perfil não encontrado")
      : new SendError(SendErrorCode.FAILED, "a busca do Instagram não respondeu");
  }

  const chat = await pickSearchResult(search.dialog, username);
  if (chat) {
    simulateClick(chat);
    const closed = await waitFor(() => !search.dialog.isConnected || !isVisible(search.dialog), { timeout: 10_000 });
    if (!closed) {
      await dismissDialogs();
      throw new SendError(SendErrorCode.FAILED, "a conversa não abriu");
    }
  }
  await waitFor(isThreadOpen, { timeout: 6000 }); // a brand-new conversation may keep the old address for a moment
  await sleep(800);

  if (!(await waitFor(() => threadIsWith(username), { timeout: 6000 }))) {
    throw new SendError(SendErrorCode.FAILED, "não consegui confirmar que a conversa aberta é com este perfil");
  }
}

/** How many times `snippet` appears in the page (the conversation and the inbox preview). */
const countOnPage = (snippet) => normalize(mainArea().innerText).split(snippet).length - 1;

const hasSendFailure = () => Boolean(findElementByText(Thread.SEND_FAILED, { root: mainArea(), where: isInThreadPane }));

/** Pictures shown in the conversation (sent or received); avatars, icons and attachment thumbnails do not count. */
const countThreadPictures = () => {
  const field = findComposer();
  const box = field ? composerArea(field) : null;
  return [...mainArea().querySelectorAll("img")].filter((img) => {
    if (isOwnElement(img) || !isInThreadPane(img) || box?.contains(img)) return false;
    const { width, height } = img.getBoundingClientRect();
    return width >= Thread.PICTURE_MIN_SIZE && height >= Thread.PICTURE_MIN_SIZE / 2;
  }).length;
};

/**
 * Attaches the image to the (empty) message box, exactly once.
 * Instagram keeps what is attached in a conversation (from an earlier attempt, or by hand), so whatever is
 * already there is taken out first; when it cannot be, nothing is sent.
 * @returns {Promise<{ sendShownBefore: boolean }>} whether the send button showed before the image was attached
 * @throws {SendError} ATTACH_FAILED
 */
async function attachImage(composer, image) {
  if (attachmentCount(composer) > 0 && !(await removeAttachments(composer))) {
    log("anexos que ficaram na conversa:", describeComposerArea(composer));
    throw new SendError(SendErrorCode.ATTACH_FAILED, "a conversa já tinha anexos que não consegui tirar");
  }
  const result = await attachFile(composer, image);
  if (!result) {
    log("a imagem não apareceu no campo de mensagem:", describeComposerArea(composer));
    throw new SendError(SendErrorCode.ATTACH_FAILED, "não consegui anexar a imagem no campo de mensagem");
  }
  if (result.added > 1) {
    log("imagem anexada mais de uma vez:", describeComposerArea(composer));
    await removeAttachments(composer);
    throw new SendError(SendErrorCode.ATTACH_FAILED, "o Instagram anexou a imagem mais de uma vez");
  }
  log(`imagem anexada (${result.method}):`, describeComposerArea(composer));
  return result;
}

/**
 * Opens the conversation with `recipient.username` and sends the message: the image first (when there is one),
 * then the text, in one go.
 * @param {{ username: string }} recipient
 * @param {{ text?: string, image?: File|null }} message text: variables already replaced; at least one of the two
 * @returns {Promise<{ confirmed: boolean, imageMissing: boolean }>} confirmed: the message was seen in the
 *   conversation; imageMissing: the text went, the image did not
 * @throws {SendError}
 */
export async function sendDirectMessage({ username }, { text = "", image = null } = {}) {
  await openConversation(username);
  throwIfRateLimited();

  let composer = await waitFor(findComposer, { timeout: 8000 });
  if (!composer) {
    if (findElementByText(Thread.CANNOT_MESSAGE, { root: mainArea(), where: isInThreadPane })) {
      throw new SendError(SendErrorCode.CANNOT_MESSAGE, "este perfil não aceita mensagens suas");
    }
    throw new SendError(SendErrorCode.FAILED, "campo de mensagem não encontrado");
  }

  const snippet = text ? snippetOf(text) : "";
  await clearComposer(composer);
  const before = snippet ? countOnPage(snippet) : 0;
  const picturesBefore = countThreadPictures();
  const failedBefore = hasSendFailure();
  const field = () => findComposer() ?? composer;

  let sendShownBefore = false;
  if (image) {
    ({ sendShownBefore } = await attachImage(composer, image));
    composer = field(); // Instagram may draw the field again around the attachment
  }

  if (text && !(await writeMessage(composer, text))) {
    await clearComposer(composer);
    if (image) await removeAttachments(composer);
    throw new SendError(SendErrorCode.FAILED, "não consegui escrever a mensagem no campo de texto");
  }
  await sleep(400);
  await submitMessage(composer);

  // Sent: the text left the field and the attachment left the box (no thumbnail, and the send button it brought
  // is gone, unless the picture already shows in the conversation).
  const imageLeft = () =>
    attachmentCount(composer) === 0 &&
    (sendShownBefore || !hasSendButton(field()) || countThreadPictures() > picturesBefore);
  const left = await waitFor(() => isComposerEmpty(composer) && (!image || imageLeft()), {
    timeout: 10_000,
    interval: 250,
  });
  throwIfRateLimited(true);
  if (!left) {
    const stuck = composerText(composer);
    await clearComposer(composer);
    if (image) await removeAttachments(composer);
    const what = stuck.trim()
      ? `a mensagem não saiu do campo de texto (${stuck.length} caracteres)`
      : "a imagem não saiu do campo de mensagem";
    throw new SendError(SendErrorCode.FAILED, what, { afterSubmit: true });
  }

  const textSeen = Boolean(snippet) && Boolean(await waitFor(() => countOnPage(snippet) > before, { timeout: 6000, interval: 300 }));
  // The image shows up after its upload. Leaving the tray is not enough: Instagram drops the image of a message
  // request (someone who does not follow you gets text only), so it must show, and stay, in the conversation.
  const pictureShown = () => countThreadPictures() > picturesBefore;
  if (image) await waitFor(pictureShown, { timeout: Timing.IMAGE_DELIVERY_TIMEOUT_MS, interval: 500 });
  await sleep(image ? IMAGE_STAY_MS : 1000);
  throwIfRateLimited(true);
  if (!failedBefore && hasSendFailure()) {
    throw new SendError(SendErrorCode.FAILED, "o Instagram não conseguiu entregar a mensagem", { afterSubmit: true });
  }
  const imageMissing = Boolean(image) && !pictureShown();
  if (imageMissing) {
    log(
      `a imagem não apareceu na conversa com @${username}:`,
      `fotos na conversa: ${picturesBefore} → ${countThreadPictures()}; ${describeComposerArea(composer)}`,
    );
    if (!text) throw new SendError(SendErrorCode.FAILED, IMAGE_NOT_DELIVERED, { afterSubmit: true });
  }
  return { confirmed: text ? textSeen : !imageMissing, imageMissing };
}
