import { errorMessage } from "../lib/errors";
import { isRecord, type Settings } from "../types";
import { TRANSLATION_CLASS, UI_HOST_ID } from "./constants";
import type { SelectionSnapshot } from "./types";
import {
  beginPanelRequest,
  copyTranslation,
  hideSelectionButton,
  isPanelRequestCurrent,
  isUiEvent,
  openPanel,
  setPanelError,
  setPanelResult,
  showSelectionButton
} from "./ui";

/**
 * Selection translation works off the DOM selection API instead of context
 * menus or clipboard reads, so it still works on sites that block right-click
 * or copy shortcuts.
 */
export function initSelectionTools(): void {
  document.addEventListener(
    "mouseup",
    (event) => {
      if (event.button !== 0 || isUiEvent(event)) return;

      // Capture the selection before the page's own mouseup handlers can clear it.
      const snapshot = readSelectionSnapshot();
      window.setTimeout(() => {
        if (snapshot) showSelectionButton(snapshot.text, snapshot.rect);
        else checkSelection();
      }, 10);
    },
    true
  );

  document.addEventListener(
    "keyup",
    (event) => {
      if (event.key === "Shift" || event.key.startsWith("Arrow")) {
        window.setTimeout(checkSelection, 10);
      }
    },
    true
  );

  document.addEventListener(
    "mousedown",
    (event) => {
      if (!isUiEvent(event)) hideSelectionButton();
    },
    true
  );

  document.addEventListener(
    "dblclick",
    (event) => {
      if (!(event.target instanceof Element)) return;
      const node = event.target.closest("." + TRANSLATION_CLASS);
      if (!node || node.classList.contains("llmtr-error")) return;

      event.preventDefault();
      event.stopPropagation();
      hideSelectionButton();
      void copyTranslation(node.textContent || "");
    },
    true
  );

  document.addEventListener("scroll", hideSelectionButton, true);
  window.addEventListener("resize", hideSelectionButton);
}

export async function translateSelection(text: string): Promise<void> {
  const source = String(text || "").replace(/\u00a0/g, " ").trim();
  if (!source) return;

  const requestId = beginPanelRequest();
  const settings = (await browser.storage.local.get([
    "apiKey",
    "model",
    "targetLang"
  ])) as Settings;

  if (!isPanelRequestCurrent(requestId)) return;
  openPanel("Selection translation", {
    loading: "Translating…",
    meta: settings.model ? "Model: " + settings.model : ""
  });

  if (!settings.apiKey) {
    setPanelError("Add your OpenCode Go API key in Subtranslate settings.");
    return;
  }
  if (!settings.model) {
    setPanelError("Choose a model in Subtranslate settings.");
    return;
  }
  if (!settings.targetLang) {
    setPanelError("Choose a target language in Subtranslate settings.");
    return;
  }
  if (source.length > 8000) {
    setPanelError("This selection is too long (max 8,000 characters).");
    return;
  }

  try {
    const result: unknown = await browser.runtime.sendMessage({
      type: "translateText",
      text: source,
      model: settings.model,
      targetLang: settings.targetLang
    });

    if (!isRecord(result) || result.ok !== true) {
      throw new Error(
        isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Translation failed."
      );
    }
    if (!isPanelRequestCurrent(requestId)) return;

    setPanelResult(
      typeof result.text === "string" ? result.text : "",
      "Model: " +
        (typeof result.model === "string" ? result.model : settings.model) +
        (result.cached === true ? " · cached" : "")
    );
  } catch (error: unknown) {
    if (!isPanelRequestCurrent(requestId)) return;
    setPanelError(errorMessage(error));
  }
}

function readSelectionSnapshot(): SelectionSnapshot | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const element = node instanceof Element ? node : node.parentElement;

  if (
    element &&
    (element.closest("#" + UI_HOST_ID) || element.closest("." + TRANSLATION_CLASS))
  ) {
    return null;
  }

  const text = selection.toString().replace(/\u00a0/g, " ").trim();
  if (text.length < 2 || !/\p{L}/u.test(text)) return null;

  const rect = range.getBoundingClientRect();
  if (!rect || (!rect.width && !rect.height)) return null;

  return { text, rect };
}

function checkSelection(): void {
  const snapshot = readSelectionSnapshot();
  if (snapshot) {
    showSelectionButton(snapshot.text, snapshot.rect);
  } else {
    hideSelectionButton();
  }
}
