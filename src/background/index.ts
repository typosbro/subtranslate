import { defaultTargetLang } from "../lib/languages";
import type { RuntimeResult, Settings } from "../types";
import { handleTranslateBatch } from "./batch";
import { handleTranslateImage } from "./images";
import { handleFetchModels, handleTestModel } from "./model-service";
import { asPortRequest, asRuntimeRequest, fail } from "./requests";
import { handleTranslateText } from "./selection";
import type { PortRecord } from "./types";

/**
 * Background entry point: wiring only. Feature logic lives in:
 * - model-service.ts (model catalog + test request)
 * - selection.ts (selected text)
 * - images.ts (OCR + translation)
 * - batch.ts (streamed page batches)
 */
browser.runtime.onInstalled.addListener(async () => {
  const stored = (await browser.storage.local.get(["targetLang"])) as Partial<Settings>;
  if (!stored.targetLang) {
    await browser.storage.local.set({
      targetLang: defaultTargetLang(browser.i18n.getUILanguage() || "en")
    });
  }
});

browser.runtime.onMessage.addListener(
  (message: unknown): Promise<RuntimeResult> | undefined => {
    const request = asRuntimeRequest(message);
    if (!request) return undefined;

    switch (request.type) {
      case "fetchModels":
        return handleFetchModels(request).catch(fail);
      case "testModel":
        return handleTestModel(request).catch(fail);
      case "translateText":
        return handleTranslateText(request).catch(fail);
      case "translateImage":
        return handleTranslateImage(request).catch(fail);
    }
  }
);

browser.runtime.onConnect.addListener((port) => {
  if (port.name !== "subtranslate") return;

  const record: PortRecord = { controllers: new Map() };

  port.onMessage.addListener((message: unknown) => {
    const request = asPortRequest(message);
    if (!request) return;

    if (request.type === "translateBatch") {
      handleTranslateBatch(port, record, request).catch(() => {
        // handleTranslateBatch reports its own errors over the port.
      });
      return;
    }

    if (request.type === "abort") {
      record.controllers.get(request.requestId)?.abort();
    }
  });

  port.onDisconnect.addListener(() => {
    for (const controller of record.controllers.values()) controller.abort();
    record.controllers.clear();
  });
});

browser.commands.onCommand.addListener(async (command: string) => {
  if (command !== "toggle-translation") return;

  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.id) return;

  try {
    await browser.tabs.sendMessage(tab.id, { type: "toggle" });
  } catch {
    try {
      await browser.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"]
      });
      await sleep(120);
      await browser.tabs.sendMessage(tab.id, { type: "toggle" });
    } catch {
      // Restricted pages (about:, addons.mozilla.org, etc.) are expected to fail.
    }
  }
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
