import {
  CANDIDATE_SELECTOR,
  KNOWN_TEXT_TAGS,
  NESTED_BLOCK_SELECTOR,
  SKIP_SELECTOR,
  TRANSLATION_CLASS,
  UI_HOST_ID
} from "./constants";
import type { Block, ScanContext } from "./types";

/**
 * Scans a document/root and queues leaf text blocks.
 * The heavy heuristics live here so PageTranslator only deals with state flow.
 */
export function scan(root: Document | ShadowRoot | Element, ctx: ScanContext): void {
  if (!ctx.active) return;

  pruneDetachedBlocks(ctx);

  const candidates: Element[] = [];
  if (root instanceof Element && root.matches(CANDIDATE_SELECTOR)) {
    candidates.push(root);
  }

  if ("querySelectorAll" in root) {
    for (const element of root.querySelectorAll(CANDIDATE_SELECTOR)) {
      candidates.push(element);
    }
  }

  for (const element of candidates) consider(element, ctx);

  scanShadowRoots(root, ctx);
}

export function scanShadowRoots(
  root: Document | ShadowRoot | Element,
  ctx: ScanContext
): void {
  if (!("querySelectorAll" in root)) return;
  for (const host of root.querySelectorAll("*")) {
    if (host.shadowRoot) scanShadowRoot(host.shadowRoot, ctx);
  }
}

function scanShadowRoot(shadowRoot: ShadowRoot, ctx: ScanContext): void {
  if (!ctx.active) return;

  const host = shadowRoot.host;
  if (host.closest(SKIP_SELECTOR)) return;
  if (!isVisible(host)) return;

  if (!ctx.shadowRoots.has(shadowRoot)) {
    ctx.shadowRoots.add(shadowRoot);
    ctx.mo?.observe(shadowRoot, {
      childList: true,
      subtree: true
    });
  }

  scan(shadowRoot, ctx);
}

function pruneDetachedBlocks(ctx: ScanContext): void {
  for (const [id, block] of ctx.blocks) {
    if (!block.el.isConnected) {
      ctx.blocks.delete(id);
      ctx.seen.delete(block.el);
      ctx.byEl.delete(block.el);
      ctx.io?.unobserve(block.el);
      if (block.translationEl) {
        block.translationEl.remove();
        ctx.translationNodes.delete(block.translationEl);
      }
      continue;
    }

    // Some SPA frameworks wipe sibling nodes. If the source is still present
    // but our translation disappeared, re-queue the block (a cache hit makes
    // this cheap).
    if (block.done && block.translationEl && !block.translationEl.isConnected) {
      block.reinsertCount = (block.reinsertCount || 0) + 1;
      ctx.translationNodes.delete(block.translationEl);
      block.translationEl = null;
      block.done = false;
      block.failed = block.reinsertCount > 2;
      block.translating = false;
      block.queued = false;

      if (!block.failed) ctx.queueBlock(block);
    }
  }
}

function consider(el: Element, ctx: ScanContext): void {
  if (!ctx.active || !(el instanceof HTMLElement)) return;
  if (ctx.seen.has(el)) return;
  if (ctx.byEl.has(el)) return;
  if (el.closest(SKIP_SELECTOR)) return;
  if (!isBlockLike(el)) return;

  if (hasAncestorBlock(el, ctx)) return;
  if (hasNestedBlock(el)) return;
  if (!isVisible(el)) return;

  const text = normalizeText(el.innerText);
  if (!isTranslatable(text)) return;
  if (!isWorthTranslating(el, text)) return;

  const block: Block = {
    id: ctx.nextId,
    el,
    text,
    done: false,
    queued: false,
    translating: false,
    failed: false,
    reinsertCount: 0,
    translationEl: null
  };

  ctx.nextId += 1;
  ctx.seen.add(el);
  ctx.byEl.set(el, block);
  ctx.blocks.set(block.id, block);

  if (ctx.io) {
    ctx.io.observe(el);
  } else {
    ctx.queueBlock(block);
  }
}

function hasAncestorBlock(el: HTMLElement, ctx: ScanContext): boolean {
  let parent = el.parentElement;
  while (parent) {
    if (ctx.byEl.has(parent)) return true;
    parent = parent.parentElement;
  }
  return false;
}

function hasNestedBlock(el: HTMLElement): boolean {
  for (const child of el.querySelectorAll(NESTED_BLOCK_SELECTOR)) {
    if (child === el) continue;
    if (child.closest(SKIP_SELECTOR)) continue;
    const childText =
      child instanceof HTMLElement ? child.innerText : child.textContent;
    if (normalizeText(childText).length > 0) return true;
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

  return /(text|content|body|comment|post|message|caption|description|summary|title|heading|headline|name|artist|album|track|tweet|article|lyrics)/i.test(
    hint
  );
}

export function isVisible(el: Element): boolean {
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

export function normalizeText(value: unknown): string {
  return String(value == null ? "" : value)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Ignores mutations caused by our own UI/translations. A removed translation
 * node is intentionally NOT ignored, so the page translator can re-queue it.
 */
export function isOurMutation(mutation: MutationRecord): boolean {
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
    if (node.classList.contains(TRANSLATION_CLASS)) return false;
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
