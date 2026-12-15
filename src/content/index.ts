import { errorMessage } from "../lib/errors";
import {
  isRecord,
  type BlockPayload,
  type ContentRequest,
  type ContentResponse,
  type ContentStatus,
  type PortEvent,
  type Settings,
  type TranslateBatchRequest
} from "../types";

const KNOWN_TEXT_TAGS = new Set([
  "P",
  "LI",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "FIGCAPTION",
  "TD",
  "TH",
  "DD",
  "DT",
  "SUMMARY"
]);

const CANDIDATE_SELECTOR = [
  "p",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "figcaption",
  "td",
  "th",
  "dd",
  "dt",
  "summary",
  "div",
  "section",
  "article",
  "main",
  "header",
  "aside",
  "figure",
  "details",
  "address",
  "form",
  "fieldset",
  "[role='paragraph']",
  "[role='heading']",
  "yt-attributed-string",
  "yt-formatted-string",
  "shreddit-post"
].join(",");

const NESTED_BLOCK_SELECTOR = [
  "p",
  "div",
  "section",
  "article",
  "main",
  "header",
  "footer",
  "aside",
  "nav",
  "figure",
  "figcaption",
  "details",
  "summary",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "blockquote",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "form",
  "fieldset",
  "address",
  "pre",
  "hr",
  "yt-attributed-string",
  "yt-formatted-string",
  "shreddit-post"
].join(",");

const SKIP_SELECTOR = [
  "script",
  "style",
  "noscript",
  "template",
  "code",
  "pre",
  "kbd",
  "samp",
  "textarea",
  "input",
  "select",
  "option",
  "button",
  "label",
  "svg",
  "math",
  "canvas",
  "iframe",
  "object",
  "embed",
  "video",
  "audio",
  "nav",
  "footer",
  "[role='navigation']",
  "[role='button']",
  "[role='menu']",
  "[role='menubar']",
  "[role='tablist']",
  "[role='toolbar']",
  "[role='menuitem']",
  "[role='option']",
  "[role='switch']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='slider']",
  "[role='spinbutton']",
  "[aria-hidden='true']",
  "[contenteditable]",
  "[translate='no']",
  ".notranslate",
  ".no-translate",
  ".llmtr-block",
  ".sr-only",
  ".visually-hidden",
  ".screen-reader-text",
  ".a11y-hidden",
  "#subtranslate-ui"
].join(",");

const MAX_BATCH_BLOCKS = 8;
const MAX_BATCH_CHARS = 3200;
const TRANSLATION_CLASS = "llmtr-block";
const UI_HOST_ID = "subtranslate-ui";

interface Block {
  id: number;
  el: HTMLElement;
  text: string;
  done: boolean;
  queued: boolean;
  translating: boolean;
  failed: boolean;
  reinsertCount: number;
  translationEl: HTMLDivElement | null;
}

interface CurrentBatch {
  requestId: string;
  batch: Block[];
  timeout: ReturnType<typeof setTimeout> | null;
}

interface ContentState {
  active: boolean;
  blocks: Map<number, Block>;
  byEl: WeakMap<HTMLElement, Block>;
  seen: WeakSet<HTMLElement>;
  queue: Block[];
  nextId: number;
  processing: boolean;
  current: CurrentBatch | null;
  requestSeq: number;
  port: browser.runtime.Port | null;
  io: IntersectionObserver | null;
  mo: MutationObserver | null;
  scanTimer: ReturnType<typeof setTimeout> | null;
  flushTimer: ReturnType<typeof setTimeout> | null;
  lastError: string | null;
  lastSettings: Settings | null;
  pageLang: string;
  sessionId: string;
  shadowRoots: Set<ShadowRoot>;
  translationNodes: Set<HTMLElement>;
  toastEl: HTMLDivElement | null;
  toastTimer: ReturnType<typeof setTimeout> | null;
}

interface ContentUi {
  host: HTMLDivElement | null;
  shadow: ShadowRoot | null;
  panel: HTMLElement | null;
  panelTitle: HTMLSpanElement | null;
  panelBody: HTMLDivElement | null;
  panelMeta: HTMLSpanElement | null;
  panelPreview: HTMLImageElement | null;
  panelClose: HTMLButtonElement | null;
  panelCopy: HTMLButtonElement | null;
  selectionButton: HTMLButtonElement | null;
  imageButton: HTMLButtonElement | null;
  selectionText: string;
  image: HTMLImageElement | null;
  imageSrc: string;
  imageTimer: ReturnType<typeof setTimeout> | null;
  hideImageTimer: ReturnType<typeof setTimeout> | null;
  lastImageProbe: number;
  panelText: string;
  requestSeq: number;
}

interface SelectionSnapshot {
  text: string;
  rect: DOMRect;
}

interface PanelOptions {
  loading?: string;
  previewSrc?: string;
  meta?: string;
}

const state: ContentState = {
  active: false,
  blocks: new Map(),
  byEl: new WeakMap(),
  seen: new WeakSet(),
  queue: [],
  nextId: 1,
  processing: false,
  current: null,
  requestSeq: 0,
  port: null,
  io: null,
  mo: null,
  scanTimer: null,
  flushTimer: null,
  lastError: null,
  lastSettings: null,
  pageLang: "",
  sessionId: "",
  shadowRoots: new Set(),
  translationNodes: new Set(),
  toastEl: null,
  toastTimer: null
};

const ui: ContentUi = {
  host: null,
  shadow: null,
  panel: null,
  panelTitle: null,
  panelBody: null,
  panelMeta: null,
  panelPreview: null,
  panelClose: null,
  panelCopy: null,
  selectionButton: null,
  imageButton: null,
  selectionText: "",
  image: null,
  imageSrc: "",
  imageTimer: null,
  hideImageTimer: null,
  lastImageProbe: 0,
  panelText: "",
  requestSeq: 0
};

