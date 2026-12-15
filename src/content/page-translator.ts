import type {
  ContentStatus,
  Settings,
  TranslateBatchRequest
} from "../types";
import { MAX_BATCH_BLOCKS, MAX_BATCH_CHARS, TRANSLATION_CLASS } from "./constants";
import { isOurMutation, scan } from "./extractor";
import { isPortEvent } from "./messages";
import { clearToast, showToast } from "./toast";
import type { Block, PageState } from "./types";

/**
 * Owns page translation: lifecycle, viewport queue, port protocol, streaming
 * output, cache-aware re-queueing, and status reporting.
 */
export class PageTranslator {
  private readonly state: PageState;

  constructor() {
    this.state = {
      active: false,
      blocks: new Map(),
      byEl: new WeakMap(),
      seen: new WeakSet(),
      queue: [],
      nextId: 1,
      io: null,
      mo: null,
      shadowRoots: new Set(),
      translationNodes: new Set(),
      queueBlock: (block) => {
        this.queueBlock(block);
      },
      processing: false,
      current: null,
      requestSeq: 0,
      port: null,
      scanTimer: null,
      flushTimer: null,
      lastError: null,
      lastSettings: null,
      pageLang: "",
      sessionId: ""
    };
  }

  async toggle(): Promise<void> {
    if (this.state.active) await this.stop();
    else await this.start();
  }

