import type { Settings } from "../types";
import { defaultTargetLang, normalizeTargetLang } from "./shared";

/**
 * Loads settings and keeps targetLang normalized/persisted. Shared by popup
 * and options so both pages behave identically when storage changes.
 */
export async function loadSettings(): Promise<Settings> {
  const settings = (await browser.storage.local.get([
    "apiKey",
    "model",
    "targetLang",
    "models",
    "modelsFetchedAt",
    "modelsKey"
  ])) as Settings;

  if (!settings.targetLang) {
    settings.targetLang = defaultTargetLang();
    await browser.storage.local.set({ targetLang: settings.targetLang });
  } else {
    const normalized =
      normalizeTargetLang(settings.targetLang) || settings.targetLang;
    if (normalized !== settings.targetLang) {
      settings.targetLang = normalized;
      await browser.storage.local.set({ targetLang: normalized });
    }
  }

  return settings;
}