browser.runtime.onMessage.addListener(
  (message: unknown): Promise<ContentResponse> | undefined => {
    const request = asContentRequest(message);
    if (!request) return undefined;

    switch (request.type) {
      case "ping":
        return Promise.resolve({ ok: true });
      case "getStatus":
        return Promise.resolve(getStatus());
      case "toggle":
        return toggle().then(getStatus);
      case "start":
        return start().then(getStatus);
      case "stop":
        return stop().then(getStatus);
      case "retry":
        return retryBlock(request.id).then(getStatus);
      case "translateSelection":
        return translateSelection(request.text).then(getStatus);
      case "translateImage":
        return translateImage(request.srcUrl).then(getStatus);
      case "closePanel":
        closePanel();
        return Promise.resolve({ ok: true });
    }
  }
);

/* -------------------------------------------------------------------------- */
/* Lifecycle                                                                  */
/* -------------------------------------------------------------------------- */

async function toggle(): Promise<void> {
  if (state.active) {
    await stop();
  } else {
    await start();
  }
}

async function start(): Promise<void> {
  if (state.active) return;
  clearToast();

  const settings = (await browser.storage.local.get([
    "apiKey",
    "model",
    "targetLang"
  ])) as Settings;
  if (state.active) return;

  if (!settings.apiKey) {
    state.lastError = "Add your OpenCode Go API key in Subtranslate settings.";
    showToast(state.lastError);
    return;
  }
  if (!settings.model) {
    state.lastError = "Choose a model in Subtranslate settings.";
    showToast(state.lastError);
    return;
  }
  if (!settings.targetLang) {
    state.lastError = "Choose a target language in Subtranslate settings.";
    showToast(state.lastError);
    return;
  }

  resetState();
  state.active = true;
  state.lastSettings = settings;
  state.pageLang = document.documentElement.lang || "";
  state.sessionId = "ses_" + crypto.randomUUID();

  if (typeof IntersectionObserver === "function") {
    state.io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const target = entry.target;
          if (!(target instanceof HTMLElement)) continue;
          const block = state.byEl.get(target);
          if (block) queueBlock(block);
        }
      },
      { rootMargin: "800px 0px", threshold: 0 }
    );
  }

  state.mo = new MutationObserver((mutations) => {
    if (!state.active) return;
    if (mutations.every(isOurMutation)) return;
    scheduleScan();
  });
  state.mo.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  scan(document.documentElement);

  if (!state.blocks.size) {
    showToast("No translatable text found on this page.");
  } else {
    showToast("Translating page…");
  }
}

async function stop(): Promise<void> {
  if (!state.active && !state.blocks.size) return;

  state.active = false;
  state.processing = false;
  clearCurrentTimer();
  state.current = null;
  state.lastError = null;

  if (state.flushTimer) {
    clearTimeout(state.flushTimer);
    state.flushTimer = null;
  }
  if (state.scanTimer) {
    clearTimeout(state.scanTimer);
    state.scanTimer = null;
  }
  if (state.io) {
    state.io.disconnect();
    state.io = null;
  }
  if (state.mo) {
    state.mo.disconnect();
    state.mo = null;
  }
  if (state.port) {
    try {
      state.port.disconnect();
    } catch {
      // Ignore.
    }
    state.port = null;
  }

  clearToast();
  for (const node of state.translationNodes) node.remove();
  state.translationNodes.clear();
  document
    .querySelectorAll<HTMLElement>("." + TRANSLATION_CLASS)
    .forEach((node) => node.remove());

  resetState();
  state.lastSettings = null;
  state.pageLang = "";
  state.sessionId = "";
}

function resetState(): void {
  state.blocks.clear();
  state.byEl = new WeakMap();
  state.seen = new WeakSet();
  state.queue = [];
  state.nextId = 1;
  state.processing = false;
  state.current = null;
  state.lastError = null;
  state.shadowRoots.clear();
  state.translationNodes.clear();
}

/* -------------------------------------------------------------------------- */
/* Scanning                                                                   */
/* -------------------------------------------------------------------------- */

function scan(root: Document | ShadowRoot | Element): void {
  if (!state.active) return;

  pruneDetachedBlocks();

  const candidates: Element[] = [];
  if (root instanceof Element && root.matches(CANDIDATE_SELECTOR)) {
    candidates.push(root);
  }

  if ("querySelectorAll" in root) {
    for (const element of root.querySelectorAll(CANDIDATE_SELECTOR)) {
      candidates.push(element);
    }
  }

  for (const element of candidates) consider(element);

  scanShadowRoots(root);
}

function scanShadowRoots(root: Document | ShadowRoot | Element): void {
  if (!("querySelectorAll" in root)) return;
  for (const host of root.querySelectorAll("*")) {
    if (host.shadowRoot) scanShadowRoot(host.shadowRoot);
  }
}

function scanShadowRoot(shadowRoot: ShadowRoot): void {
  if (!state.active) return;

  const host = shadowRoot.host;
  if (host.closest(SKIP_SELECTOR)) return;
  if (!isVisible(host)) return;

  if (!state.shadowRoots.has(shadowRoot)) {
    state.shadowRoots.add(shadowRoot);
    state.mo?.observe(shadowRoot, {
      childList: true,
      subtree: true
    });
  }

  scan(shadowRoot);
}

function pruneDetachedBlocks(): void {
  for (const [id, block] of state.blocks) {
    if (!block.el.isConnected) {
      state.blocks.delete(id);
      state.seen.delete(block.el);
      state.byEl.delete(block.el);
      state.io?.unobserve(block.el);
      if (block.translationEl) {
        block.translationEl.remove();
        state.translationNodes.delete(block.translationEl);
      }
      continue;
    }

    // Some SPA frameworks wipe sibling nodes. If the source is still present
    // but our translation disappeared, re-queue the block (a cache hit makes
    // this cheap).
    if (block.done && block.translationEl && !block.translationEl.isConnected) {
      block.reinsertCount = (block.reinsertCount || 0) + 1;
      state.translationNodes.delete(block.translationEl);
      block.translationEl = null;
      block.done = false;
      block.failed = block.reinsertCount > 2;
      block.translating = false;
      block.queued = false;

      if (!block.failed) queueBlock(block);
    }
  }
}

