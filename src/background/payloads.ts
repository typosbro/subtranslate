export function stringField(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function messageContent(payload: unknown): string | null {
  const record = asRecord(payload);
  const choices = Array.isArray(record?.choices) ? record.choices : [];
  const first = asRecord(choices[0]);
  const message = asRecord(first?.message);
  return typeof message?.content === "string" ? message.content : null;
}

export function deltaContent(payload: unknown): string | null {
  const record = asRecord(payload);
  const choices = Array.isArray(record?.choices) ? record.choices : [];
  const first = asRecord(choices[0]);
  const delta = asRecord(first?.delta);
  return typeof delta?.content === "string" ? delta.content : null;
}

export function payloadUsage(payload: unknown): unknown {
  const record = asRecord(payload);
  return record?.usage ?? null;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
