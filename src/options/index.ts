import { errorMessage } from "../lib/errors";
import type { Model } from "../lib/models";
import {
  defaultTargetLang,
  formatTimestamp,
  getModel,
  LANGS,
  modelMeta,
  modelOptionLabel,
  normalizeTargetLang,
  pickDefaultModel
} from "../ui/shared";
import {
  type FetchModelsResult,
  type Settings,
  type TestModelResult
} from "../types";

interface OptionsElements {
  apiKey: HTMLInputElement;
  toggleKey: HTMLButtonElement;
  saveKey: HTMLButtonElement;
  testKey: HTMLButtonElement;
  clearKey: HTMLButtonElement;
  keyStatus: HTMLElement;
  model: HTMLSelectElement;
  loadModels: HTMLButtonElement;
  modelMeta: HTMLElement;
  modelDesc: HTMLElement;
  targetLang: HTMLSelectElement;
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

const els: OptionsElements = {
  apiKey: byId<HTMLInputElement>("apiKey"),
  toggleKey: byId<HTMLButtonElement>("toggleKey"),
  saveKey: byId<HTMLButtonElement>("saveKey"),
  testKey: byId<HTMLButtonElement>("testKey"),
  clearKey: byId<HTMLButtonElement>("clearKey"),
  keyStatus: byId("keyStatus"),
  model: byId<HTMLSelectElement>("model"),
  loadModels: byId<HTMLButtonElement>("loadModels"),
  modelMeta: byId("modelMeta"),
  modelDesc: byId("modelDesc"),
  targetLang: byId<HTMLSelectElement>("targetLang")
};

let settings: Settings = {};
let models: Model[] = [];
let loadingModels = false;

init().catch((error: unknown) => {
  setStatus(errorMessage(error), "error");
});

async function init(): Promise<void> {
  await readSettings();

  els.apiKey.value = settings.apiKey || "";
  fillLanguages();
  fillModels();

  if (settings.apiKey) {
    setStatus(
      "Key saved locally." +
        (settings.modelsFetchedAt
          ? " Model list updated " + formatTimestamp(settings.modelsFetchedAt) + "."
          : "")
    );
  } else {
    setStatus("No key saved yet.");
  }

  els.saveKey.addEventListener("click", () => {
    void saveKey();
  });
  els.testKey.addEventListener("click", () => {
    void testModel();
  });
  els.clearKey.addEventListener("click", () => {
    void clearKey();
  });
  els.loadModels.addEventListener("click", () => {
    void loadModels(true);
  });

  els.toggleKey.addEventListener("click", () => {
    const showing = els.apiKey.type === "text";
    els.apiKey.type = showing ? "password" : "text";
    els.toggleKey.textContent = showing ? "Show" : "Hide";
  });

  els.model.addEventListener("change", async () => {
    if (!els.model.value) return;
    settings.model = els.model.value;
    await browser.storage.local.set({ model: settings.model });
    renderModelDetails();
  });

  els.targetLang.addEventListener("change", async () => {
    settings.targetLang = els.targetLang.value;
    await browser.storage.local.set({ targetLang: settings.targetLang });
  });

  browser.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    if (
      !changes.apiKey &&
      !changes.model &&
      !changes.targetLang &&
      !changes.models &&
      !changes.modelsFetchedAt
    ) {
      return;
    }

    await readSettings();
    if (document.activeElement !== els.apiKey) {
      els.apiKey.value = settings.apiKey || "";
    }
    fillLanguages();
    fillModels();
  });

  if (settings.apiKey && !models.length) {
    await loadModels(false);
  }
}

