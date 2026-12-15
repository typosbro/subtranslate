import { languageName } from "../lib/languages";
import type { RuntimeRequest, TranslateTextResult } from "../types";
import { cacheGet, cacheKey, cachePut } from "./cache";
import { readApiKey } from "./credentials";
import { chatCompletion } from "./opencode";

/**
 * Translates selected text (one non-streaming request) and caches by
 * model + target language + source text.
 */
export async function handleTranslateText(
  message: Extract<RuntimeRequest, { type: "translateText" }>
): Promise<TranslateTextResult> {
  const apiKey = await readApiKey();
  if (!apiKey) {
    throw new Error("Add your OpenCode Go API key in Subtranslate settings.");
  }

  const text = String(message.text || "").trim();
  const model = String(message.model || "").trim();
  const targetLang = String(message.targetLang || "").trim();

  if (!text) throw new Error("No text was selected.");
  if (!model) throw new Error("Choose a model in Subtranslate settings.");
  if (!targetLang) {
    throw new Error("Choose a target language in Subtranslate settings.");
  }
  if (text.length > 8000) {
    throw new Error("This selection is too long (max 8,000 characters).");
  }

  const cacheId = await cacheKey(model, targetLang, text);
  const cached = await cacheGet(cacheId);
  if (cached) return { ok: true, text: cached, model, cached: true };

  const target = languageName(targetLang);
  const result = await chatCompletion({
    apiKey,
    model,
    sessionId: "ses_" + crypto.randomUUID(),
    messages: [
      {
        role: "system",
        content: [
          "You are a precise translation engine.",
          "Translate the user's text into " + target + ".",
          "Output only the translation, preserving line breaks and reading order.",
          "Preserve names, numbers, URLs, and code.",
          "If the text is already in " + target + ", return it unchanged.",
          "Do not explain, label, or use markdown."
        ].join("\n")
      },
      { role: "user", content: text }
    ]
  });

  await cachePut(cacheId, result.text);
  return { ok: true, text: result.text, model, usage: result.usage };
}
