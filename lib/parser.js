(function (root) {
  "use strict";

  const MARKER_SOURCE = "<<<\\s*(\\d+)\\s*>>>";

  function cleanTranslation(value) {
    let text = String(value == null ? "" : value);
    text = text.replace(/\u0000/g, "").trim();

    // Some models wrap the answer in a code fence despite instructions.
    text = text.replace(/^```[a-zA-Z0-9_-]*\s*\n?/, "");
    text = text.replace(/\n?```\s*$/, "");

    // A few models prepend a label.
    text = text.replace(/^(?:translation|translated text)\s*:\s*/i, "");

    return text.trim();
  }

  class MarkerParser {
    constructor(blockIds) {
      this.blockIds = Array.isArray(blockIds) ? blockIds.slice() : [];
      this.buffer = "";
      this.currentIndex = null;
      this.contentStart = 0;
      this.scanPos = 0;
      this.finalized = new Set();
    }

    push(delta) {
      this.buffer += String(delta == null ? "" : delta);

      const updates = [];
      const re = new RegExp(MARKER_SOURCE, "g");
      re.lastIndex = this.scanPos;

      let match;
      while ((match = re.exec(this.buffer))) {
        const index = Number(match[1]);

        if (this.currentIndex !== null) {
          const text = cleanTranslation(this.buffer.slice(this.contentStart, match.index));
          updates.push({
            index: this.currentIndex,
            blockId: this.blockIds[this.currentIndex - 1],
            text,
            final: true
          });
          if (text) this.finalized.add(this.currentIndex);
        }

        this.currentIndex = index;
        this.contentStart = match.index + match[0].length;
        this.scanPos = this.contentStart;
      }

      if (this.currentIndex !== null) {
        updates.push({
          index: this.currentIndex,
          blockId: this.blockIds[this.currentIndex - 1],
          text: cleanTranslation(this.buffer.slice(this.contentStart)),
          final: false
        });
      }

      return updates.filter((update) => update.blockId);
    }

    end() {
      const updates = [];

      if (this.currentIndex !== null) {
        const text = cleanTranslation(this.buffer.slice(this.contentStart));
        updates.push({
          index: this.currentIndex,
          blockId: this.blockIds[this.currentIndex - 1],
          text,
          final: true
        });
        if (text) this.finalized.add(this.currentIndex);
      } else if (this.blockIds.length === 1) {
        // A single-segment batch is the one case where a plain response is usable.
        const text = cleanTranslation(this.buffer);
        if (text) {
          updates.push({ index: 1, blockId: this.blockIds[0], text, final: true });
          this.finalized.add(1);
        }
      }

      const missing = [];
      for (let i = 1; i <= this.blockIds.length; i += 1) {
        if (!this.finalized.has(i)) missing.push(this.blockIds[i - 1]);
      }

      return { updates, missing };
    }
  }

  root.SubtranslateParser = { MarkerParser, cleanTranslation };
})(typeof globalThis !== "undefined" ? globalThis : this);
