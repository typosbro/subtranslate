import { errorMessage } from "../lib/errors";

export interface ApiError extends Error {
  status?: number;
  code?: string;
}

async function detailFromResponse(response: Response): Promise<string> {
  let raw = "";
  try {
    raw = await response.text();
  } catch {
    return "";
  }

  try {
    const payload: unknown = JSON.parse(raw);
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const record = payload as Record<string, unknown>;
      const errorBody =
        record.error && typeof record.error === "object"
          ? (record.error as Record<string, unknown>)
          : null;
      return (
        stringField(errorBody?.message) ||
        stringField(errorBody?.type) ||
        stringField(record.message)
      );
    }
  } catch {
    return raw.slice(0, 300);
  }

  return "";
}

export async function apiError(response: Response): Promise<ApiError> {
  const detail = await detailFromResponse(response);
  const error = new Error(
    detail || ("HTTP " + response.status + " " + response.statusText).trim()
  ) as ApiError;
  error.status = response.status;
  return error;
}

export function errorFromPayload(payload: unknown): ApiError {
  const record =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  const errorBody =
    record.error && typeof record.error === "object"
      ? (record.error as Record<string, unknown>)
      : record;

  const message =
    stringField(errorBody.message) ||
    stringField(errorBody.detail) ||
    stringField(errorBody.type) ||
    "The API returned an error.";
  const error = new Error(message) as ApiError;
  const status = Number(errorBody.status ?? errorBody.code);
  if (Number.isFinite(status) && status >= 400) error.status = status;
  return error;
}

export function friendlyError(error: unknown, status: number | null): string {
  if (status === 401) {
    return "OpenCode Go rejected the API key (401). Check it in Settings.";
  }
  if (status === 403) {
    return "This key cannot use that model (403). Check your Go plan or pick another model.";
  }
  if (status === 404) {
    return "Model not found (404). Refresh the model list and choose again.";
  }
  if (status === 402) {
    return "Go balance or billing limit reached (402). Check OpenCode Console.";
  }
  if (status === 429) {
    return "Go usage or rate limit reached (429). Wait, or choose another model.";
  }
  if (status && status >= 500) {
    return "OpenCode Go had a server error (HTTP " + status + "). Try again.";
  }
  if (error instanceof Error && error.name === "AbortError") {
    return "Translation was cancelled.";
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "Translation timed out. Try again or choose a faster model.";
  }
  return error instanceof Error ? error.message : "Translation failed.";
}

export function isRetryable(error: unknown): boolean {
  if (!error) return false;
  if (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  ) {
    return false;
  }

  const status = errorStatus(error);
  if (status === 429) return true;
  if (status !== null && status >= 500) return true;
  if (error instanceof TypeError) return true;
  return /network|fetch|timeout|temporar/i.test(errorMessage(error));
}

export function errorStatus(error: unknown): number | null {
  if (error instanceof Error) {
    const status = (error as ApiError).status;
    if (typeof status === "number") return status;
  }
  return null;
}

export function errorCode(error: unknown): string | null {
  if (error instanceof Error) {
    const code = (error as ApiError).code;
    if (typeof code === "string") return code;
  }
  return null;
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}
