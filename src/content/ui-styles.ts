export const UI_STYLES = `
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