function consider(el: Element): void {
  if (!state.active || !(el instanceof HTMLElement)) return;
  if (state.seen.has(el)) return;
  if (state.byEl.has(el)) return;
  if (el.closest(SKIP_SELECTOR)) return;
  if (!isBlockLike(el)) return;

  if (hasAncestorBlock(el)) return;
  if (hasNestedBlock(el)) return;
  if (!isVisible(el)) return;

  const text = normalizeText(el.innerText);
  if (!isTranslatable(text)) return;
  if (!isWorthTranslating(el, text)) return;

  const block: Block = {
    id: state.nextId,
    el,
    text,
    done: false,
    queued: false,
    translating: false,
    failed: false,
    reinsertCount: 0,
    translationEl: null
  };

  state.nextId += 1;
  state.seen.add(el);
  state.byEl.set(el, block);
  state.blocks.set(block.id, block);

  if (state.io) {
    state.io.observe(el);
  } else {
    queueBlock(block);
  }
}

function hasAncestorBlock(el: HTMLElement): boolean {
  let parent = el.parentElement;
  while (parent) {
    if (state.byEl.has(parent)) return true;
    parent = parent.parentElement;
  }
  return false;
}

function hasNestedBlock(el: HTMLElement): boolean {
  for (const child of el.querySelectorAll(NESTED_BLOCK_SELECTOR)) {
    if (child === el) continue;
    if (child.closest(SKIP_SELECTOR)) continue;
    if (normalizeText(child instanceof HTMLElement ? child.innerText : child.textContent).length > 0) {
      return true;
    }
  }
  return false;
}

function isBlockLike(el: HTMLElement): boolean {
  if (KNOWN_TEXT_TAGS.has(el.tagName)) return true;
  if (
    el.matches(
      "[role='paragraph'], [role='heading'], yt-attributed-string, yt-formatted-string"
    )
  ) {
    return true;
  }

  const display = getComputedStyle(el).display;
  return display !== "inline" && display !== "contents" && display !== "none";
}

function isWorthTranslating(el: HTMLElement, text: string): boolean {
  if (KNOWN_TEXT_TAGS.has(el.tagName)) return true;

  if (
    el.matches(
      "[role='button'], [role='menuitem'], [role='tab'], [role='option'], [role='switch'], [role='checkbox'], [role='radio']"
    )
  ) {
    return false;
  }

  const hasControls = !!el.querySelector(
    "button, input, select, textarea, [role='button'], [role='menuitem'], [role='tab']"
  );

  if (hasControls && text.length < 24) return false;
  if (text.length >= 12) return true;
  if (el.getAttribute("dir") === "auto") return true;

  const hint = [
    el.id,
    el.getAttribute("class") || "",
    el.getAttribute("data-testid") || "",
    el.getAttribute("role") || ""
  ].join(" ");

  if (
    /(text|content|body|comment|post|message|caption|description|summary|title|heading|headline|name|artist|album|track|tweet|article|lyrics)/i.test(
      hint
    )
  ) {
    return true;
  }

  return false;
}

function isVisible(el: Element): boolean {
  if (!el.isConnected) return false;

  try {
    if (typeof el.checkVisibility === "function") {
      const visible = el.checkVisibility({
        checkOpacity: true,
        checkVisibilityCSS: true
      });
      if (!visible) return false;
    }
  } catch {
    // Older Firefox builds may not support the options object.
  }

  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (style.opacity && Number(style.opacity) === 0) return false;

  return el.getClientRects().length > 0;
}

function isTranslatable(text: string): boolean {
  if (!text || text.length < 2) return false;
  if (!/\p{L}/u.test(text)) return false;
  return true;
}

function normalizeText(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isOurMutation(mutation: MutationRecord): boolean {
  const target =
    mutation.target instanceof Element
      ? mutation.target
      : mutation.target.parentElement;

  if (
    target &&
    (target.closest("." + TRANSLATION_CLASS) ||
      target.closest("#" + UI_HOST_ID))
  ) {
    return true;
  }

  for (const node of mutation.removedNodes) {
    if (!(node instanceof Element)) continue;
    if (node.classList.contains(TRANSLATION_CLASS)) {
      // The page removed our translation; treat it as a relevant mutation so
      // pruneDetachedBlocks can put the block back in the queue.
      return false;
    }
  }

  for (const node of [...mutation.addedNodes, ...mutation.removedNodes]) {
    if (!(node instanceof Element)) continue;
    if (
      node.classList.contains(TRANSLATION_CLASS) ||
      node.id === UI_HOST_ID ||
      node.closest("." + TRANSLATION_CLASS) ||
      node.closest("#" + UI_HOST_ID)
    ) {
      return true;
    }
  }

  return false;
}

function scheduleScan(): void {
  if (state.scanTimer) return;

  const run = (): void => {
    state.scanTimer = null;
    if (state.active) scan(document.documentElement);
  };

  state.scanTimer = setTimeout(() => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(run, { timeout: 1000 });
    } else {
      run();
    }
  }, 350);
}

/* -------------------------------------------------------------------------- */
/* Queue                                                                      */
/* -------------------------------------------------------------------------- */

function queueBlock(block: Block): void {
  if (!state.active || block.done || block.queued || block.translating || block.failed) {
    return;
  }

  block.queued = true;
  state.queue.push(block);
  scheduleFlush();
}

function scheduleFlush(): void {
  if (state.flushTimer || state.processing) return;
  state.flushTimer = setTimeout(() => {
    state.flushTimer = null;
    void flush();
  }, 140);
}

