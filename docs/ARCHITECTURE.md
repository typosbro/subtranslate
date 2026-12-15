# Architecture

Subtranslate is a local Firefox MV3 extension with no backend. It has four
runtime contexts:

```
┌──────────────────────────── Firefox extension ────────────────────────────┐
│                                                                           │
│  popup/options  ──runtime.sendMessage──▶  background                      │
│  (settings, models)                       (API key, streaming, cache)      │
│                                              │                            │
│                                              │ Port (page batches)        │
│                                              ▼                            │
│  content script ◀────────────────────  page-translator                   │
│  (DOM extraction, selection/image UI)                                     │
│                                                                           │
└───────────────────────────────────────────────────────────────────────────┘
                                   │
                                   ▼
                         OpenCode Go inference API
```

The API key lives only in `browser.storage.local`. Page text, selected text,
or images go directly from the background to the user's configured provider;
there is no developer server.

## Source layout

```
public/                       static extension files copied into dist/
  manifest.json
  popup.html, popup.css
  options.html, options.css
  icons/

src/
  types.ts                    shared contracts (runtime, port, settings, status)

  background/                 API-facing half of the extension
    index.ts                  event wiring only
    config.ts                 endpoint/cache/retry constants
    credentials.ts            API key read/normalize
    opencode.ts               non-streaming chatCompletion
    model-service.ts          model catalog + test request
    cache.ts                  IndexedDB translation cache
    sse.ts                    SSE stream reader
    payloads.ts               safe parsing of provider JSON
    errors.ts                 API errors, friendly messages, retry policy
    requests.ts               runtime/port message narrowing
    batch.ts                  streamed page batches (main translation path)
    selection.ts              selected-text translation
    images.ts                 image OCR + vision model fallback
    types.ts                  background-only types

  content/                    page-facing half of the extension
    index.ts                  content bootstrap + message wiring only
    page-translator.ts        page lifecycle, queue, port, rendering
    extractor.ts              div/shadow-DOM leaf-block heuristics
    selection.ts              selection button + selected-text flow
    image-tools.ts            image hover/button + image translation flow
    ui.ts                     closed-shadow panel/buttons + copy helpers
    ui-styles.ts              inline shadow CSS
    toast.ts                  top-right status toast
    messages.ts               content request/port-event narrowing
    constants.ts              selectors and limits
    types.ts                  content-only types

  popup/index.ts              toolbar UI
  options/index.ts            settings UI
  ui/
    dom.ts                    typed byId helper
    settings.ts               shared settings load/normalize
    shared.ts                 language/model formatting helpers
  lib/
    models.ts                 typed OpenCode model-list normalization
    parser.ts                 streaming `<<<n>>>` marker parser
    languages.ts              language list + target-language helpers
    errors.ts                 unknown-error -> message helper

scripts/build.mjs             esbuild bundle + copy public/ + LICENSE -> dist/
test/                         TypeScript node:test + jsdom DOM tests
```

`dist/` and `web-ext-artifacts/` are generated and gitignored.

## Runtime message contracts

All message shapes are declared in `src/types.ts`.

### `runtime.sendMessage`

| Request | Handled by | Purpose |
|---|---|---|
| `fetchModels` | background `model-service.ts` | load/cache Go model list |
| `testModel` | background `model-service.ts` | send "Reply with OK" |
| `translateText` | background `selection.ts` | non-streaming selection translation |
| `translateImage` | background `images.ts` | OCR + translation with a vision model |
| `ping` | content `index.ts` | check content script presence |
| `getStatus` | content `index.ts` | translated/total/pending state |
| `toggle` / `start` / `stop` | content `index.ts` | page translation lifecycle |
| `retry` | content `index.ts` | retry one skipped block |
| `translateSelection` | content `index.ts` | programmatic selection translation |
| `translateImage` | content `index.ts` | programmatic image translation |
| `closePanel` | content `index.ts` | close the side panel |