  async start(): Promise<void> {
    if (this.state.active) return;
    clearToast();

    const settings = (await browser.storage.local.get([
      "apiKey",
      "model",
      "targetLang"
    ])) as Settings;
    if (this.state.active) return;

    if (!settings.apiKey) {
      this.state.lastError = "Add your OpenCode Go API key in Subtranslate settings.";
      showToast(this.state.lastError);
      return;
    }
    if (!settings.model) {
      this.state.lastError = "Choose a model in Subtranslate settings.";
      showToast(this.state.lastError);
      return;
    }
    if (!settings.targetLang) {
      this.state.lastError = "Choose a target language in Subtranslate settings.";
      showToast(this.state.lastError);
      return;
    }

    this.resetState();
    this.state.active = true;
    this.state.lastSettings = settings;
    this.state.pageLang = document.documentElement.lang || "";
    this.state.sessionId = "ses_" + crypto.randomUUID();

    if (typeof IntersectionObserver === "function") {
      this.state.io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const target = entry.target;
            if (!(target instanceof HTMLElement)) continue;
            const block = this.state.byEl.get(target);
            if (block) this.queueBlock(block);
          }
        },
        { rootMargin: "800px 0px", threshold: 0 }
      );
    }

    this.state.mo = new MutationObserver((mutations) => {
      if (!this.state.active) return;
      if (mutations.every(isOurMutation)) return;
      this.scheduleScan();
    });
    this.state.mo.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    scan(document.documentElement, this.state);
    showToast(
      this.state.blocks.size
        ? "Translating page…"
        : "No translatable text found on this page."
    );
  }

  async stop(): Promise<void> {
    if (!this.state.active && !this.state.blocks.size) return;

    this.state.active = false;
    this.state.processing = false;
    this.clearCurrentTimer();
    this.state.current = null;
    this.state.lastError = null;

    if (this.state.flushTimer) {
      clearTimeout(this.state.flushTimer);
      this.state.flushTimer = null;
    }
    if (this.state.scanTimer) {
      clearTimeout(this.state.scanTimer);
      this.state.scanTimer = null;
    }
    this.state.io?.disconnect();
    this.state.io = null;
    this.state.mo?.disconnect();
    this.state.mo = null;

    if (this.state.port) {
      try {
        this.state.port.disconnect();
      } catch {
        // Ignore.
      }
      this.state.port = null;
    }

    clearToast();
    for (const node of this.state.translationNodes) node.remove();
    this.state.translationNodes.clear();
    document
      .querySelectorAll<HTMLElement>("." + TRANSLATION_CLASS)
      .forEach((node) => node.remove());

    this.resetState();
    this.state.lastSettings = null;
    this.state.pageLang = "";
    this.state.sessionId = "";
  }

  getStatus(): ContentStatus {
    let translated = 0;
    for (const block of this.state.blocks.values()) {
      if (block.done) translated += 1;
    }

    return {
      ok: true,
      active: this.state.active,
      total: this.state.blocks.size,
      translated,
      pending: this.state.queue.length + (this.state.current?.batch.length ?? 0),
      processing: this.state.processing,
      model: this.state.lastSettings?.model ?? null,
      targetLang: this.state.lastSettings?.targetLang ?? null,
      pageLang: this.state.pageLang || document.documentElement.lang || null,
      error: this.state.lastError,
      pageTitle: document.title,
      url: location.href
    };
  }

  async retryBlock(id: number): Promise<void> {
    if (!this.state.active) return;

    let block: Block | null = null;
    for (const candidate of this.state.blocks.values()) {
      if (candidate.id === id) {
        block = candidate;
        break;
      }
    }
    if (!block || !block.el.isConnected) return;

    if (block.translationEl) {
      this.state.translationNodes.delete(block.translationEl);
      block.translationEl.remove();
      block.translationEl = null;
    }

    block.done = false;
    block.failed = false;
    block.reinsertCount = 0;
    block.translating = false;
    block.queued = false;
    this.queueBlock(block);
  }

  private resetState(): void {
    this.state.blocks.clear();
    this.state.byEl = new WeakMap();
    this.state.seen = new WeakSet();
    this.state.queue = [];
    this.state.nextId = 1;
    this.state.processing = false;
    this.state.current = null;
    this.state.lastError = null;
    this.state.shadowRoots.clear();
    this.state.translationNodes.clear();
  }

  private scheduleScan(): void {
    if (this.state.scanTimer) return;

    const run = (): void => {
      this.state.scanTimer = null;
      if (this.state.active) scan(document.documentElement, this.state);
    };

    this.state.scanTimer = setTimeout(() => {
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(run, { timeout: 1000 });
      } else {
        run();
      }
    }, 350);
  }

  private queueBlock(block: Block): void {
    if (
      !this.state.active ||
      block.done ||
      block.queued ||
      block.translating ||
      block.failed
    ) {
      return;
    }

    block.queued = true;
    this.state.queue.push(block);
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.state.flushTimer || this.state.processing) return;
    this.state.flushTimer = setTimeout(() => {
      this.state.flushTimer = null;
      void this.flush();
    }, 140);
  }

  private async flush(): Promise<void> {
    if (!this.state.active || this.state.processing) return;

    const settings = (await browser.storage.local.get([
      "apiKey",
      "model",
      "targetLang"
    ])) as Settings;
    if (!this.state.active) return;

    const model = settings.model;
    const targetLang = settings.targetLang;
    if (!settings.apiKey || !model || !targetLang) {
      this.state.lastError = !settings.apiKey
        ? "Add your OpenCode Go API key in Subtranslate settings."
        : "Choose a model and target language in Subtranslate settings.";
      showToast(this.state.lastError);
      return;
    }

    this.state.lastSettings = settings;

    const batch: Block[] = [];
    let chars = 0;

    while (this.state.queue.length && batch.length < MAX_BATCH_BLOCKS) {
      const block = this.state.queue.shift();
      if (
        !block ||
        block.done ||
        block.translating ||
        block.failed ||
        !block.el.isConnected
      ) {
        continue;
      }

      if (batch.length && chars + block.text.length > MAX_BATCH_CHARS) {
        this.state.queue.unshift(block);
        break;
      }

      batch.push(block);
      chars += block.text.length;
    }

    if (!batch.length) return;

    const requestId = String(++this.state.requestSeq);
    this.state.processing = true;
    this.state.current = { requestId, batch, timeout: null };
    for (const block of batch) {
      block.translating = true;
      block.queued = false;
    }

    const port = this.ensurePort();
    if (!port) {
      this.failBatch(
        batch,
        "Could not connect to the extension background. Reload the page and try again."
      );
      return;
    }

    try {
      const request: TranslateBatchRequest = {
        type: "translateBatch",
        requestId,
        blocks: batch.map((block) => ({ id: block.id, text: block.text })),
        model,
        targetLang,
        sessionId: this.state.sessionId
      };
      port.postMessage(request);

      if (this.state.current?.requestId === requestId) {
        this.state.current.timeout = setTimeout(() => {
          if (this.state.current?.requestId !== requestId) return;
          try {
            port.postMessage({ type: "abort", requestId });
          } catch {
            // Ignore.
          }
          this.failBatch(
            batch,
            "Translation timed out. Try again or choose a faster model."
          );
        }, 180_000);
      }
    } catch {
      this.state.port = null;
      this.failBatch(
        batch,
        "The extension background disconnected. Reload the page and try again."
      );
    }
  }

  private clearCurrentTimer(): void {
    if (!this.state.current?.timeout) return;
    clearTimeout(this.state.current.timeout);
    this.state.current.timeout = null;
  }

  private ensurePort(): browser.runtime.Port | null {
    if (this.state.port) return this.state.port;

    try {
      const port = browser.runtime.connect({ name: "subtranslate" });
      port.onMessage.addListener((message: unknown) => {
        this.handlePortMessage(message);
      });
      port.onDisconnect.addListener(() => {
        if (this.state.port === port) this.state.port = null;
        if (this.state.active && this.state.processing) {
          this.failBatch(
            this.state.current?.batch ?? [],
            "Lost the extension background. Reload the page and try again."
          );
        }
      });
      this.state.port = port;
      return port;
    } catch {
      return null;
    }
  }

  private handlePortMessage(message: unknown): void {
    if (!isPortEvent(message)) return;

    const current = this.state.current;
    if (!current || message.requestId !== current.requestId) return;

    switch (message.type) {
      case "translation": {
        const block = current.batch.find((item) => item.id === message.id);
        if (!block || !message.text) return;

        clearToast();
        this.renderTranslation(block, message.text);
        if (message.final && !block.done) {
          block.done = true;
          block.translating = false;
          block.failed = false;
        }
        if (this.state.lastError) this.state.lastError = null;
        return;
      }
      case "missing": {
        for (const id of message.ids) {
          const block = current.batch.find((item) => item.id === id);
          if (!block) continue;
          block.translating = false;
          block.failed = true;
          this.showBlockError(block, "The model skipped this paragraph.");
        }
        return;
      }
      case "batchDone": {
        for (const block of current.batch) block.translating = false;
        this.clearCurrentTimer();
        this.state.processing = false;
        this.state.current = null;
        this.scheduleFlush();
        return;
      }
      case "batchError": {
        this.state.lastError = message.error || "Translation failed.";
        this.failBatch(current.batch, this.state.lastError);
        return;
      }
    }
  }

  private failBatch(batch: Block[], message: string): void {
    for (const block of batch) {
      block.translating = false;
      block.failed = true;
    }

    this.clearCurrentTimer();
    this.state.processing = false;
    this.state.current = null;
    this.state.lastError = message || "Translation failed.";
    showToast(this.state.lastError);
  }

  private renderTranslation(block: Block, text: string): void {
    if (!block.el.isConnected) return;

    let node = block.translationEl;
    if (!node || !node.isConnected) {
      if (node) this.state.translationNodes.delete(node);
      node = document.createElement("div");
      node.className = TRANSLATION_CLASS;
      node.setAttribute("dir", "auto");
      node.setAttribute("translate", "no");
      node.setAttribute("data-llmtr-id", String(block.id));
      node.title = "Double-click to copy this translation";
      if (this.state.lastSettings?.targetLang) {
        node.setAttribute("lang", this.state.lastSettings.targetLang);
      }
      node.style.cssText = [
        "display:block",
        "font:inherit",
        "color:inherit",
        "opacity:0.82",
        "line-height:1.55",
        "margin:0.3em 0 0.65em",
        "padding:0",
        "border:0",
        "background:transparent",
        "white-space:pre-wrap",
        "overflow-wrap:anywhere"
      ].join(";");

      if (
        block.el.tagName === "LI" ||
        block.el.tagName === "TD" ||
        block.el.tagName === "TH"
      ) {
        block.el.appendChild(node);
      } else {
        block.el.insertAdjacentElement("afterend", node);
      }

      block.translationEl = node;
      this.state.translationNodes.add(node);
    }

    node.classList.remove("llmtr-error");
    node.replaceChildren(document.createTextNode(text));
    node.setAttribute("data-llmtr-state", "translated");
  }

  private showBlockError(block: Block, message: string): void {
    if (!block.el.isConnected) return;

    let node = block.translationEl;
    if (!node || !node.isConnected) {
      if (node) this.state.translationNodes.delete(node);
      node = document.createElement("div");
      node.className = TRANSLATION_CLASS + " llmtr-error";
      node.setAttribute("dir", "auto");
      node.setAttribute("translate", "no");
      node.setAttribute("data-llmtr-id", String(block.id));
      node.style.cssText = [
        "display:block",
        "font:inherit",
        "color:inherit",
        "opacity:0.7",
        "line-height:1.45",
        "margin:0.25em 0 0.6em",
        "padding:0.25em 0.55em",
        "border-left:2px solid rgba(220,80,80,0.55)",
        "background:rgba(220,80,80,0.06)",
        "white-space:pre-wrap",
        "overflow-wrap:anywhere"
      ].join(";");

      if (
        block.el.tagName === "LI" ||
        block.el.tagName === "TD" ||
        block.el.tagName === "TH"
      ) {
        block.el.appendChild(node);
      } else {
        block.el.insertAdjacentElement("afterend", node);
      }

      block.translationEl = node;
      this.state.translationNodes.add(node);
    }

    node.className = TRANSLATION_CLASS + " llmtr-error";

    const label = document.createElement("span");
    label.textContent = "Translation failed — " + message + " ";

    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Retry";
    button.style.cssText = [
      "font:inherit",
      "font-size:0.9em",
      "padding:0",
      "border:0",
      "background:transparent",
      "color:#0ea5e9",
      "text-decoration:underline",
      "cursor:pointer"
    ].join(";");
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void this.retryBlock(block.id);
    });

    node.replaceChildren(label, button);
  }
}
