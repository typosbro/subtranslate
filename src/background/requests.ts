import { errorMessage } from "../lib/errors";
import {
  isRecord,
  type AbortRequest,
  type BlockPayload,
  type PortRequest,
  type RuntimeRequest,
  type RuntimeResult
} from "../types";
import type { InternalBlock } from "./types";

export function asRuntimeRequest(message: unknown): RuntimeRequest | null {
  if (!isRecord(message) || typeof message.type !== "string") return null;

  switch (message.type) {
    case "fetchModels":
      return {
        type: "fetchModels",
        apiKey: typeof message.apiKey === "string" ? message.apiKey : undefined,
        force: message.force === true
      };
    case "testModel":
      return {
        type: "testModel",
        apiKey: typeof message.apiKey === "string" ? message.apiKey : undefined,
        model: typeof message.model === "string" ? message.model : undefined
      };
    case "translateText":
      return {
        type: "translateText",
        text: typeof message.text === "string" ? message.text : "",
        model: typeof message.model === "string" ? message.model : undefined,
        targetLang:
          typeof message.targetLang === "string" ? message.targetLang : undefined
      };
    case "translateImage":
      return {
        type: "translateImage",
        srcUrl: typeof message.srcUrl === "string" ? message.srcUrl : "",
        model: typeof message.model === "string" ? message.model : undefined,
        targetLang:
          typeof message.targetLang === "string" ? message.targetLang : undefined
      };
    default:
      return null;
  }
}

export function asPortRequest(message: unknown): PortRequest | null {
  if (!isRecord(message) || typeof message.type !== "string") return null;

  if (message.type === "translateBatch") {
    const requestId =
      typeof message.requestId === "string" ? message.requestId : "";
    if (!requestId) return null;
    return {
      type: "translateBatch",
      requestId,
      blocks: Array.isArray(message.blocks)
        ? (message.blocks as BlockPayload[])
        : [],
      model: typeof message.model === "string" ? message.model : "",
      targetLang:
        typeof message.targetLang === "string" ? message.targetLang : "",
      sessionId:
        typeof message.sessionId === "string" ? message.sessionId : ""
    };
  }

  if (message.type === "abort") {
    return typeof message.requestId === "string"
      ? ({ type: "abort", requestId: message.requestId } satisfies AbortRequest)
      : null;
  }

  return null;
}

export function sanitizeBlocks(blocks: unknown): InternalBlock[] {
  if (!Array.isArray(blocks)) return [];

  return blocks
    .filter(
      (block): block is BlockPayload =>
        isRecord(block) &&
        typeof block.id === "number" &&
        typeof block.text === "string"
    )
    .map((block) => ({ id: block.id, text: block.text.trim() }))
    .filter((block) => block.text.length > 0)
    .slice(0, 12);
}

export function fail(error: unknown): RuntimeResult {
  return { ok: false, error: errorMessage(error) };
}
