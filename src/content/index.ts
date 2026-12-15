import type { ContentResponse } from "../types";
import {
  cancelImageHover,
  handleImageButtonEnter,
  handleImageButtonLeave,
  initImageTools,
  translateImage
} from "./image-tools";
import { asContentRequest } from "./messages";
import { PageTranslator } from "./page-translator";
import { initSelectionTools, translateSelection } from "./selection";
import {
  closePanel,
  hideFloatingButtons,
  setUiHandlers
} from "./ui";

declare global {
  interface Window {
    __subtranslateLoaded?: boolean;
  }
}

/**
 * Content-script entry point: wiring only. See:
 * - page-translator.ts (page lifecycle/queue/stream)
 * - extractor.ts (DOM/shadow extraction heuristics)
 * - ui.ts (closed-shadow floating buttons + side panel)
 * - selection.ts / image-tools.ts (selection and image interactions)
 */
if (!window.__subtranslateLoaded) {
  window.__subtranslateLoaded = true;
  bootstrap();
}

function bootstrap(): void {
  const translator = new PageTranslator();

  setUiHandlers({
    onTranslateSelection: (text) => {
      void translateSelection(text);
    },
    onTranslateImage: (srcUrl) => {
      void translateImage(srcUrl);
    },
    onImageButtonEnter: handleImageButtonEnter,
    onImageButtonLeave: handleImageButtonLeave
  });

  initSelectionTools();
  initImageTools();

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      closePanel();
      hideFloatingButtons();
      cancelImageHover();
    },
    true
  );

  browser.runtime.onMessage.addListener(
    (message: unknown): Promise<ContentResponse> | undefined => {
      const request = asContentRequest(message);
      if (!request) return undefined;

      switch (request.type) {
        case "ping":
          return Promise.resolve({ ok: true });
        case "getStatus":
          return Promise.resolve(translator.getStatus());
        case "toggle":
          return translator.toggle().then(() => translator.getStatus());
        case "start":
          return translator.start().then(() => translator.getStatus());
        case "stop":
          return translator.stop().then(() => translator.getStatus());
        case "retry":
          return translator.retryBlock(request.id).then(() => translator.getStatus());
        case "translateSelection":
          return translateSelection(request.text).then(() => translator.getStatus());
        case "translateImage":
          return translateImage(request.srcUrl).then(() => translator.getStatus());
        case "closePanel":
          closePanel();
          return Promise.resolve({ ok: true });
      }
    }
  );
}
