import type { Settings } from "../types";

export interface Block {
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

export interface CurrentBatch {
  requestId: string;
  batch: Block[];
  timeout: ReturnType<typeof setTimeout> | null;
}

/**
 * State shared between the page translator and the extraction heuristics.
 */
export interface ScanContext {
  active: boolean;
  blocks: Map<number, Block>;
  byEl: WeakMap<HTMLElement, Block>;
  seen: WeakSet<HTMLElement>;
  queue: Block[];
  nextId: number;
  io: IntersectionObserver | null;
  mo: MutationObserver | null;
  shadowRoots: Set<ShadowRoot>;
  translationNodes: Set<HTMLElement>;
  queueBlock(block: Block): void;
}

export interface PageState extends ScanContext {
  processing: boolean;
  current: CurrentBatch | null;
  requestSeq: number;
  port: browser.runtime.Port | null;
  scanTimer: ReturnType<typeof setTimeout> | null;
  flushTimer: ReturnType<typeof setTimeout> | null;
  lastError: string | null;
  lastSettings: Settings | null;
  pageLang: string;
  sessionId: string;
}

export interface SelectionSnapshot {
  text: string;
  rect: DOMRect;
}

export interface PanelOptions {
  loading?: string;
  previewSrc?: string;
  meta?: string;
}
