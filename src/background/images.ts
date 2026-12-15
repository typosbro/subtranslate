import { languageName } from "../lib/languages";
import type { Model } from "../lib/models";
import type {
  RuntimeRequest,
  Settings,
  TranslateImageResult
} from "../types";
import { cacheGet, cacheKey, cachePut } from "./cache";
import { readApiKey } from "./credentials";
import { handleFetchModels } from "./model-service";
import { chatCompletion } from "./opencode";

/**
 * OCR + translate an image with a vision-capable model. If the selected text
 * model is not vision-capable, picks a cheap vision fallback.
 */
export async function handleTranslateImage(
  message: Extract<RuntimeRequest, { type: "translateImage" }>
): Promise<TranslateImageResult> {
  const apiKey = await readApiKey();
  if (!apiKey) {
    throw new Error("Add your OpenCode Go API key in Subtranslate settings.");
  }

  const srcUrl = String(message.srcUrl || "").trim();
  const targetLang = String(message.targetLang || "").trim();
  const requestedModel = String(message.model || "").trim();

  if (!srcUrl) throw new Error("No image was found.");
  if (!targetLang) {
    throw new Error("Choose a target language in Subtranslate settings.");
  }

  const model = await chooseVisionModel(requestedModel);
  const cacheId = await cacheKey(model.id, targetLang, "image:" + srcUrl);
  const cached = await cacheGet(cacheId);
  if (cached) return { ok: true, text: cached, model: model.id, cached: true };

  const dataUrl = await fetchImageAsDataUrl(srcUrl);
  const target = languageName(targetLang);

  const result = await chatCompletion({
    apiKey,
    model: model.id,
    sessionId: "ses_" + crypto.randomUUID(),
    timeoutMs: 120_000,
    messages: [
      {
        role: "system",
        content: [
          "You are an OCR and translation engine.",
          "Read all visible text in the image and translate it into " + target + ".",
          "Preserve the reading order, line breaks, names, numbers, and units.",
          "Output only the translated text, with no markdown or explanation.",
          "If the image contains no readable text, reply with one short descriptive sentence in " +
            target +
            "."
        ].join("\n")
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Read the text in this image and translate it into " + target + "."
          },
          {
            type: "image_url",
            image_url: { url: dataUrl }
          }
        ]
      }
    ]
  });

  await cachePut(cacheId, result.text);
  return { ok: true, text: result.text, model: model.id, usage: result.usage };
}

async function chooseVisionModel(requestedModel: string): Promise<Model> {
  const stored = (await browser.storage.local.get(["models"])) as Partial<Settings>;
  let models = Array.isArray(stored.models) ? stored.models : [];
  let visionModels = models.filter((model) => model.vision);
  let refreshError: unknown = null;

  if (!visionModels.length) {
    try {
      const refreshed = await handleFetchModels({ type: "fetchModels", force: true });
      if (refreshed.ok && Array.isArray(refreshed.models)) {
        models = refreshed.models;
        visionModels = models.filter((model) => model.vision);
      }
    } catch (error: unknown) {
      refreshError = error;
    }
  }

  if (!visionModels.length) {
    if (refreshError) throw refreshError;
    throw new Error(
      "No vision-capable model is loaded. Refresh the model list in Settings."
    );
  }

  if (requestedModel) {
    const requested = visionModels.find((model) => model.id === requestedModel);
    if (requested) return requested;
  }

  const preferred = [
    "hy4-flash",
    "mimo-v2.6-flash",
    "glm-5.3-flash",
    "qwen3.8-flash",
    "claude-haiku-5-5",
    "gpt-6-luna"
  ];

  for (const id of preferred) {
    const found = visionModels.find((model) => model.id === id);
    if (found) return found;
  }

  const fallback = visionModels[0];
  if (!fallback) throw new Error("No vision-capable model is loaded.");
  return fallback;
}

async function fetchImageAsDataUrl(srcUrl: string): Promise<string> {
  if (/^data:image\/svg/i.test(srcUrl)) {
    throw new Error("SVG images are not supported for OCR.");
  }

  if (/^data:image\//i.test(srcUrl)) {
    if (srcUrl.length > 13 * 1024 * 1024) {
      throw new Error("This image is too large (max 10 MB).");
    }
    return srcUrl;
  }

  if (!/^https?:/i.test(srcUrl)) {
    throw new Error(
      "This image URL cannot be read by the extension. Try an image loaded over http(s)."
    );
  }

  const response = await fetch(srcUrl, {
    method: "GET",
    credentials: "omit",
    cache: "force-cache",
    signal: AbortSignal.timeout(30_000)
  });

  if (!response.ok) {
    throw new Error("Could not load the image (HTTP " + response.status + ").");
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (contentType && !contentType.startsWith("image/")) {
    throw new Error("That URL did not return an image.");
  }
  if (contentType.includes("svg")) {
    throw new Error("SVG images are not supported for OCR.");
  }

  const blob = await response.blob();
  if (!blob.size) throw new Error("The image was empty.");
  if (blob.size > 10 * 1024 * 1024) {
    throw new Error("This image is too large (max 10 MB).");
  }

  const blobType = (blob.type || "").toLowerCase();
  if (blobType && !blobType.startsWith("image/")) {
    throw new Error("That URL did not return an image.");
  }
  if (blobType.includes("svg")) {
    throw new Error("SVG images are not supported for OCR.");
  }

  return prepareImageDataUrl(blob);
}

async function prepareImageDataUrl(blob: Blob): Promise<string> {
  if (blob.size <= 1.5 * 1024 * 1024) {
    return blobToDataUrl(blob);
  }

  try {
    if (
      typeof createImageBitmap !== "function" ||
      typeof OffscreenCanvas !== "function"
    ) {
      return blobToDataUrl(blob);
    }

    const bitmap = await createImageBitmap(blob);
    const maxDimension = 1800;
    const scale = Math.min(
      1,
      maxDimension / Math.max(bitmap.width || 1, bitmap.height || 1)
    );

    if (scale >= 1) {
      bitmap.close();
      return blobToDataUrl(blob);
    }

    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale))
    );
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return blobToDataUrl(blob);
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const converted = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: 0.92
    });

    return blobToDataUrl(converted);
  } catch {
    return blobToDataUrl(blob);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () =>
      reject(reader.error || new Error("Could not read the image."));
    reader.readAsDataURL(blob);
  });
}
