# Changelog

## 0.2.0 — 2026-12-15

- Translate div-based, app-like pages with leaf-block extraction
- Traverse open Shadow DOM roots
- Re-queue translated blocks when an SPA removes the injected translation
- Add floating selection translation without context menus or page copy handlers
- Add image hover translation with OCR via vision-capable Go models
- Add automatic vision-model fallback when the selected text model lacks image input
- Add side panel with Copy and model metadata
- Add double-click-to-copy for translated page text using `clipboardWrite`
- Add idle-time scanning and loop guards for dynamic pages
- Add model `vision` capability to the model picker
- Add tests for divs, shadow DOM, selection, image panel, and SPA re-insertion
- Add open-source repository docs, credits, privacy policy, and CI
- Use pnpm for development tooling and CI

## 0.1.0 — 2026-12-15

- Initial Firefox MV3 extension
- OpenCode Go API key setup
- Live model list sorted by price
- Streaming bilingual page translation
- Viewport-first queueing and IndexedDB cache
- Popup/options model picker and target language selector
