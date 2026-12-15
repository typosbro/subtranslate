import { errorMessage } from "../lib/errors";
import { isCheap, type Model } from "../lib/models";
import {
  defaultTargetLang,
  getModel,
  LANGS,
  modelMeta,
  modelOptionLabel,
  normalizeTargetLang,
  pickDefaultModel
} from "../ui/shared";
import {
  isRecord,
  type ContentStatus,
  type FetchModelsResult,
  type Settings
} from "../types";

interface PopupElements {
  statusDot: HTMLElement;
  setupPanel: HTMLElement;
  mainPanel: HTMLElement;
  statusText: HTMLElement;
  progressText: HTMLElement;
  model: HTMLSelectElement;
  modelMeta: HTMLElement;
  targetLang: HTMLSelectElement;
  toggle: HTMLButtonElement;
  refreshModels: HTMLButtonElement;
  errorText: HTMLElement;
  openOptions: HTMLButtonElement;
  openOptionsLink: HTMLButtonElement;
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

const els: PopupElements = {
  statusDot: byId("statusDot"),
  setupPanel: byId("setupPanel"),
  mainPanel: byId("mainPanel"),
  statusText: byId("statusText"),
  progressText: byId("progressText"),
  model: byId<HTMLSelectElement>("model"),
  modelMeta: byId("modelMeta"),
  targetLang: byId<HTMLSelectElement>("targetLang"),
  toggle: byId<HTMLButtonElement>("toggle"),
  refreshModels: byId<HTMLButtonElement>("refreshModels"),
  errorText: byId("errorText"),
  openOptions: byId<HTMLButtonElement>("openOptions"),
  openOptionsLink: byId<HTMLButtonElement>("openOptionsLink")
};

let activeTabId: number | null = null;
let settings: Settings = {};
let models: Model[] = [];
let pollTimer: ReturnType<typeof setInterval> | null = null;
let statusBusy = false;
let uiError = "";
let statusError = "";
let loadingModels = false;

init().catch((error: unknown) => {
  showError(errorMessage(error));
});

async function init(): Promise<void> {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  activeTabId = tab?.id ?? null;

  await readSettings();
  fillLanguages();
  fillModels();
  renderVisibility();
  renderError();

  els.model.addEventListener("change", async () => {
    if (!els.model.value) return;
    settings.model = els.model.value;
    await browser.storage.local.set({ model: settings.model });
    renderModelMeta();
    updateToggleState();
  });

  els.targetLang.addEventListener("change", async () => {
    settings.targetLang = els.targetLang.value;
    await browser.storage.local.set({ targetLang: settings.targetLang });
  });

  els.refreshModels.addEventListener("click", async () => {
    await loadModels(true);
  });

  els.toggle.addEventListener("click", async () => {
    await togglePage();
  });

  els.openOptions.addEventListener("click", () => {
    void openOptions();
  });
  els.openOptionsLink.addEventListener("click", () => {
    void openOptions();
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

    if (changes.apiKey || changes.models || changes.modelsFetchedAt) {
      uiError = "";
    }

    await readSettings();
    fillLanguages();
    fillModels();
    renderVisibility();
    void updateStatus();
  });

  if (settings.apiKey && !models.length) {
    await loadModels(false);
  }

  void updateStatus();
  pollTimer = setInterval(() => {
    void updateStatus();
  }, 900);
  window.addEventListener("unload", () => {
    if (pollTimer) clearInterval(pollTimer);
  });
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
  const current = normalizeTargetLang(settings.targetLang ?? "") || defaultTargetLang();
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

  if (!models.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = loadingModels
      ? "Loading model list…"
      : settings.apiKey
        ? "Load models in Settings"
        : "Add an API key first";
    els.model.appendChild(option);
    els.model.disabled = true;
    renderModelMeta();
    updateToggleState();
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

  renderModelMeta();
  updateToggleState();
}

function renderModelMeta(): void {
  const model = getModel(models, els.model.value || settings.model || "");
  if (!model) {
    els.modelMeta.textContent = models.length
      ? "Choose a model."
      : "Models are sorted cheapest first.";
    return;
  }

  els.modelMeta.textContent = modelMeta(model);
  els.modelMeta.classList.toggle("cheap", isCheap(model));
}

function renderVisibility(): void {
  const hasKey = !!settings.apiKey;
  els.setupPanel.classList.toggle("hidden", hasKey);
  els.mainPanel.classList.toggle("hidden", !hasKey);
  if (!hasKey) setDot("");
}

function updateToggleState(): void {
  const hasKey = !!settings.apiKey;
  const hasModel = !!els.model.value || !!settings.model;
  const hasTarget = !!settings.targetLang;
  els.toggle.disabled = !hasKey || !hasModel || !hasTarget;
}

function showError(message: string): void {
  uiError = message || "";
  renderError();
}

function renderError(): void {
  const message = uiError || statusError;
  if (message) {
    els.errorText.textContent = message;
    els.errorText.classList.remove("hidden");
  } else {
    els.errorText.textContent = "";
    els.errorText.classList.add("hidden");
  }
}

function setDot(state: "busy" | "active" | "error" | ""): void {
  els.statusDot.className = "dot" + (state ? " " + state : "");
  els.statusDot.title =
    state === "busy"
      ? "Translating"
      : state === "active"
        ? "Translated"
        : state === "error"
          ? "Error"
          : "Idle";
}

async function updateStatus(): Promise<void> {
  if (statusBusy || !settings.apiKey || !activeTabId) return;
  statusBusy = true;

  try {
    const status = (await browser.tabs.sendMessage(activeTabId, {
      type: "getStatus"
    })) as ContentStatus;
    renderStatus(status);
  } catch {
    els.statusText.textContent = "Ready to translate";
    els.progressText.textContent = "Click the button to start";
    setDot("");
    statusError = "";
    renderError();
    updateToggleState();
  } finally {
    statusBusy = false;
  }
}

function renderStatus(status: ContentStatus): void {
  if (!status || !status.ok) {
    els.statusText.textContent = "Not available on this page";
    els.progressText.textContent = "";
    setDot("");
    statusError = "";
    renderError();
    return;
  }

  const total = Number(status.total) || 0;
  const translated = Number(status.translated) || 0;
  const pending = Number(status.pending) || 0;
  const active = !!status.active;
  const busy = active && (!!status.processing || pending > 0);

  if (active) {
    if (!total) {
      els.statusText.textContent = "No translatable text";
    } else if (busy) {
      els.statusText.textContent = "Translating " + translated + "/" + total;
    } else {
      els.statusText.textContent = "Translated " + translated + "/" + total;
    }
    els.progressText.textContent = pending
      ? pending + " queued"
      : total > translated
        ? "Scroll for more"
        : "";
  } else {
    els.statusText.textContent = "Not translated";
    els.progressText.textContent = total
      ? translated + "/" + total + " kept"
      : "";
  }

  els.toggle.textContent = active ? "Show original" : "Translate this page";
  setDot(status.error ? "error" : busy ? "busy" : active ? "active" : "");
  statusError = status.error || "";
  renderError();
  updateToggleState();
}

async function togglePage(): Promise<void> {
  if (!activeTabId) {
    showError("No active tab.");
    return;
  }

  if (!settings.apiKey) {
    await openOptions();
    return;
  }

  if (!els.model.value && !settings.model) {
    showError("Choose a model first.");
    return;
  }

  els.toggle.disabled = true;
  uiError = "";

  try {
    await ensureContentScript();
    const status = (await browser.tabs.sendMessage(activeTabId, {
      type: "toggle"
    })) as ContentStatus;
    renderStatus(status);
    setTimeout(() => {
      void updateStatus();
    }, 250);
  } catch {
    showError(
      "This page cannot be translated. Try a normal http(s) page, or reload after installing the extension."
    );
    setDot("error");
  } finally {
    updateToggleState();
  }
}

async function ensureContentScript(): Promise<void> {
  if (!activeTabId) throw new Error("No active tab.");

  try {
    const pong: unknown = await browser.tabs.sendMessage(activeTabId, {
      type: "ping"
    });
    if (isRecord(pong) && pong.ok === true) return;
  } catch {
    // Inject below.
  }

  await browser.scripting.executeScript({
    target: { tabId: activeTabId },
    files: ["content.js"]
  });

  await new Promise<void>((resolve) => setTimeout(resolve, 120));
}

async function loadModels(force: boolean): Promise<void> {
  if (!settings.apiKey) {
    showError("Add your OpenCode Go API key in Settings first.");
    return;
  }

  loadingModels = true;
  uiError = "";
  els.refreshModels.disabled = true;
  fillModels();
  renderError();

  try {
    const result = (await browser.runtime.sendMessage({
      type: "fetchModels",
      apiKey: settings.apiKey,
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

    if (result.warning) uiError = result.warning;

    fillModels();
    renderError();
  } catch (error: unknown) {
    uiError = errorMessage(error);
    renderError();
  } finally {
    loadingModels = false;
    els.refreshModels.disabled = false;
    fillModels();
  }
}

async function openOptions(): Promise<void> {
  try {
    await browser.runtime.openOptionsPage();
  } finally {
    window.close();
  }
}
