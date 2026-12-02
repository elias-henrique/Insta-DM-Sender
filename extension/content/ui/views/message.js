import { Part } from "../../app/state.js";
import { renderMessage, SAMPLE_RECIPIENT, unknownVariables, VARIABLES } from "../../campaign/template.js";
import { Limits } from "../../core/config.js";
import { debounce } from "../../core/utils.js";
import { h, isFocused, paintAvatar } from "../render.js";
import { TEXT } from "../texts.js";

const SAVE_DELAY_MS = 300;

/** Mensagem: template picker, editor with variables, and an Instagram-like preview. */
export class MessageView {
  parts = new Set([Part.TEMPLATES, Part.DRAFT, Part.AUDIENCE, Part.LISTS, Part.IMPORTED, Part.BLACKLIST]);
  #state;
  #panel;
  #el;
  #saveBody;
  #saveName;

  /** @param {HTMLElement} section */
  constructor(section, { state, panel }) {
    this.#state = state;
    this.#panel = panel;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      template: $('[data-field="template"]'),
      name: $('[data-field="template-name"]'),
      body: $('[data-field="body"]'),
      counter: $("[data-counter]"),
      warning: $("[data-editor-warning]"),
      variables: $("[data-variables]"),
      deleteButton: $('[data-action="delete-template"]'),
      previewTarget: $("[data-preview-target]"),
      previewAvatar: $("[data-preview-avatar]"),
      previewName: $("[data-preview-name]"),
      previewUsername: $("[data-preview-username]"),
      bubble: $("[data-preview-bubble]"),
    };
    this.#el.body.maxLength = Limits.MESSAGE_MAX_LENGTH * 2; // the counter warns at the real limit
    this.#el.variables.append(
      ...VARIABLES.map(({ token, description }) =>
        h("button", { className: "chip", text: token, title: description, attrs: { type: "button" }, dataset: { insert: token } }),
      ),
    );

    this.#saveBody = debounce((body) => this.#state.updateDraft({ body }), SAVE_DELAY_MS);
    this.#saveName = debounce((name) => this.#state.updateDraft({ name }), SAVE_DELAY_MS);
    this.#el.body.addEventListener("input", () => {
      this.#renderPreview();
      this.#saveBody(this.#el.body.value);
    });
    this.#el.name.addEventListener("input", () => this.#saveName(this.#el.name.value));
    this.#el.template.addEventListener("change", () => this.#openTemplate(this.#el.template.value || null));

    section.addEventListener("click", (event) => {
      const insert = event.target.closest("[data-insert]");
      if (insert) {
        this.#insert(insert.dataset.insert);
        return;
      }
      const action = event.target.closest("[data-action]")?.dataset.action;
      if (action === "new-template") this.#openTemplate(null);
      else if (action === "save-template") this.#saveTemplate();
      else if (action === "delete-template") this.#deleteTemplate();
    });
  }

  render() {
    const { draft } = this.#state;
    this.#renderTemplates();
    if (!isFocused(this.#el.body) && this.#el.body.value !== draft.body) this.#el.body.value = draft.body;
    if (!isFocused(this.#el.name) && this.#el.name.value !== draft.name) this.#el.name.value = draft.name;
    this.#renderPreview();
  }

  #renderTemplates() {
    const templates = [...this.#state.templates].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    this.#el.template.replaceChildren(
      h("option", { text: TEXT.noTemplate, attrs: { value: "" } }),
      ...templates.map((template) => h("option", { text: template.name, attrs: { value: template.id } })),
    );
    this.#el.template.value = this.#state.currentTemplate?.id ?? "";
    this.#el.deleteButton.disabled = !this.#state.currentTemplate;
  }

  #renderPreview() {
    const body = this.#el.body.value;
    const recipient = this.#state.selectedRecipients()[0] ?? SAMPLE_RECIPIENT;
    const text = renderMessage(body, recipient);

    this.#el.bubble.textContent = text || TEXT.previewEmpty;
    this.#el.bubble.classList.toggle("ig-bubble--empty", !text);
    this.#el.previewName.textContent = recipient.fullName || recipient.username;
    this.#el.previewUsername.textContent = `@${recipient.username}`;
    paintAvatar(this.#el.previewAvatar, recipient.username, recipient.fullName);
    this.#el.previewTarget.textContent =
      recipient === SAMPLE_RECIPIENT ? TEXT.previewSample : TEXT.previewFor(recipient.username);

    // Counts what was typed, as the dashboard and the check before sending do.
    const length = body.trim().length;
    const tooLong = length > Limits.MESSAGE_MAX_LENGTH;
    this.#el.counter.textContent = `${length} / ${Limits.MESSAGE_MAX_LENGTH}`;
    this.#el.counter.classList.toggle("counter--over", tooLong);

    const unknown = unknownVariables(body);
    const warning = tooLong ? TEXT.messageTooLong(Limits.MESSAGE_MAX_LENGTH) : unknown.length ? TEXT.unknownVariables(unknown) : "";
    this.#el.warning.textContent = warning;
    this.#el.warning.hidden = !warning;
  }

  /** Inserts a variable at the cursor. */
  #insert(token) {
    const { body } = this.#el;
    body.focus();
    body.setRangeText(token, body.selectionStart, body.selectionEnd, "end");
    body.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /**
   * Writes pending keystrokes to the state right away. Both fields are read before the update:
   * it re-renders the view, which refills unfocused fields from the (older) draft.
   */
  async #flush() {
    const patch = { body: this.#el.body.value, name: this.#el.name.value };
    this.#saveBody.cancel();
    this.#saveName.cancel();
    const { draft } = this.#state;
    if (patch.body !== draft.body || patch.name !== draft.name) await this.#state.updateDraft(patch);
  }

  async #openTemplate(id) {
    await this.#flush();
    if (id === (this.#state.currentTemplate?.id ?? null)) return;
    if (this.#state.isDraftDirty() && !(await this.#panel.confirm(TEXT.confirmDiscardDraft))) {
      this.#el.template.value = this.#state.currentTemplate?.id ?? "";
      return;
    }
    await this.#state.openTemplate(id);
    this.#el.body.value = this.#state.draft.body;
    this.#el.name.value = this.#state.draft.name;
    this.#renderPreview();
  }

  async #saveTemplate() {
    await this.#flush();
    if (!this.#state.draft.body.trim()) {
      this.#panel.setStatus(TEXT.messageEmpty);
      this.#el.body.focus();
      return;
    }
    const template = await this.#state.saveTemplate(TEXT.defaultTemplateName(this.#state.templates.length + 1));
    this.#el.name.value = template.name;
    this.#panel.setStatus(TEXT.templateSaved(template.name));
  }

  async #deleteTemplate() {
    const template = this.#state.currentTemplate;
    if (!template || !(await this.#panel.confirm(TEXT.confirmDeleteTemplate(template.name)))) return;
    await this.#state.deleteTemplate(template.id);
    this.#panel.setStatus(TEXT.templateDeleted(template.name));
  }
}
