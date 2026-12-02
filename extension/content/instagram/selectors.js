/**
 * Everything that depends on Instagram's markup or wording lives here,
 * so a layout change on their side means editing one file.
 *
 * Text patterns are matched against normalized (lowercase, single-spaced) text
 * and cover Portuguese, English and Spanish interfaces.
 */

export const DIRECT_PATH = /^\/direct(\/|$)/;
export const THREAD_PATH = /^\/direct\/t\/([^/]+)/;
export const DIRECT_LINK_SELECTOR = 'a[href^="/direct/"]';
export const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]';
export const ALERT_SELECTOR = `${DIALOG_SELECTOR}, [role="alert"]`;
export const CLICKABLE_SELECTOR =
  '[role="button"], button, [role="menuitem"], [role="option"], [role="checkbox"], [role="link"], label, a';
export const TEXT_CANDIDATE_SELECTOR = `${CLICKABLE_SELECTOR}, span, div, h1, h2, h3, p`;

export const Text = Object.freeze({
  MAX_LABEL_LENGTH: 40,
  MAX_NOTICE_LENGTH: 300,
});

/** Page layout: the conversation pane is to the right of the inbox list. */
export const Layout = Object.freeze({
  THREAD_MIN_LEFT_RATIO: 0.3,
});

/** "New message" dialog: search a profile and open the conversation. */
export const NewMessage = Object.freeze({
  /** aria-label of the pencil icon at the top of the inbox list. */
  LABEL: /^(nova mensagem|new message|nuevo mensaje|mensaje nuevo|escrever mensagem|compose)$/,
  /** Button shown by an empty inbox. */
  EMPTY_INBOX_BUTTON: /^(enviar mensagem|send message|enviar mensaje)$/,
  SEARCH_INPUT: 'input[name="queryBox"], input[type="search"], input[type="text"], input:not([type])',
  /** Button that opens the conversation with the picked profile ("Conversa" in pt-BR). */
  CHAT_BUTTON:
    /^(conversa|conversar|bate[ -‐‑]?papo|chat|avançar|avancar|next|siguiente|chatear|iniciar (conversa|bate[ -‐‑]?papo)|start (a )?chat|enviar mensagem|send message|enviar mensaje)$/,
  /** Checkbox or radio that marks a search result as picked. */
  SELECTION_TOGGLE: 'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"]',
  /** A picked search result (or its marker). */
  SELECTED: 'input:checked, [aria-checked="true"], [aria-selected="true"], [aria-pressed="true"]',
  NO_RESULTS: /nenhuma conta encontrada|nenhum resultado|no account found|no accounts found|no results|no se encontr/,
  CLOSE_LABEL: /^(fechar|close|cerrar)$/,
});

/** An open conversation. */
export const Thread = Object.freeze({
  COMPOSER: '[contenteditable="true"][role="textbox"], [contenteditable="true"][aria-label], textarea[placeholder]',
  COMPOSER_LABEL: /mensagem|message|mensaje/i,
  SEND_BUTTON: /^(enviar|send)$/,
  /** File input behind the photo button of the message field. */
  ATTACHMENT_INPUT: 'input[type="file"]',
  /** `accept` of a file input that takes pictures (an empty accept takes anything). */
  ATTACHMENT_ACCEPT: /image|\.jpe?g|\.png/i,
  /** Thumbnail of a file attached to the message, in the box around the message field. */
  ATTACHMENT_THUMBNAIL: 'img, video, canvas, [style*="background-image"]',
  /**
   * aria-label of the button on an attachment thumbnail that takes it out of the message.
   * Only searched right around a thumbnail, so a generic "Fechar"/"Close" is safe here.
   */
  ATTACHMENT_REMOVE_LABEL:
    /^(remover|remove|excluir|delete|quitar|eliminar|fechar|close|cerrar|cancelar|cancel|descartar|discard)( (o |a |el |la |the )?(anexo|attachment|arquivo|archivo|file|imagem|image|imagen|foto|photo|m[ií]dia|media|item))?$/,
  /** Pictures in a conversation are at least this big (px); avatars and icons are smaller. */
  PICTURE_MIN_SIZE: 80,
  /** Shown instead of the text field when the account does not accept your messages. */
  CANNOT_MESSAGE:
    /n[ãa]o (pode|[ée] poss[ií]vel) (receber|enviar|responder)|can.?t (receive|reply|message)|cannot (receive|reply|message)|no (puede|es posible) (recibir|responder|enviar)|esta conta n[ãa]o aceita|this account (can.?t|doesn.?t)/,
  /** Shown next to a message Instagram could not deliver. */
  SEND_FAILED:
    /n[ãa]o foi poss[ií]vel enviar|falha ao enviar|mensagem n[ãa]o enviada|couldn.?t send|failed to send|not delivered|no se pudo enviar|toque para tentar novamente|clique para tentar novamente|tap to retry|click to retry/,
});

/** Warnings Instagram shows when it limits an account's activity. */
export const RATE_LIMIT_TEXT =
  /tente novamente mais tarde|try again later|int[ée]ntalo de nuevo m[áa]s tarde|vuelve a intentarlo m[áa]s tarde|a[çc][ãa]o bloqueada|action blocked|restringimos determinadas atividades|restringimos algumas atividades|we restrict certain activity|limitamos a frequ[êe]ncia|we limit how often|aguarde alguns minutos|wait a few minutes/;
