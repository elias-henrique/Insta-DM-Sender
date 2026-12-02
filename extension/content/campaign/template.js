import { stripAccents } from "../core/utils.js";

/** Variables a message can use; each is replaced per recipient. */
export const VARIABLES = Object.freeze([
  { token: "{nome}", description: "primeiro nome" },
  { token: "{nome_completo}", description: "nome completo" },
  { token: "{usuario}", description: "@usuário" },
]);

const KNOWN = new Set(["nome", "nome_completo", "usuario"]);
const VARIABLE = /\{([^{}\s]{1,30})\}/g;

/** Recipient used by the preview while no real recipient is selected. */
export const SAMPLE_RECIPIENT = Object.freeze({ username: "maria.silva", fullName: "Maria Silva" });

const capitalize = (word) => (word ? word.charAt(0).toLocaleUpperCase("pt-BR") + word.slice(1).toLocaleLowerCase("pt-BR") : "");

/** "MARIA da silva" → "Maria" */
const firstName = (fullName) => capitalize(String(fullName ?? "").trim().split(/\s+/)[0] ?? "");

const keyOf = (name) => stripAccents(name).toLowerCase();

/**
 * Replaces the variables for one recipient. Without a full name, {nome} falls back to the username.
 * @param {string} body
 * @param {{ username: string, fullName?: string }} recipient
 */
export function renderMessage(body, { username, fullName = "" }) {
  const values = {
    nome: firstName(fullName) || username,
    nome_completo: String(fullName ?? "").trim() || username,
    usuario: `@${username}`,
  };
  return String(body ?? "")
    .replace(VARIABLE, (token, name) => (KNOWN.has(keyOf(name)) ? values[keyOf(name)] : token))
    .trim();
}

/** Tokens like {cidade} that are not variables: they would be sent as typed. */
export function unknownVariables(body) {
  const tokens = [...String(body ?? "").matchAll(VARIABLE)].filter(([, name]) => !KNOWN.has(keyOf(name)));
  return [...new Set(tokens.map(([token]) => token))];
}
