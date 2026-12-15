import { errorMessage } from "../lib/errors";
import { isRecord, type Settings } from "../types";
import { UI_HOST_ID } from "./constants";
import { isVisible } from "./extractor";
import { showToast } from "./toast";
import {
  beginPanelRequest,
  hideImageButton,
  isPanelRequestCurrent,
  isUiEvent,
  openPanel,
  setPanelError,
  setPanelResult,
  showImageButton
} from "./ui";

let hoverImage: HTMLImageElement | null = null;
let hoverImageSrc = "";
let showTimer: ReturnType<typeof setTimeout> | null = null;
let hideTimer: ReturnType<typeof setTimeout> | null = null;
let lastProbe = 0;

export function initImageTools(): void {
  document.addEventListener("mouseover", handleImageMouseOver, true);
  document.addEventListener("mouseout", handleImageMouseOut, true);
  document.addEventListener("scroll", cancelImageHover, true);
  window.addEventListener("resize", cancelImageHover);
}

export function handleImageButtonEnter(): void {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

export function handleImageButtonLeave(): void {
  scheduleImageButtonHide();
}

export function cancelImageHover(): void {
  if (showTimer) {
    clearTimeout(showTimer);
    showTimer = null;
  }
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  hoverImage = null;
  hoverImageSrc = "";
  hideImageButton();
}

export async function translateImage(srcUrl: string): Promise<void> {
  const source = String(srcUrl || "").trim();
  if (!source) {
    showToast("No image was found.");
    return;
  }

  const requestId = beginPanelRequest();
  const settings = (await browser.storage.local.get([
    "apiKey",
    "model",
    "targetLang"
  ])) as Settings;

  if (!isPanelRequestCurrent(requestId)) return;
  openPanel("Image translation", {
    loading: "Reading the image…",
    previewSrc: source,
    meta: "Vision model: auto"
  });

  if (!settings.apiKey) {
    setPanelError("Add your OpenCode Go API key in Subtranslate settings.");
    return;
  }
  if (!settings.targetLang) {
    setPanelError("Choose a target language in Subtranslate settings.");
    return;
  }

  try {
    const result: unknown = await browser.runtime.sendMessage({
      type: "translateImage",
      srcUrl: source,
      model: settings.model || "",
      targetLang: settings.targetLang
    });

    if (!isRecord(result) || result.ok !== true) {
      throw new Error(
        isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Image translation failed."
      );
    }
    if (!isPanelRequestCurrent(requestId)) return;

    setPanelResult(
      typeof result.text === "string" ? result.text : "",
      "Vision model: " +
        (typeof result.model === "string" ? result.model : "auto") +
        (result.cached === true ? " · cached" : "")
    );
  } catch (error: unknown) {
    if (!isPanelRequestCurrent(requestId)) return;
    setPanelError(errorMessage(error));
  }
}

function handleImageMouseOver(event: MouseEvent): void {
  if (isUiEvent(event)) return;

  const image = findImageAt(event);
  if (!image || !isEligibleImage(image)) {
    scheduleImageButtonHide();
    return;
  }

  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (showTimer) clearTimeout(showTimer);
  if (hoverImage && hoverImage !== image) {
    cancelImageHover();
  }

  hoverImage = image;
  hoverImageSrc = imageSource(image);
  showTimer = setTimeout(() => {
    showTimer = null;
    if (hoverImage !== image || !image.isConnected) return;
    showImageButton(hoverImageSrc, image.getBoundingClientRect());
  }, 250);
}

function handleImageMouseOut(event: MouseEvent): void {
  if (!hoverImage) return;

  const related = event.relatedTarget;
  if (related instanceof Element && related.closest("#" + UI_HOST_ID)) {
    return;
  }

  scheduleImageButtonHide();
}

function scheduleImageButtonHide(): void {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = null;
    hoverImage = null;
    hoverImageSrc = "";
    hideImageButton();
  }, 180);
}

function findImageAt(event: MouseEvent): HTMLImageElement | null {
  const path =
    typeof event.composedPath === "function" ? event.composedPath() : [];
  for (const node of path) {
    if (node instanceof HTMLImageElement) return node;
  }

  const direct =
    event.target instanceof Element ? event.target.closest("img") : null;
  if (direct instanceof HTMLImageElement) return direct;

  const now = Date.now();
  if (now - lastProbe < 250) return null;
  lastProbe = now;

  if (typeof document.elementsFromPoint !== "function") return null;
  for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
    if (element instanceof HTMLImageElement) return element;
  }
  return null;
}

function imageSource(image: HTMLImageElement): string {
  const raw =
    image.currentSrc ||
    image.src ||
    image.getAttribute("data-src") ||
    image.getAttribute("data-lazy-src") ||
    "";
  if (!raw) return "";

  try {
    return new URL(raw, location.href).href;
  } catch {
    return raw;
  }
}

function isEligibleImage(image: HTMLImageElement): boolean {
  if (!image.isConnected) return false;
  if (image.closest("#" + UI_HOST_ID)) return false;
  if (!imageSource(image)) return false;

  const rect = image.getBoundingClientRect();
  if (rect.width < 120 || rect.height < 80) return false;

  return isVisible(image);
}
