import { UI_HOST_ID } from "./constants";
import { showToast } from "./toast";
import { UI_STYLES } from "./ui-styles";
import type { PanelOptions } from "./types";

export interface UiHandlers {
  onTranslateSelection(text: string): void;
  onTranslateImage(srcUrl: string): void;
  /** Lets the image-hover controller cancel its hide timer while over the button. */
  onImageButtonEnter?(): void;
  onImageButtonLeave?(): void;
}

interface UiState {
  host: HTMLDivElement | null;
  shadow: ShadowRoot | null;
  panel: HTMLElement | null;
  panelTitle: HTMLSpanElement | null;
  panelBody: HTMLDivElement | null;
  panelMeta: HTMLSpanElement | null;
  panelPreview: HTMLImageElement | null;
  panelCopy: HTMLButtonElement | null;
  selectionButton: HTMLButtonElement | null;
  imageButton: HTMLButtonElement | null;
  selectionText: string;
  imageSrc: string;
  panelText: string;
  requestSeq: number;
}

const ui: UiState = {
  host: null,
  shadow: null,
  panel: null,
  panelTitle: null,
  panelBody: null,
  panelMeta: null,
  panelPreview: null,
  panelCopy: null,
  selectionButton: null,
  imageButton: null,
  selectionText: "",
  imageSrc: "",
  panelText: "",
  requestSeq: 0
};

let handlers: UiHandlers | null = null;

export function setUiHandlers(next: UiHandlers): void {
  handlers = next;
}

export function isUiEvent(event: Event): boolean {
  if (!ui.host) return false;
  const path =
    typeof event.composedPath === "function" ? event.composedPath() : [];
  return path.includes(ui.host);
}

export function beginPanelRequest(): number {
  return ++ui.requestSeq;
}

export function isPanelRequestCurrent(id: number): boolean {
  return id === ui.requestSeq;
}

/* -------------------------------------------------------------------------- */
/* Floating buttons                                                           */
/* -------------------------------------------------------------------------- */

export function showSelectionButton(text: string, rect: DOMRect): void {
  ensureUI();

  ui.selectionText = text;
  const button = ui.selectionButton;
  if (!button) return;

  button.classList.add("visible");
  button.style.visibility = "hidden";

  positionButton(button, rect, {
    placement: "below",
    fallbackWidth: 124
  });
  button.style.visibility = "";
}

export function hideSelectionButton(): void {
  ui.selectionText = "";
  ui.selectionButton?.classList.remove("visible");
}

export function showImageButton(srcUrl: string, rect: DOMRect): void {
  ensureUI();

  ui.imageSrc = srcUrl;
  const button = ui.imageButton;
  if (!button) return;

  button.classList.add("visible");
  button.style.visibility = "hidden";

  positionButton(button, rect, {
    placement: "inside-top-right",
    fallbackWidth: 118
  });
  button.style.visibility = "";
}

export function hideImageButton(): void {
  ui.imageSrc = "";
  ui.imageButton?.classList.remove("visible");
}

export function hideFloatingButtons(): void {
  hideSelectionButton();
  hideImageButton();
}

function positionButton(
  button: HTMLButtonElement,
  rect: DOMRect,
  options: { placement: "below" | "inside-top-right"; fallbackWidth: number }
): void {
  const inset = 8;
  const width = button.offsetWidth || options.fallbackWidth;
  const height = button.offsetHeight || 32;

  let left: number;
  let top: number;

  if (options.placement === "inside-top-right") {
    left = rect.right - width - inset;
    top = rect.top + inset;
  } else {
    left = rect.right - width;
    top = rect.bottom + inset;
    if (top + height > window.innerHeight - inset) {
      top = rect.top - height - inset;
    }
  }

  left = Math.max(inset, Math.min(left, window.innerWidth - width - inset));
  top = Math.max(inset, Math.min(top, window.innerHeight - height - inset));

  button.style.left = left + "px";
  button.style.top = top + "px";
}

/* -------------------------------------------------------------------------- */
/* Side panel                                                                 */
/* -------------------------------------------------------------------------- */

export function openPanel(titleText: string, options: PanelOptions): void {
  ensureUI();

  if (!ui.panel || !ui.panelTitle || !ui.panelBody || !ui.panelMeta || !ui.panelCopy) {
    return;
  }

  ui.panelTitle.textContent = titleText;
  ui.panel.classList.add("open");
  ui.panelText = "";
  ui.panelBody.textContent = options.loading || "";
  ui.panelMeta.textContent = options.meta || "";
  ui.panelCopy.disabled = true;
  ui.panelCopy.textContent = "Copy";

  if (ui.panelPreview) {
    ui.panelPreview.hidden = !options.previewSrc;
    if (options.previewSrc) ui.panelPreview.src = options.previewSrc;
    else ui.panelPreview.removeAttribute("src");
  }

  hideSelectionButton();
  hideImageButton();
}

export function setPanelResult(text: string, meta: string): void {
  if (!ui.panel || !ui.panelBody || !ui.panelMeta || !ui.panelCopy) return;
  ui.panelText = text || "";
  ui.panelBody.textContent = ui.panelText;
  ui.panelMeta.textContent = meta || "";
  ui.panelCopy.disabled = !ui.panelText;
}

export function setPanelError(message: string): void {
  if (!ui.panel || !ui.panelBody || !ui.panelMeta || !ui.panelCopy) return;
  ui.panelText = "";
  ui.panelBody.textContent = message || "Translation failed.";
  ui.panelMeta.textContent = "Error";
  ui.panelCopy.disabled = true;
}

