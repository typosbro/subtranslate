import { normalizeModels, type Model } from "../lib/models";
import {
  type FetchModelsResult,
  type RuntimeRequest,
  type Settings,
  type TestModelResult
} from "../types";
import { MODELS_URL } from "./config";
import { normalizeKey, readApiKey } from "./credentials";
import { apiError, friendlyError } from "./errors";
import { chatCompletion } from "./opencode";

export async function handleFetchModels(
  message: Extract<RuntimeRequest, { type: "fetchModels" }>
): Promise<FetchModelsResult> {
  const key = normalizeKey(message.apiKey) || (await readApiKey());
  if (!key) throw new Error("Add your OpenCode Go API key first.");

  const keyFingerprint = await fingerprintKey(key);
  const stored = (await browser.storage.local.get([
    "models",
    "modelsFetchedAt",
    "modelsKey"
  ])) as Partial<Settings>;
  const cachedModels = Array.isArray(stored.models) ? stored.models : [];
  const canUseCache =
    !message.force &&
    stored.modelsKey === keyFingerprint &&
    cachedModels.length > 0;

  if (canUseCache) {
    return {
      ok: true,
      models: cachedModels,
      cached: true,
      fetchedAt: stored.modelsFetchedAt
    };
  }

  let response: Response;
  try {
    response = await fetch(MODELS_URL, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + key,
        Accept: "application/json"
      },
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000)
    });
  } catch {
    const cached = await readCachedModels(key);
    if (cached.length) {
      return {
        ok: true,
        models: cached,
        cached: true,
        warning: "Could not refresh models; using the cached list."
      };
    }
    throw new Error("Could not reach OpenCode Go. Check your connection.");
  }

  if (!response.ok) {
    const error = await apiError(response);
    const cached = await readCachedModels(key);
    if (cached.length) {
      return {
        ok: true,
        models: cached,
        cached: true,
        warning: friendlyError(error, error.status ?? null)
      };
    }
    throw error;
  }

  const payload: unknown = await response.json();
  const models = normalizeModels(payload);
  if (!models.length) {
    throw new Error("The Go model list returned no usable chat models for this key.");
  }

  const fetchedAt = Date.now();
  await browser.storage.local.set({
    models,
    modelsFetchedAt: fetchedAt,
    modelsKey: keyFingerprint
  });

  return { ok: true, models, cached: false, fetchedAt };
}

export async function handleTestModel(
  message: Extract<RuntimeRequest, { type: "testModel" }>
): Promise<TestModelResult> {
  const key = normalizeKey(message.apiKey) || (await readApiKey());
  if (!key) throw new Error("Add your OpenCode Go API key first.");

  const model = String(message.model || "").trim();
  if (!model) throw new Error("Choose a model first.");

  const result = await chatCompletion({
    apiKey: key,
    model,
    sessionId: "ses_" + crypto.randomUUID(),
    timeoutMs: 30_000,
    messages: [{ role: "user", content: "Reply with exactly: OK" }]
  });

  return { ok: true, text: result.text };
}

async function readCachedModels(key: string): Promise<Model[]> {
  const keyFingerprint = await fingerprintKey(key);
  const stored = (await browser.storage.local.get([
    "models",
    "modelsKey"
  ])) as Partial<Settings>;
  return stored.modelsKey === keyFingerprint && Array.isArray(stored.models)
    ? stored.models
    : [];
}

async function fingerprintKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("subtranslate-key|" + key)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