async function readSettings(): Promise<void> {
  settings = (await browser.storage.local.get([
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
    const normalized = normalizeTargetLang(settings.targetLang) || settings.targetLang;
    if (normalized !== settings.targetLang) {
      settings.targetLang = normalized;
      await browser.storage.local.set({ targetLang: normalized });
    }
  }

  models = Array.isArray(settings.models) ? settings.models : [];
}

function fillLanguages(): void {
  const current =
    normalizeTargetLang(settings.targetLang ?? "") || defaultTargetLang();
  els.targetLang.replaceChildren();

  for (const lang of LANGS) {
    const option = document.createElement("option");
    option.value = lang.code;
    option.textContent = lang.name;
    els.targetLang.appendChild(option);
  }

  els.targetLang.value = current;
  if (current !== settings.targetLang) {
    settings.targetLang = current;
    browser.storage.local.set({ targetLang: current }).catch(() => {});
  }
}

function fillModels(): void {
  const current = settings.model || "";
  els.model.replaceChildren();

  if (loadingModels) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Loading models…";
    els.model.appendChild(option);
    els.model.disabled = true;
    renderModelDetails();
    return;
  }

  if (!models.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = settings.apiKey
      ? "No models loaded"
      : "Add an API key first";
    els.model.appendChild(option);
    els.model.disabled = true;
    renderModelDetails();
    return;
  }

  els.model.disabled = false;

  for (const model of models) {
    const option = document.createElement("option");
    option.value = model.id;
    option.textContent = modelOptionLabel(model);
    option.title = model.description || model.name;
    els.model.appendChild(option);
  }

  const selected = pickDefaultModel(models, current);
  els.model.value = selected;

  if (selected && selected !== current) {
    settings.model = selected;
    browser.storage.local.set({ model: selected }).catch(() => {});
  }

  renderModelDetails();
}

function renderModelDetails(): void {
  const model = getModel(models, els.model.value || settings.model || "");
  if (!model) {
    els.modelMeta.textContent = models.length
      ? "Choose a model."
      : "Load the model list to see prices and allowances.";
    els.modelDesc.textContent = "";
    return;
  }

  els.modelMeta.textContent = modelMeta(model);
  els.modelDesc.textContent = model.description || "No description provided.";
}

async function saveKey(): Promise<void> {
  const changed = await persistKey();
  if (!changed) {
    setStatus("Key already saved.");
    return;
  }

  if (!settings.apiKey) {
    setStatus("Key removed.", "warn");
    fillModels();
    return;
  }

  setStatus("Key saved. Loading models…", "ok");
  await loadModels(false);
}

async function persistKey(): Promise<boolean> {
  const key = els.apiKey.value.trim();
  const previous = settings.apiKey || "";
  if (key === previous) return false;

  settings.apiKey = key;

  if (key) {
    await browser.storage.local.set({ apiKey: key });
  } else {
    await browser.storage.local.remove(["apiKey"]);
  }

  await browser.storage.local.remove([
    "models",
    "modelsFetchedAt",
    "modelsKey"
  ]);
  models = [];
  settings.models = [];
  settings.modelsFetchedAt = undefined;

  return true;
}

async function loadModels(force: boolean): Promise<void> {
  if (loadingModels) return;

  await persistKey();
  const apiKey = settings.apiKey;
  if (!apiKey) {
    setStatus("Add your OpenCode Go API key first.", "error");
    fillModels();
    return;
  }

  loadingModels = true;
  els.loadModels.disabled = true;
  setStatus("Loading models from OpenCode Go…");
  fillModels();

  try {
    const result = (await browser.runtime.sendMessage({
      type: "fetchModels",
      apiKey,
      force
    })) as FetchModelsResult;

    if (!result?.ok) {
      throw new Error(result?.error || "Could not load models.");
    }

    models = Array.isArray(result.models) ? result.models : [];
    await browser.storage.local.set({
      models,
      modelsFetchedAt: result.fetchedAt || Date.now()
    });

    const when = result.fetchedAt
      ? " · " + formatTimestamp(result.fetchedAt)
      : "";
    const message =
      "Loaded " +
      models.length +
      " model" +
      (models.length === 1 ? "" : "s") +
      (result.cached ? " (cached)" : "") +
      when;

    if (result.warning) setStatus(result.warning, "warn");
    else setStatus(message, "ok");
  } catch (error: unknown) {
    setStatus(errorMessage(error), "error");
  } finally {
    loadingModels = false;
    els.loadModels.disabled = false;
    fillModels();
  }
}

async function testModel(): Promise<void> {
  const changed = await persistKey();
  if (changed) await loadModels(false);
  fillModels();

  const apiKey = settings.apiKey;
  if (!apiKey) {
    setStatus("Add your OpenCode Go API key first.", "error");
    return;
  }

  if (!models.length) {
    setStatus("Load the model list first.", "error");
    return;
  }

  const model = els.model.value || settings.model;
  if (!model) {
    setStatus("Choose a model first.", "error");
    return;
  }

  els.testKey.disabled = true;
  setStatus("Testing " + model + "…");

  try {
    const result = (await browser.runtime.sendMessage({
      type: "testModel",
      apiKey,
      model
    })) as TestModelResult;

    if (!result?.ok) {
      throw new Error(result?.error || "The test request failed.");
    }

    setStatus(
      'Test passed — the model replied: "' + (result.text || "OK") + '"',
      "ok"
    );
  } catch (error: unknown) {
    setStatus(errorMessage(error), "error");
  } finally {
    els.testKey.disabled = false;
  }
}

async function clearKey(): Promise<void> {
  if (!settings.apiKey) {
    setStatus("No key saved.", "warn");
    return;
  }

  if (
    !confirm(
      "Remove the OpenCode Go API key and cached model list from this browser?"
    )
  ) {
    return;
  }

  settings.apiKey = "";
  models = [];
  els.apiKey.value = "";
  await browser.storage.local.remove([
    "apiKey",
    "models",
    "modelsFetchedAt",
    "modelsKey"
  ]);

  fillModels();
  setStatus("Key removed from this Firefox profile.", "warn");
}

function setStatus(
  message: string,
  kind?: "ok" | "error" | "warn"
): void {
  els.keyStatus.textContent = message || "";
  els.keyStatus.className = "status" + (kind ? " " + kind : "");
}