async function flush(): Promise<void> {
  if (!state.active || state.processing) return;

  const settings = (await browser.storage.local.get([
    "apiKey",
    "model",
    "targetLang"
  ])) as Settings;
  if (!state.active) return;

  if (!settings.apiKey || !settings.model || !settings.targetLang) {
    state.lastError = !settings.apiKey
      ? "Add your OpenCode Go API key in Subtranslate settings."
      : "Choose a model and target language in Subtranslate settings.";
    showToast(state.lastError);
    return;
  }

  state.lastSettings = settings;

  const batch: Block[] = [];
  let chars = 0;

  while (state.queue.length && batch.length < MAX_BATCH_BLOCKS) {
    const block = state.queue.shift();
    if (!block || block.done || block.translating || block.failed || !block.el.isConnected) {
      continue;
    }

    if (batch.length && chars + block.text.length > MAX_BATCH_CHARS) {
      state.queue.unshift(block);
      break;
    }

    batch.push(block);
    chars += block.text.length;
  }

  if (!batch.length) return;

  const requestId = String(++state.requestSeq);

  state.processing = true;
  state.current = {
    requestId,
    batch,
    timeout: null
  };

  for (const block of batch) {
    block.translating = true;
    block.queued = false;
  }

  const port = ensurePort();
  if (!port) {
    failBatch(
      batch,
      "Could not connect to the extension background. Reload the page and try again."
    );
    return;
  }

  try {
    const request: TranslateBatchRequest = {
      type: "translateBatch",
      requestId,
      blocks: batch.map<BlockPayload>((block) => ({
        id: block.id,
        text: block.text
      })),
      model: settings.model,
      targetLang: settings.targetLang,
      sessionId: state.sessionId
    };
    port.postMessage(request);

    if (state.current?.requestId === requestId) {
      state.current.timeout = setTimeout(() => {
        if (!state.current || state.current.requestId !== requestId) return;
        try {
          port.postMessage({ type: "abort", requestId });
        } catch {
          // Ignore.
        }
        failBatch(
          batch,
          "Translation timed out. Try again or choose a faster model."
        );
      }, 180_000);
    }
  } catch {
    state.port = null;
    failBatch(
      batch,
      "The extension background disconnected. Reload the page and try again."
    );
  }
}

function clearCurrentTimer(): void {
  if (!state.current?.timeout) return;
  clearTimeout(state.current.timeout);
  state.current.timeout = null;
}

function ensurePort(): browser.runtime.Port | null {
  if (state.port) return state.port;

  try {
    const port = browser.runtime.connect({ name: "subtranslate" });

    port.onMessage.addListener((message: unknown) => {
      handlePortMessage(message);
    });

    port.onDisconnect.addListener(() => {
      if (state.port === port) state.port = null;
      if (state.active && state.processing) {
        failBatch(
          state.current?.batch ?? [],
          "Lost the extension background. Reload the page and try again."
        );
      }
    });

    state.port = port;
    return port;
  } catch {
    return null;
  }
}

function handlePortMessage(message: unknown): void {
  if (!isPortEvent(message)) return;

  const current = state.current;
  if (!current || message.requestId !== current.requestId) return;

  if (message.type === "translation") {
    const block = current.batch.find((item) => item.id === message.id);
    if (!block || !message.text) return;

    clearToast();
    renderTranslation(block, message.text);

    if (message.final && !block.done) {
      block.done = true;
      block.translating = false;
      block.failed = false;
    }
    if (state.lastError) state.lastError = null;
    return;
  }

  if (message.type === "missing") {
    for (const id of message.ids) {
      const block = current.batch.find((item) => item.id === id);
      if (!block) continue;
      block.translating = false;
      block.failed = true;
      showBlockError(block, "The model skipped this paragraph.");
    }
    return;
  }

  if (message.type === "batchDone") {
    for (const block of current.batch) block.translating = false;
    clearCurrentTimer();
    state.processing = false;
    state.current = null;
    scheduleFlush();
    return;
  }

  if (message.type === "batchError") {
    state.lastError = message.error || "Translation failed.";
    failBatch(current.batch, state.lastError);
  }
}

function failBatch(batch: Block[], message: string): void {
  for (const block of batch) {
    block.translating = false;
    block.failed = true;
  }

  clearCurrentTimer();
  state.processing = false;
  state.current = null;
  state.lastError = message || "Translation failed.";
  showToast(state.lastError);
}

/* -------------------------------------------------------------------------- */
/* Rendering                                                                  */
/* -------------------------------------------------------------------------- */

function renderTranslation(block: Block, text: string): void {
  if (!block.el.isConnected) return;

  let node = block.translationEl;

  if (!node || !node.isConnected) {
    if (node) state.translationNodes.delete(node);
    node = document.createElement("div");
    node.className = TRANSLATION_CLASS;
    node.setAttribute("dir", "auto");
    node.setAttribute("translate", "no");
    node.setAttribute("data-llmtr-id", String(block.id));
    node.title = "Double-click to copy this translation";
    if (state.lastSettings?.targetLang) {
      node.setAttribute("lang", state.lastSettings.targetLang);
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
    state.translationNodes.add(node);
  }

  node.classList.remove("llmtr-error");
  node.replaceChildren(document.createTextNode(text));
  node.setAttribute("data-llmtr-state", "translated");
}

function showBlockError(block: Block, message: string): void {
  if (!block.el.isConnected) return;

  let node = block.translationEl;

  if (!node || !node.isConnected) {
    if (node) state.translationNodes.delete(node);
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
    state.translationNodes.add(node);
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
    void retryBlock(block.id);
  });

  node.replaceChildren(label, button);
}

