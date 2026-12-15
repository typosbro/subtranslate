import type { Settings } from "../types";

export async function readApiKey(): Promise<string> {
  const stored = (await browser.storage.local.get(["apiKey"])) as Partial<Settings>;
  return normalizeKey(stored.apiKey);
}

export function normalizeKey(value: unknown): string {
  return String(value == null ? "" : value)
    .trim()
    .replace(/^Bearer\s+/i, "");
}
