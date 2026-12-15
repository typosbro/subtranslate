export const MODEL_CACHE_VERSION = 1;

export interface Model {
  id: string;
  name: string;
  description: string;
  type: string;
  family: string;
  context: number | null;
  maxOutput: number | null;
  inputPrice: number | null;
  outputPrice: number | null;
  goMonthly: number | null;
  featured: boolean;
  limitedRegions: boolean;
  training: boolean;
  zdr: boolean;
  vision: boolean;
  reasoning: boolean;
  structuredOutput: boolean;
  temperature: boolean;
  released: string | null;
  updated: string | null;
  cacheVersion: number;
}

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

export function normalizeModel(rawValue: unknown): Model | null {
  const raw = record(rawValue);
  if (!raw || typeof raw.id !== "string") return null;

  const go = record(raw.go) ?? {};
  const monthly = record(go.monthly_usage) ?? {};
  const cost = record(raw.cost);
  const textCost = record(cost?.text);
  const inputCost = record(textCost?.input);
  const outputCost = record(textCost?.output);
  const limit = record(raw.limit);
  const capabilities = record(raw.capabilities);
  const reasoning = record(capabilities?.reasoning);
  const inputModalities = array(record(raw.modalities)?.input);

  const type = typeof raw.type === "string" ? raw.type : "chat";

  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name : raw.id,
    description: typeof raw.description === "string" ? raw.description : "",
    type,
    family: typeof raw.family === "string" ? raw.family : "",
    context: numberOrNull(limit?.context),
    maxOutput: numberOrNull(limit?.output),
    inputPrice: numberOrNull(inputCost?.price),
    outputPrice: numberOrNull(outputCost?.price),
    goMonthly: numberOrNull(monthly.go),
    featured: go.featured === true,
    limitedRegions: go.limited_regions === true,
    training: go.training === true,
    zdr: go.zdr === true,
    vision: inputModalities.some((modality) =>
      String(modality).toLowerCase().startsWith("image")
    ),
    reasoning: reasoning?.supported === true,
    structuredOutput: capabilities?.structured_output === true,
    temperature: capabilities?.temperature === true,
    released: stringOrNull(raw.release_date),
    updated: stringOrNull(raw.last_updated),
    cacheVersion: MODEL_CACHE_VERSION
  };
}

export function normalizeModels(payload: unknown): Model[] {
  const root = record(payload);
  const list = Array.isArray(payload)
    ? payload
    : root
      ? array(root.data).length
        ? array(root.data)
        : array(root.models)
      : [];

  const byId = new Map<string, Model>();

  for (const raw of list) {
    const model = normalizeModel(raw);
    if (!model) continue;

    // Embedding / decision / image models are not chat models.
    if (model.type && model.type !== "chat") continue;

    // Free / contributor chat models only work inside OpenCode itself; API keys
    // get HTTP 403. Usable Go models always carry a positive monthly allowance.
    if (model.goMonthly == null || model.goMonthly <= 0) continue;

    byId.set(model.id, model);
  }

  return [...byId.values()].sort(compareModels);
}

export function compareModels(a: Model, b: Model): number {
  const aOut = a.outputPrice ?? Infinity;
  const bOut = b.outputPrice ?? Infinity;
  if (aOut !== bOut) return aOut - bOut;

  const aIn = a.inputPrice ?? Infinity;
  const bIn = b.inputPrice ?? Infinity;
  if (aIn !== bIn) return aIn - bIn;

  return a.name.localeCompare(b.name);
}

export function isCheap(model: Model | null | undefined): boolean {
  return model != null && model.outputPrice != null && model.outputPrice <= 0.6;
}

export function formatPrice(value: number | null): string {
  if (value == null) return "—";
  if (value === 0) return "free";
  if (value < 0.01) return "$" + value.toFixed(4);
  return "$" + value.toFixed(2);
}

export function formatContext(tokens: number | null): string {
  if (!tokens) return "—";
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return (Number.isInteger(millions) ? millions : millions.toFixed(1)) + "M ctx";
  }
  if (tokens >= 1000) return Math.round(tokens / 1000) + "K ctx";
  return tokens + " ctx";
}

export function shortSummary(model: Model | null | undefined): string {
  if (!model) return "";
  const bits: string[] = [];
  if (model.inputPrice != null || model.outputPrice != null) {
    bits.push(
      formatPrice(model.inputPrice) +
        " in / " +
        formatPrice(model.outputPrice) +
        " out"
    );
  }
  if (model.context) bits.push(formatContext(model.context));
  return bits.join(" · ");
}