async function retryBlock(id: number): Promise<void> {
  if (!state.active) return;

  let block: Block | null = null;
  for (const candidate of state.blocks.values()) {
    if (candidate.id === id) {
      block = candidate;
      break;
    }
  }
  if (!block || !block.el.isConnected) return;

  if (block.translationEl) {
    state.translationNodes.delete(block.translationEl);
    block.translationEl.remove();
    block.translationEl = null;
  }

  block.done = false;
  block.failed = false;
  block.reinsertCount = 0;
  block.translating = false;
  block.queued = false;

  queueBlock(block);
}

function clearToast(): void {
  if (state.toastTimer) {
    clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }
  if (state.toastEl) {
    state.toastEl.remove();
    state.toastEl = null;
  }
}

function showToast(message: string): void {
  if (!message) return;

  if (!state.toastEl || !state.toastEl.isConnected) {
    state.toastEl = document.createElement("div");
    state.toastEl.setAttribute("role", "status");
    state.toastEl.style.cssText = [
      "position:fixed",
      "top:16px",
      "right:16px",
      "z-index:2147483647",
      "max-width:min(380px, calc(100vw - 32px))",
      "padding:10px 14px",
      "border-radius:8px",
      "background:#111827",
      "color:#f9fafb",
      "font:13px/1.45 system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      "box-shadow:0 8px 24px rgba(0,0,0,0.25)",
      "pointer-events:none"
    ].join(";");
    document.documentElement.appendChild(state.toastEl);
  }

  state.toastEl.textContent = message;

  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    state.toastTimer = null;
    if (state.toastEl) {
      state.toastEl.remove();
      state.toastEl = null;
    }
  }, 9000);
}

/* -------------------------------------------------------------------------- */
/* Selection and image tools                                                  */
/* -------------------------------------------------------------------------- */

function initSelectionTools(): void {
  document.addEventListener(
    "mouseup",
    (event) => {
      if (event.button !== 0 || isUiEvent(event)) return;
      const snapshot = readSelectionSnapshot();
      window.setTimeout(() => {
        if (snapshot) showSelectionButton(snapshot.text, snapshot.rect);
        else checkSelection();
      }, 10);
    },
    true
  );

  document.addEventListener(
    "keyup",
    (event) => {
      if (event.key === "Shift" || event.key.startsWith("Arrow")) {
        window.setTimeout(checkSelection, 10);
      }
    },
    true
  );

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        closePanel();
        hideSelectionButton();
        hideImageButton();
      }
    },
    true
  );

  document.addEventListener(
    "mousedown",
    (event) => {
      if (!isUiEvent(event)) hideSelectionButton();
    },
    true
  );

  document.addEventListener(
    "dblclick",
    (event) => {
      if (!(event.target instanceof Element)) return;
      const node = event.target.closest("." + TRANSLATION_CLASS);
      if (!node || node.classList.contains("llmtr-error")) return;

      event.preventDefault();
      event.stopPropagation();
      hideSelectionButton();
      void copyTranslation(node.textContent || "");
    },
    true
  );

  document.addEventListener("mouseover", handleImageMouseOver, true);
  document.addEventListener("mouseout", handleImageMouseOut, true);
  document.addEventListener("scroll", hideFloatingButtons, true);
  window.addEventListener("resize", hideFloatingButtons);
}

function isUiEvent(event: Event): boolean {
  if (!ui.host) return false;
  const path =
    typeof event.composedPath === "function" ? event.composedPath() : [];
  return path.includes(ui.host);
}

async function copyTranslation(text: string): Promise<void> {
  const value = String(text || "").trim();
  if (!value) return;

  const copied = await copyText(value);
  showToast(copied ? "Translation copied." : "Could not copy the translation.");
}

async function copyText(text: string): Promise<boolean> {
  let copied = false;

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }

  if (!copied) {
    try {
      copied = legacyCopy(text);
    } catch {
      copied = false;
    }
  }

  return copied;
}

function readSelectionSnapshot(): SelectionSnapshot | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const element = node instanceof Element ? node : node.parentElement;

  if (
    element &&
    (element.closest("#" + UI_HOST_ID) || element.closest("." + TRANSLATION_CLASS))
  ) {
    return null;
  }

  const text = selection.toString().replace(/\u00a0/g, " ").trim();
  if (text.length < 2 || !/\p{L}/u.test(text)) return null;

  const rect = range.getBoundingClientRect();
  if (!rect || (!rect.width && !rect.height)) return null;

  return { text, rect };
}

function checkSelection(): void {
  const snapshot = readSelectionSnapshot();
  if (snapshot) {
    showSelectionButton(snapshot.text, snapshot.rect);
  } else {
    hideSelectionButton();
  }
}

function showSelectionButton(text: string, rect: DOMRect): void {
  ensureUI();

  ui.selectionText = text;
  const button = ui.selectionButton;
  if (!button) return;

  button.classList.add("visible");
  button.style.visibility = "hidden";

  const width = button.offsetWidth || 124;
  const height = button.offsetHeight || 32;

  let left = rect.right - width;
  let top = rect.bottom + 8;

  if (top + height > window.innerHeight - 8) {
    top = rect.top - height - 8;
  }

  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  top = Math.max(8, Math.min(top, window.innerHeight - height - 8));

  button.style.left = left + "px";
  button.style.top = top + "px";
  button.style.visibility = "";
}

function hideSelectionButton(): void {
  ui.selectionText = "";
  ui.selectionButton?.classList.remove("visible");
}

function handleImageMouseOver(event: MouseEvent): void {
  if (isUiEvent(event)) return;

  const image = findImageAt(event);
  if (!image || !isEligibleImage(image)) {
    scheduleImageButtonHide();
    return;
  }

  if (ui.hideImageTimer) {
    clearTimeout(ui.hideImageTimer);
    ui.hideImageTimer = null;
  }
  if (ui.imageTimer) clearTimeout(ui.imageTimer);
  if (ui.image && ui.image !== image) hideImageButton();

  ui.image = image;
  ui.imageSrc = imageSource(image);
  ui.imageTimer = setTimeout(() => {
    ui.imageTimer = null;
    if (ui.image === image && image.isConnected) showImageButton(image);
  }, 250);
}