export function closePanel(): void {
  if (!ui.panel) return;
  ui.requestSeq += 1;
  ui.panel.classList.remove("open");
  ui.panelText = "";
  if (ui.panelBody) ui.panelBody.textContent = "";
  if (ui.panelMeta) ui.panelMeta.textContent = "";
  if (ui.panelCopy) {
    ui.panelCopy.disabled = true;
    ui.panelCopy.textContent = "Copy";
  }
  if (ui.panelPreview) {
    ui.panelPreview.hidden = true;
    ui.panelPreview.removeAttribute("src");
  }
}

/* -------------------------------------------------------------------------- */
/* Copy helpers                                                               */
/* -------------------------------------------------------------------------- */

export async function copyTranslation(text: string): Promise<void> {
  const value = String(text || "").trim();
  if (!value) return;

  const copied = await copyText(value);
  showToast(copied ? "Translation copied." : "Could not copy the translation.");
}

export async function copyText(text: string): Promise<boolean> {
  let copied = false;

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }

  if (!copied) {
    try {
      copied = legacyCopy(text);
    } catch {
      copied = false;
    }
  }

  return copied;
}

async function copyPanelText(): Promise<void> {
  if (!ui.panelText) return;

  const copied = await copyText(ui.panelText);

  if (copied) {
    if (ui.panelCopy) ui.panelCopy.textContent = "Copied";
    setTimeout(() => {
      if (ui.panelCopy) ui.panelCopy.textContent = "Copy";
    }, 1200);
    return;
  }

  selectPanelText();
  if (ui.panelMeta) {
    ui.panelMeta.textContent =
      "Could not copy automatically — text selected, press Ctrl/Cmd+C.";
  }
}

function legacyCopy(text: string): boolean {
  if (!ui.shadow) ensureUI();
  if (!ui.shadow) return false;

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.cssText =
    "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;";
  ui.shadow.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }

  textarea.remove();
  return copied;
}

function selectPanelText(): void {
  if (!ui.panelBody) return;
  try {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(ui.panelBody);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // Ignore.
  }
}

/* -------------------------------------------------------------------------- */
/* UI construction                                                            */
/* -------------------------------------------------------------------------- */

function ensureUI(): void {
  if (ui.host?.isConnected && ui.panel) return;
  ui.host?.remove();

  const host = document.createElement("div");
  host.id = UI_HOST_ID;
  host.className = "subtranslate-ui-host";
  host.setAttribute("translate", "no");
  host.style.cssText = [
    "all:initial!important",
    "position:fixed!important",
    "top:0!important",
    "left:0!important",
    "width:0!important",
    "height:0!important",
    "overflow:visible!important",
    "z-index:2147483647!important",
    "pointer-events:none!important"
  ].join(";");

  // Closed shadow root: page CSS/JS cannot style or click our UI.
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = UI_STYLES;
  shadow.appendChild(style);

  const selectionButton = createFab("selection-button", "文 Translate", "Translate selected text");
  selectionButton.addEventListener("mousedown", stopPropagation);
  selectionButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const text = ui.selectionText;
    hideSelectionButton();
    handlers?.onTranslateSelection(text);
  });
  shadow.appendChild(selectionButton);

  const imageButton = createFab("image-button", "文 Image", "Translate text in this image");
  imageButton.addEventListener("mousedown", stopPropagation);
  imageButton.addEventListener("mouseenter", () => {
    handlers?.onImageButtonEnter?.();
  });
  imageButton.addEventListener("mouseleave", () => {
    handlers?.onImageButtonLeave?.();
  });
  imageButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const src = ui.imageSrc;
    hideImageButton();
    handlers?.onTranslateImage(src);
  });
  shadow.appendChild(imageButton);

  const panel = document.createElement("section");
  panel.className = "panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "false");

  const head = document.createElement("div");
  head.className = "head";

  const title = document.createElement("span");
  title.className = "title";
  title.textContent = "Subtranslate";

  const close = document.createElement("button");
  close.type = "button";
  close.className = "icon";
  close.textContent = "×";
  close.title = "Close";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", closePanel);
  head.append(title, close);

  const body = document.createElement("div");
  body.className = "body";

  const preview = document.createElement("img");
  preview.className = "preview";
  preview.alt = "";
  preview.hidden = true;
  preview.addEventListener("error", () => {
    preview.hidden = true;
  });

  const textBody = document.createElement("div");
  textBody.className = "text";
  textBody.setAttribute("dir", "auto");
  textBody.setAttribute("aria-live", "polite");
  body.append(preview, textBody);

  const foot = document.createElement("div");
  foot.className = "foot";

  const meta = document.createElement("span");
  meta.className = "meta";

  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "copy";
  copy.textContent = "Copy";
  copy.disabled = true;
  copy.addEventListener("click", () => {
    void copyPanelText();
  });
  foot.append(meta, copy);

  panel.append(head, body, foot);
  shadow.appendChild(panel);

  ui.host = host;
  ui.shadow = shadow;
  ui.panel = panel;
  ui.panelTitle = title;
  ui.panelBody = textBody;
  ui.panelMeta = meta;
  ui.panelPreview = preview;
  ui.panelCopy = copy;
  ui.selectionButton = selectionButton;
  ui.imageButton = imageButton;

  document.documentElement.appendChild(host);
}

function createFab(
  className: string,
  label: string,
  ariaLabel: string
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "fab " + className;
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel);
  return button;
}

function stopPropagation(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}
