import type { Model } from "./lib/models";

export interface Settings {
  apiKey?: string;
  model?: string;
  targetLang?: string;
  models?: Model[];
  modelsFetchedAt?: number;
  modelsKey?: string;
}

export interface BlockPayload {
  id: number;
  text: string;
}

/* -------------------------------------------------------------------------- */
/* Extension runtime messages                                                  */
/* -------------------------------------------------------------------------- */

export type RuntimeRequest =
  | { type: "fetchModels"; apiKey?: string; force?: boolean }
  | { type: "testModel"; apiKey?: string; model?: string }
  | {
      type: "translateText";
      text: string;
      model?: string;
      targetLang?: string;
    }
  | {
      type: "translateImage";
      srcUrl: string;
      model?: string;
      targetLang?: string;
    };

export interface FetchModelsResult {
  ok: boolean;
  models?: Model[];
  cached?: boolean;
  fetchedAt?: number;
  warning?: string;
  error?: string;
}

export interface TestModelResult {
  ok: boolean;
  text?: string;
  error?: string;
}

export interface TranslateTextResult {
  ok: boolean;
  text?: string;
  model?: string;
  cached?: boolean;
  usage?: unknown;
  error?: string;
}

export interface TranslateImageResult extends TranslateTextResult {}

export type RuntimeResult =
  | FetchModelsResult
  | TestModelResult
  | TranslateTextResult
  | TranslateImageResult;

/* -------------------------------------------------------------------------- */
/* Content-script control messages                                             */
/* -------------------------------------------------------------------------- */

export type ContentRequest =
  | { type: "ping" }
  | { type: "getStatus" }
  | { type: "toggle" }
  | { type: "start" }
  | { type: "stop" }
  | { type: "retry"; id: number }
  | { type: "translateSelection"; text: string }
  | { type: "translateImage"; srcUrl: string }
  | { type: "closePanel" };

export interface ContentStatus {
  ok: true;
  active: boolean;
  total: number;
  translated: number;
  pending: number;
  processing: boolean;
  model: string | null;
  targetLang: string | null;
  pageLang: string | null;
  error: string | null;
  pageTitle: string;
  url: string;
}

export type ContentResponse = { ok: true } | ContentStatus;

/* -------------------------------------------------------------------------- */
/* Streaming port                                                              */
/* -------------------------------------------------------------------------- */

export interface TranslateBatchRequest {
  type: "translateBatch";
  requestId: string;
  blocks: BlockPayload[];
  model: string;
  targetLang: string;
  sessionId: string;
}

export interface AbortRequest {
  type: "abort";
  requestId: string;
}

export type PortRequest = TranslateBatchRequest | AbortRequest;

export interface TranslationEvent {
  type: "translation";
  requestId: string;
  id: number;
  text: string;
  final: boolean;
  cached?: boolean;
}

export interface MissingEvent {
  type: "missing";
  requestId: string;
  ids: number[];
}

export interface BatchDoneEvent {
  type: "batchDone";
  requestId: string;
  usage?: unknown;
  cached?: number;
  model?: string;
}

export interface BatchErrorEvent {
  type: "batchError";
  requestId: string;
  error: string;
  status?: number | null;
  code?: string | null;
}

export type PortEvent =
  | TranslationEvent
  | MissingEvent
  | BatchDoneEvent
  | BatchErrorEvent;

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