function findImageAt(event: MouseEvent): HTMLImageElement | null {
  const path =
    typeof event.composedPath === "function" ? event.composedPath() : [];
  for (const node of path) {
    if (node instanceof HTMLImageElement) return node;
  }

  const image =
    event.target instanceof Element ? event.target.closest("img") : null;
  if (image instanceof HTMLImageElement) return image;

  const now = Date.now();
  if (now - ui.lastImageProbe < 250) return null;
  ui.lastImageProbe = now;

  if (typeof document.elementsFromPoint !== "function") return null;
  for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
    if (element instanceof HTMLImageElement) return element;
  }
  return null;
}

function imageSource(image: HTMLImageElement): string {
  const raw =
    image.currentSrc ||
    image.src ||
    image.getAttribute("data-src") ||
    image.getAttribute("data-lazy-src") ||
    "";
  if (!raw) return "";

  try {
    return new URL(raw, location.href).href;
  } catch {
    return raw;
  }
}

function isEligibleImage(image: HTMLImageElement): boolean {
  if (!image.isConnected) return false;
  if (image.closest("#" + UI_HOST_ID)) return false;

  const src = imageSource(image);
  if (!src) return false;

  const rect = image.getBoundingClientRect();
  if (rect.width < 120 || rect.height < 80) return false;

  return isVisible(image);
}

function showImageButton(image: HTMLImageElement): void {
  ensureUI();

  const rect = image.getBoundingClientRect();
  if (rect.width < 120 || rect.height < 80) return;

  ui.image = image;
  ui.imageSrc = imageSource(image);

  const button = ui.imageButton;
  if (!button) return;

  button.classList.add("visible");
  button.style.visibility = "hidden";

  const width = button.offsetWidth || 118;
  const height = button.offsetHeight || 32;

  let left = rect.right - width - 8;
  let top = rect.top + 8;

  left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
  top = Math.max(8, Math.min(top, window.innerHeight - height - 8));

  button.style.left = left + "px";
  button.style.top = top + "px";
  button.style.visibility = "";
}

function handleImageMouseOut(event: MouseEvent): void {
  if (!ui.image) return;

  const related = event.relatedTarget;
  if (
    related instanceof Node &&
    ui.host &&
    (related === ui.host || ui.host.contains(related))
  ) {
    return;
  }

  scheduleImageButtonHide();
}

function scheduleImageButtonHide(): void {
  if (ui.hideImageTimer) clearTimeout(ui.hideImageTimer);
  ui.hideImageTimer = setTimeout(() => {
    ui.hideImageTimer = null;
    hideImageButton();
  }, 180);
}

function hideImageButton(): void {
  if (ui.imageTimer) {
    clearTimeout(ui.imageTimer);
    ui.imageTimer = null;
  }
  if (ui.hideImageTimer) {
    clearTimeout(ui.hideImageTimer);
    ui.hideImageTimer = null;
  }
  ui.image = null;
  ui.imageSrc = "";
  ui.imageButton?.classList.remove("visible");
}

function hideFloatingButtons(): void {
  hideSelectionButton();
  hideImageButton();
}

async function translateSelection(text: string): Promise<void> {
  const source = String(text || "").replace(/\u00a0/g, " ").trim();
  if (!source) return;

  const requestId = ++ui.requestSeq;
  const settings = (await browser.storage.local.get([
    "apiKey",
    "model",
    "targetLang"
  ])) as Settings;

  if (requestId !== ui.requestSeq) return;
  openPanel("Selection translation", {
    loading: "Translating…",
    meta: settings.model ? "Model: " + settings.model : ""
  });

  if (!settings.apiKey) {
    setPanelError("Add your OpenCode Go API key in Subtranslate settings.");
    return;
  }
  if (!settings.model) {
    setPanelError("Choose a model in Subtranslate settings.");
    return;
  }
  if (!settings.targetLang) {
    setPanelError("Choose a target language in Subtranslate settings.");
    return;
  }
  if (source.length > 8000) {
    setPanelError("This selection is too long (max 8,000 characters).");
    return;
  }

  try {
    const result = await browser.runtime.sendMessage({
      type: "translateText",
      text: source,
      model: settings.model,
      targetLang: settings.targetLang
    });
    if (!result || typeof result !== "object" || !("ok" in result) || !result.ok) {
      throw new Error(
        isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Translation failed."
      );
    }
    if (requestId !== ui.requestSeq) return;
    setPanelResult(
      typeof result.text === "string" ? result.text : "",
      "Model: " +
        (typeof result.model === "string" ? result.model : settings.model) +
        (result.cached === true ? " · cached" : "")
    );
  } catch (error: unknown) {
    if (requestId !== ui.requestSeq) return;
    setPanelError(errorMessage(error));
  }
}

async function translateImage(srcUrl: string): Promise<void> {
  const source = String(srcUrl || "").trim();
  if (!source) {
    showToast("No image was found.");
    return;
  }

  const requestId = ++ui.requestSeq;
  const settings = (await browser.storage.local.get([
    "apiKey",
    "model",
    "targetLang"
  ])) as Settings;

  if (requestId !== ui.requestSeq) return;
  openPanel("Image translation", {
    loading: "Reading the image…",
    previewSrc: source,
    meta: "Vision model: auto"
  });

  if (!settings.apiKey) {
    setPanelError("Add your OpenCode Go API key in Subtranslate settings.");
    return;
  }
  if (!settings.targetLang) {
    setPanelError("Choose a target language in Subtranslate settings.");
    return;
  }

  try {
    const result = await browser.runtime.sendMessage({
      type: "translateImage",
      srcUrl: source,
      model: settings.model || "",
      targetLang: settings.targetLang
    });
    if (!result || typeof result !== "object" || !("ok" in result) || !result.ok) {
      throw new Error(
        isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Image translation failed."
      );
    }
    if (requestId !== ui.requestSeq) return;
    setPanelResult(
      typeof result.text === "string" ? result.text : "",
      "Vision model: " +
        (typeof result.model === "string" ? result.model : "auto") +
        (result.cached === true ? " · cached" : "")
    );
  } catch (error: unknown) {
    if (requestId !== ui.requestSeq) return;
    setPanelError(errorMessage(error));
  }
}

