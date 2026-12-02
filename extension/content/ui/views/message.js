import { Part } from "../../app/state.js";
import { dataUrlToBlob, ImageError, prepareImage } from "../../campaign/image.js";
import { renderMessage, SAMPLE_RECIPIENT, unknownVariables, VARIABLES } from "../../campaign/template.js";
import { Limits } from "../../core/config.js";
import { log } from "../../core/logger.js";
import { debounce, formatBytes } from "../../core/utils.js";
import { h, isFocused, paintAvatar } from "../render.js";
import { TEXT } from "../texts.js";

const SAVE_DELAY_MS = 300;

const imageIn = (transfer) => [...(transfer?.files ?? [])].find((file) => file.type.startsWith("image/")) ?? null;

/** Mensagem: template picker, editor with variables, optional image, and an Instagram-like preview. */
export class MessageView {
  parts = new Set([Part.TEMPLATES, Part.DRAFT, Part.AUDIENCE, Part.LISTS, Part.IMPORTED, Part.BLACKLIST]);
  #state;
  #panel;
  #el;
  #saveBody;
  #saveName;
  /** Id of the image on screen, and the object URL showing it. */
  #imageId = null;
  #imageUrl = null;
  /** Bumped on every image change, so a slow load cannot show an older image. */
  #imageToken = 0;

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
      imageFile: $('[data-field="image-file"]'),
      imageDropzone: $("[data-image-dropzone]"),
      imageItem: $("[data-image-item]"),
      imageThumb: $("[data-image-thumb]"),
      imageName: $("[data-image-name]"),
      imageMeta: $("[data-image-meta]"),
      previewTarget: $("[data-preview-target]"),
      previewAvatar: $("[data-preview-avatar]"),
      previewName: $("[data-preview-name]"),
      previewUsername: $("[data-preview-username]"),
      previewImage: $("[data-preview-image]"),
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

    // The image: picked, dropped on the box, or pasted into the message.
    this.#el.imageFile.addEventListener("change", () => {
      const [file] = this.#el.imageFile.files;
      this.#el.imageFile.value = ""; // picking the same file again still fires "change"
      if (file) void this.#attachImage(file);
    });
    const dropzone = this.#el.imageDropzone;
    for (const type of ["dragenter", "dragover"]) {
      dropzone.addEventListener(type, () => dropzone.classList.add("dropzone--over"));
    }
    for (const type of ["dragleave", "drop"]) {
      dropzone.addEventListener(type, () => dropzone.classList.remove("dropzone--over"));
    }
    this.#el.body.addEventListener("paste", (event) => {
      const file = imageIn(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      void this.#attachImage(file);
    });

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
      else if (action === "pick-image") this.#el.imageFile.click();
      else if (action === "remove-image") this.#removeImage();
    });
  }

  render() {
    const { draft } = this.#state;
    this.#renderTemplates();
    if (!isFocused(this.#el.body) && this.#el.body.value !== draft.body) this.#el.body.value = draft.body;
    if (!isFocused(this.#el.name) && this.#el.name.value !== draft.name) this.#el.name.value = draft.name;
    this.#renderImage();
    this.#renderPreview();
  }

  #renderTemplates() {
    const templates = [...this.#state.templates].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    this.#el.template.replaceChildren(
      h("option", { text: TEXT.noTemplate, attrs: { value: "" } }),
      ...templates.map((template) =>
        h("option", { text: template.image ? `${template.name} 📷` : template.name, attrs: { value: template.id } }),
      ),
    );
    this.#el.template.value = this.#state.currentTemplate?.id ?? "";
    this.#el.deleteButton.disabled = !this.#state.currentTemplate;
  }

  #renderPreview() {
    const body = this.#el.body.value;
    const recipient = this.#state.selectedRecipients()[0] ?? SAMPLE_RECIPIENT;
    const text = renderMessage(body, recipient);
    const hasImage = Boolean(this.#state.draft.image);

    this.#el.bubble.textContent = text || TEXT.previewEmpty;
    this.#el.bubble.classList.toggle("ig-bubble--empty", !text);
    this.#el.bubble.hidden = !text && hasImage; // an image alone is sent without a text bubble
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

  // ───────────── image ─────────────

  #renderImage() {
    const image = this.#state.draft.image;
    this.#el.imageDropzone.hidden = Boolean(image);
    this.#el.imageItem.hidden = !image;
    if (image) {
      this.#el.imageName.textContent = image.name;
      this.#el.imageName.title = image.name;
    }

    const id = image?.id ?? null;
    if (id === this.#imageId) return;
    this.#imageId = id;
    const token = ++this.#imageToken;
    this.#showImage(null);
    if (!image) return;
    this.#setImageMeta(`${image.width} × ${image.height} · ${formatBytes(image.size)}`);
    void this.#state.loadImage(id).then((stored) => {
      if (token !== this.#imageToken) return;
      if (stored) this.#showImage(stored);
      else this.#setImageMeta(TEXT.imageMissing, true);
    });
  }

  #setImageMeta(text, missing = false) {
    this.#el.imageMeta.textContent = text;
    this.#el.imageMeta.classList.toggle("attachment__missing", missing);
  }

  /** Shows the stored image in the thumbnail and the preview (or clears them). */
  #showImage(stored) {
    if (this.#imageUrl) URL.revokeObjectURL(this.#imageUrl);
    this.#imageUrl = stored ? URL.createObjectURL(dataUrlToBlob(stored.dataUrl)) : null;
    for (const img of [this.#el.imageThumb, this.#el.previewImage]) {
      if (!stored) {
        img.removeAttribute("src");
        continue;
      }
      // A page that blocks blob: images may still allow data: ones.
      img.onerror = () => {
        img.onerror = null;
        img.src = stored.dataUrl;
      };
      img.src = this.#imageUrl;
    }
    this.#el.previewImage.hidden = !stored;
  }

  async #attachImage(file) {
    await this.#flush();
    this.#panel.setStatus(TEXT.imageReading);
    let prepared;
    try {
      prepared = await prepareImage(file);
    } catch (error) {
      if (!(error instanceof ImageError)) log("erro ao ler a imagem:", error.stack || error.message);
      const reason = error instanceof ImageError ? error.message : TEXT.imageSaveFailed;
      this.#panel.setStatus(TEXT.imageFailed(file.name, reason));
      return;
    }
    try {
      const stored = await this.#state.setDraftImage(prepared);
      this.#panel.setStatus(TEXT.imageAttached(stored.name, prepared.converted));
    } catch (error) {
      log("erro ao salvar a imagem:", error.message);
      this.#panel.setStatus(TEXT.imageFailed(file.name, TEXT.imageSaveFailed));
    }
  }

  async #removeImage() {
    await this.#flush();
    await this.#state.removeDraftImage();
    this.#panel.setStatus(TEXT.imageRemoved);
  }

  // ───────────── editor ─────────────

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
    this.#renderImage();
    this.#renderPreview();
  }

  async #saveTemplate() {
    await this.#flush();
    if (!this.#state.hasDraftMessage()) {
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
