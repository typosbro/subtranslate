const MARKER_SOURCE = "<<<\\s*(\\d+)\\s*>>>";

export interface ParserUpdate {
  index: number;
  blockId: number;
  text: string;
  final: boolean;
}

export interface ParserEnd {
  updates: ParserUpdate[];
  missing: number[];
}

export function cleanTranslation(value: unknown): string {
  let text = String(value ?? "");
  text = text.replace(/\u0000/g, "").trim();

  // Some models wrap the answer in a code fence despite instructions.
  text = text.replace(/^```[a-zA-Z0-9_-]*\s*\n?/, "");
  text = text.replace(/\n?```\s*$/, "");

  // A few models prepend a label.
  text = text.replace(/^(?:translation|translated text)\s*:\s*/i, "");

  return text.trim();
}

export class MarkerParser {
  private readonly blockIds: number[];
  private buffer = "";
  private currentIndex: number | null = null;
  private contentStart = 0;
  private scanPos = 0;
  private readonly finalized = new Set<number>();

  constructor(blockIds: number[]) {
    this.blockIds = [...blockIds];
  }

  push(delta: string): ParserUpdate[] {
    this.buffer += delta;

    const updates: ParserUpdate[] = [];
    const re = new RegExp(MARKER_SOURCE, "g");
    re.lastIndex = this.scanPos;

    let match: RegExpExecArray | null;
    while ((match = re.exec(this.buffer))) {
      const index = Number(match[1]);
      const previousId = this.blockIdFor(this.currentIndex);

      if (this.currentIndex !== null && previousId !== null) {
        const text = cleanTranslation(
          this.buffer.slice(this.contentStart, match.index)
        );
        updates.push({
          index: this.currentIndex,
          blockId: previousId,
          text,
          final: true
        });
        if (text) this.finalized.add(this.currentIndex);
      }

      this.currentIndex = index;
      this.contentStart = match.index + match[0].length;
      this.scanPos = this.contentStart;
    }

    const currentId = this.blockIdFor(this.currentIndex);
    if (this.currentIndex !== null && currentId !== null) {
      updates.push({
        index: this.currentIndex,
        blockId: currentId,
        text: cleanTranslation(this.buffer.slice(this.contentStart)),
        final: false
      });
    }

    return updates;
  }

  end(): ParserEnd {
    const updates: ParserUpdate[] = [];
    const currentId = this.blockIdFor(this.currentIndex);

    if (this.currentIndex !== null && currentId !== null) {
      const text = cleanTranslation(this.buffer.slice(this.contentStart));
      updates.push({
        index: this.currentIndex,
        blockId: currentId,
        text,
        final: true
      });
      if (text) this.finalized.add(this.currentIndex);
    } else if (this.blockIds.length === 1) {
      // A single-segment batch is the one case where a plain response is usable.
      const onlyId = this.blockIds[0];
      if (onlyId !== undefined) {
        const text = cleanTranslation(this.buffer);
        if (text) {
          updates.push({ index: 1, blockId: onlyId, text, final: true });
          this.finalized.add(1);
        }
      }
    }

    const missing: number[] = [];
    for (let i = 1; i <= this.blockIds.length; i += 1) {
      if (this.finalized.has(i)) continue;
      const id = this.blockIds[i - 1];
      if (id !== undefined) missing.push(id);
    }

    return { updates, missing };
  }

  private blockIdFor(index: number | null): number | null {
    if (index === null) return null;
    return this.blockIds[index - 1] ?? null;
  }
}