function ensureUI(): void {
  if (ui.host?.isConnected && ui.panel) return;
  ui.host?.remove();

  const host = document.createElement("div");
  host.id = UI_HOST_ID;
  host.className = "subtranslate-ui-host";
  host.setAttribute("translate", "no");
  host.style.cssText = [
    "all:initial!important",
    "position:fixed!important",
    "top:0!important",
    "left:0!important",
    "width:0!important",
    "height:0!important",
    "overflow:visible!important",
    "z-index:2147483647!important",
    "pointer-events:none!important"
  ].join(";");

  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .fab {
      position: fixed;
      z-index: 2147483647;
      display: none;
      align-items: center;
      gap: 6px;
      min-height: 32px;
      padding: 0 11px;
      border-radius: 999px;
      border: 1px solid #374151;
      background: #111827;
      color: #f9fafb;
      box-shadow: 0 8px 24px rgba(0,0,0,0.28);
      font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      cursor: pointer;
      pointer-events: auto;
      white-space: nowrap;
    }
    .fab.visible { display: inline-flex; }
    .fab:hover { filter: brightness(1.08); }
    .selection-button {
      border: 0;
      background: linear-gradient(135deg, #0d9488, #0284c7);
      color: #fff;
    }
    .image-button { background: #111827; color: #f9fafb; }
    .panel {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 2147483647;
      display: none;
      flex-direction: column;
      width: min(440px, calc(100vw - 32px));
      max-height: min(70vh, 600px);
      border: 1px solid #263247;
      border-radius: 12px;
      background: #0b1220;
      color: #e5e7eb;
      box-shadow: 0 20px 60px rgba(0,0,0,0.4);
      font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      overflow: hidden;
      pointer-events: auto;
    }
    .panel.open { display: flex; }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 11px 12px;
      border-bottom: 1px solid #263247;
      background: #111a2c;
    }
    .title { font-weight: 650; font-size: 13px; }
    .icon {
      width: 26px;
      height: 26px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: #94a3b8;
      font: 20px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      cursor: pointer;
    }
    .icon:hover { background: #1f2b40; color: #f8fafc; }
    .body { padding: 12px; overflow: auto; }
    .preview {
      display: block;
      max-width: 100%;
      max-height: 170px;
      object-fit: contain;
      margin: 0 0 10px;
      border-radius: 8px;
      background: #111a2c;
    }
    .preview[hidden] { display: none; }
    .text {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      user-select: text;
      -webkit-user-select: text;
    }
    .foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 12px;
      border-top: 1px solid #263247;
      background: #0e1727;
    }
    .meta {
      min-width: 0;
      color: #94a3b8;
      font-size: 11px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .copy {
      flex: none;
      min-height: 28px;
      padding: 0 10px;
      border: 1px solid #334155;
      border-radius: 6px;
      background: #111a2c;
      color: #e5e7eb;
      font: 600 11px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      cursor: pointer;
    }
    .copy:hover:not(:disabled) { background: #1f2b40; }
    .copy:disabled { opacity: 0.45; cursor: default; }
  `;
  shadow.appendChild(style);

  const selectionButton = document.createElement("button");
  selectionButton.type = "button";
  selectionButton.className = "fab selection-button";
  selectionButton.textContent = "文 Translate";
  selectionButton.setAttribute("aria-label", "Translate selected text");
  selectionButton.addEventListener("mousedown", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  selectionButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const text = ui.selectionText;
    hideSelectionButton();
    void translateSelection(text);
  });
  shadow.appendChild(selectionButton);

  const imageButton = document.createElement("button");
  imageButton.type = "button";
  imageButton.className = "fab image-button";
  imageButton.textContent = "文 Image";
  imageButton.setAttribute("aria-label", "Translate text in this image");
  imageButton.addEventListener("mousedown", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  imageButton.addEventListener("mouseenter", () => {
    if (ui.hideImageTimer) {
      clearTimeout(ui.hideImageTimer);
      ui.hideImageTimer = null;
    }
  });
  imageButton.addEventListener("mouseleave", () => {
    scheduleImageButtonHide();
  });
  imageButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const src = ui.imageSrc;
    hideImageButton();
    void translateImage(src);
  });
  shadow.appendChild(imageButton);

  const panel = document.createElement("section");
  panel.className = "panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "false");

  const head = document.createElement("div");
  head.className = "head";

  const title = document.createElement("span");
  title.className = "title";
  title.textContent = "Subtranslate";

  const close = document.createElement("button");
  close.type = "button";
  close.className = "icon";
  close.textContent = "×";
  close.title = "Close";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", closePanel);

  head.append(title, close);

  const body = document.createElement("div");
  body.className = "body";

  const preview = document.createElement("img");
  preview.className = "preview";
  preview.alt = "";
  preview.hidden = true;
  preview.addEventListener("error", () => {
    preview.hidden = true;
  });

  const textBody = document.createElement("div");
  textBody.className = "text";
  textBody.setAttribute("dir", "auto");
  textBody.setAttribute("aria-live", "polite");

  body.append(preview, textBody);

  const foot = document.createElement("div");
  foot.className = "foot";

  const meta = document.createElement("span");
  meta.className = "meta";

  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "copy";
  copy.textContent = "Copy";
  copy.disabled = true;
  copy.addEventListener("click", () => {
    void copyPanelText();
  });

  foot.append(meta, copy);
  panel.append(head, body, foot);
  shadow.appendChild(panel);

  ui.host = host;
  ui.shadow = shadow;
  ui.panel = panel;
  ui.panelTitle = title;
  ui.panelBody = textBody;
  ui.panelMeta = meta;
  ui.panelPreview = preview;
  ui.panelClose = close;
  ui.panelCopy = copy;
  ui.selectionButton = selectionButton;
  ui.imageButton = imageButton;

  document.documentElement.appendChild(host);
}

function openPanel(titleText: string, options: PanelOptions): void {
  ensureUI();

  if (!ui.panel || !ui.panelTitle || !ui.panelBody || !ui.panelMeta || !ui.panelCopy) {
    return;
  }

  ui.panelTitle.textContent = titleText;
  ui.panel.classList.add("open");
  ui.panelText = "";
  ui.panelBody.textContent = options.loading || "";
  ui.panelMeta.textContent = options.meta || "";
  ui.panelCopy.disabled = true;
  ui.panelCopy.textContent = "Copy";

  if (ui.panelPreview) {
    ui.panelPreview.hidden = !options.previewSrc;
    if (options.previewSrc) ui.panelPreview.src = options.previewSrc;
    else ui.panelPreview.removeAttribute("src");
  }

  hideSelectionButton();
  hideImageButton();
}

function setPanelResult(text: string, meta: string): void {
  if (!ui.panel || !ui.panelBody || !ui.panelMeta || !ui.panelCopy) return;
  ui.panelText = text || "";
  ui.panelBody.textContent = ui.panelText;
  ui.panelMeta.textContent = meta || "";
  ui.panelCopy.disabled = !ui.panelText;
}

function setPanelError(message: string): void {
  if (!ui.panel || !ui.panelBody || !ui.panelMeta || !ui.panelCopy) return;
  ui.panelText = "";
  ui.panelBody.textContent = message || "Translation failed.";
  ui.panelMeta.textContent = "Error";
  ui.panelCopy.disabled = true;
}

function closePanel(): void {
  if (!ui.panel) return;
  ui.requestSeq += 1;
  ui.panel.classList.remove("open");
  ui.panelText = "";
  if (ui.panelBody) ui.panelBody.textContent = "";
  if (ui.panelMeta) ui.panelMeta.textContent = "";
  if (ui.panelCopy) {
    ui.panelCopy.disabled = true;
    ui.panelCopy.textContent = "Copy";
  }
  if (ui.panelPreview) {
    ui.panelPreview.hidden = true;
    ui.panelPreview.removeAttribute("src");
  }
}

async function copyPanelText(): Promise<void> {
  if (!ui.panelText) return;

  const copied = await copyText(ui.panelText);

  if (copied) {
    if (ui.panelCopy) ui.panelCopy.textContent = "Copied";
    setTimeout(() => {
      if (ui.panelCopy) ui.panelCopy.textContent = "Copy";
    }, 1200);
    return;
  }

  selectPanelText();
  if (ui.panelMeta) {
    ui.panelMeta.textContent =
      "Could not copy automatically — text selected, press Ctrl/Cmd+C.";
  }
}

function legacyCopy(text: string): boolean {
  if (!ui.shadow) ensureUI();
  if (!ui.shadow) return false;

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.cssText =
    "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;";
  ui.shadow.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }

  textarea.remove();
  return copied;
}

function selectPanelText(): void {
  if (!ui.panelBody) return;
  try {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(ui.panelBody);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // Ignore.
  }
}

/* -------------------------------------------------------------------------- */
/* Status                                                                     */
/* -------------------------------------------------------------------------- */

function getStatus(): ContentStatus {
  let translated = 0;
  for (const block of state.blocks.values()) {
    if (block.done) translated += 1;
  }

  return {
    ok: true,
    active: state.active,
    total: state.blocks.size,
    translated,
    pending:
      state.queue.length + (state.current?.batch.length ?? 0),
    processing: state.processing,
    model: state.lastSettings?.model ?? null,
    targetLang: state.lastSettings?.targetLang ?? null,
    pageLang: state.pageLang || document.documentElement.lang || null,
    error: state.lastError,
    pageTitle: document.title,
    url: location.href
  };
}

/* -------------------------------------------------------------------------- */
/* Message parsing                                                             */
/* -------------------------------------------------------------------------- */

function asContentRequest(message: unknown): ContentRequest | null {
  if (!isRecord(message) || typeof message.type !== "string") return null;

  switch (message.type) {
    case "ping":
      return { type: "ping" };
    case "getStatus":
      return { type: "getStatus" };
    case "toggle":
      return { type: "toggle" };
    case "start":
      return { type: "start" };
    case "stop":
      return { type: "stop" };
    case "retry":
      return typeof message.id === "number"
        ? ({ type: "retry", id: message.id } satisfies ContentRequest)
        : null;
    case "translateSelection":
      return {
        type: "translateSelection",
        text: typeof message.text === "string" ? message.text : ""
      };
    case "translateImage":
      return {
        type: "translateImage",
        srcUrl: typeof message.srcUrl === "string" ? message.srcUrl : ""
      };
    case "closePanel":
      return { type: "closePanel" };
    default:
      return null;
  }
}

function isPortEvent(message: unknown): message is PortEvent {
  if (!isRecord(message) || typeof message.type !== "string") return false;
  if (typeof message.requestId !== "string") return false;

  switch (message.type) {
    case "translation":
      return typeof message.id === "number" && typeof message.text === "string";
    case "missing":
      return (
        Array.isArray(message.ids) &&
        message.ids.every((id) => typeof id === "number")
      );
    case "batchDone":
      return true;
    case "batchError":
      return typeof message.error === "string";
    default:
      return false;
  }
}

initSelectionTools();