### Long-lived `Port` (page translation)

`page-translator.ts` connects with `{ name: "subtranslate" }` and sends:

```ts
{ type: "translateBatch", requestId, blocks, model, targetLang, sessionId }
{ type: "abort", requestId }
```

`background/batch.ts` streams back `PortEvent`s:

```ts
{ type: "translation", requestId, id, text, final, cached? }
{ type: "missing", requestId, ids }
{ type: "batchDone", requestId, usage?, cached?, model? }
{ type: "batchError", requestId, error, status?, code? }
```

## Page translation flow

1. `popup` sends `toggle` (or `Alt+Shift+T` command reaches the content script).
2. `PageTranslator.start()` scans the page with `extractor.scan()`.
3. `extractor` selects leaf blocks using `CANDIDATE_SELECTOR`, rejects
   navigation/controls/code, and recurses into open shadow roots.
4. An `IntersectionObserver` queues only blocks near the viewport.
5. `flush()` batches up to 8 blocks / 3200 characters and posts
   `translateBatch` over the port.
6. `background/batch.ts` serves cached blocks, then calls the Go API with
   `stream: true`.
7. The streaming response is parsed by `MarkerParser`; each update is posted
   back and `PageTranslator.renderTranslation()` inserts/updates the bilingual
   node below the source block.
8. `MutationObserver` watches for SPA-added blocks. If a site removes an
   injected translation node, the block is re-queued (max 2 re-inserts).
9. `stop()` aborts the port, clears timers, and removes translation nodes.

## Selection translation flow

`selection.ts` listens for `mouseup`/keyboard selection, captures a snapshot
before page handlers can clear it, and `ui.ts` shows a floating button. Clicking
it calls `translateSelection`, which opens the side panel and sends
`translateText` to the background. No context menu or clipboard read is used.

## Image translation flow

`image-tools.ts` detects hovered `<img>` elements (via composed path and
`elementsFromPoint` fallback), shows the floating image button, and on click
calls `translateImage`. The background:

1. picks the current model if it is vision-capable, otherwise a cheap vision
   fallback from `models`,
2. fetches the image and converts it to a data URL (downsizing large images),
3. sends an OpenAI-compatible `image_url` request,
4. returns OCR + translated text to the panel.

## Caching

- `background/cache.ts` stores translations in IndexedDB (`subtranslate-cache`),
  keyed by `v1|model|targetLang|text` (SHA-256) with a 30-day TTL.
- Selection text uses the same key shape.
- Image results are keyed by `image:<url>` + model + target.
- Model list cache is in `browser.storage.local`, keyed by a key fingerprint
  (not the raw API key).

## Where to change things

| Task | File(s) |
|---|---|
| Add a site-specific extraction rule | `src/content/extractor.ts`, `constants.ts` |
| Change the translation prompt | `src/background/batch.ts` (`buildMessages`) |
| Add a provider | new `src/background/<provider>.ts`, `config.ts`, `model-service.ts`, `opencode.ts` |
| Change panel/button UI | `src/content/ui.ts`, `ui-styles.ts` |
| Add a new runtime message | `src/types.ts`, `background/requests.ts`, `content/messages.ts`, handlers |
| Adjust model pricing/sorting | `src/lib/models.ts` |
| Change build/package | `scripts/build.mjs`, `package.json` |

## Build and verification

```bash
pnpm run typecheck    # src + tests, strict
pnpm test             # build dist/ + 17 TypeScript tests
pnpm run lint         # build dist/ + web-ext lint
pnpm run package      # build dist/ + unsigned zip
pnpm run start        # build dist/ + web-ext run
```

The TypeScript config enables `strict`, `noUncheckedIndexedAccess`,
`noUnusedLocals`, `noUnusedParameters`, `useUnknownInCatchVariables`, and
`verbatimModuleSyntax`. No explicit `any` is used in source or tests.
