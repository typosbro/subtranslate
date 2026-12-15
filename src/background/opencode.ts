import { CHAT_URL } from "./config";
import { apiError, errorFromPayload } from "./errors";
import { asRecord, messageContent, payloadUsage } from "./payloads";

export interface ChatTextPart {
  type: "text";
  text: string;
}

export interface ChatImagePart {
  type: "image_url";
  image_url: { url: string };
}

export type ChatContentPart = ChatTextPart | ChatImagePart;

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
}

export interface ChatCompletionOptions {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  sessionId: string;
  timeoutMs?: number;
}

export interface ChatCompletionResult {
  text: string;
  usage: unknown;
}

/**
 * Non-streaming Chat Completions call against OpenCode Go.
 * Used for selection, image, and test requests.
 */
export async function chatCompletion(
  options: ChatCompletionOptions
): Promise<ChatCompletionResult> {
  const response = await fetch(CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + options.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
      "x-opencode-session": options.sessionId || "ses_" + crypto.randomUUID()
    },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: false
    }),
    signal: AbortSignal.timeout(options.timeoutMs || 60_000),
    credentials: "omit",
    cache: "no-store"
  });

  if (!response.ok) throw await apiError(response);

  const payload: unknown = await response.json();
  if (asRecord(payload)?.error) throw errorFromPayload(payload);

  const text = String(messageContent(payload) || "").trim();
  if (!text) throw new Error("The model returned an empty response.");

  return { text, usage: payloadUsage(payload) };
}
