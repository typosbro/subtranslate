/**
 * Reads an SSE stream, calling `onData` for each event's joined `data:` payload.
 * Returning `true` from `onData` stops reading early (`[DONE]`).
 */
export async function consumeSSE(
  body: ReadableStream<Uint8Array>,
  onData: (data: string) => boolean,
  signal: AbortSignal
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processRawEvent = (raw: string): boolean => {
    const dataLines: string[] = [];
    for (const line of raw.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).replace(/^ /, ""));
      }
    }
    if (!dataLines.length) return false;
    return onData(dataLines.join("\n")) === true;
  };

  try {
    while (true) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");

      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

      let index: number;
      while ((index = buffer.indexOf("\n\n")) !== -1) {
        const raw = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (processRawEvent(raw)) return;
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) processRawEvent(buffer);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore.
    }
  }
}
