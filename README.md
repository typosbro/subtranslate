# Subtranslate

[![CI](https://github.com/typosbro/subtranslate/actions/workflows/ci.yml/badge.svg)](https://github.com/typosbro/subtranslate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Firefox 142+](https://img.shields.io/badge/Firefox-142%2B-orange)](https://www.mozilla.org/firefox/)
[![Latest release](https://img.shields.io/github/v/release/typosbro/subtranslate)](https://github.com/typosbro/subtranslate/releases)
[![Open source](https://img.shields.io/badge/open%20source-yes-brightgreen)](CONTRIBUTING.md)

A small open-source Firefox extension that translates web pages bilingually
using **your own OpenCode Go API key**. No account, no third-party login, no
server.

It extracts paragraphs, headings, list items, quotes, table cells, and
div-based content (including open shadow roots); asks a cheap Go model to
translate them; and inserts the translation directly below the original. Only
text near the viewport is translated, and results are cached locally.

It also has selection and image translation that don't depend on context menus
or page copy shortcuts: select text and click the floating **Translate** button,
or hover a large image and click **Image**. Results open in a selectable side
panel with a Copy button.

## Why this exists

Immersive Translate is freemium. This is a minimal, hackable, open-source
alternative whose only cost is the model usage on your own OpenCode Go plan.

The project is **inspired by** [Translate Web Pages
(TWP)](https://github.com/FilipePS/Traduzir-paginas-web) and [Immersive
Translate](https://immersivetranslate.com/), but is not affiliated with either.
No source code from those projects is included. See
[CREDITS.md](CREDITS.md) for details.

## Install (temporary, development)

The extension source is strict TypeScript and needs a build:

```bash
pnpm install
pnpm run build
```

Then:

1. Open Firefox.
2. Go to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…**.
4. Select `dist/manifest.json`.

Temporary add-ons are removed when Firefox restarts. For a persistent install,
package and sign the extension through [addons.mozilla.org](https://addons.mozilla.org/)
or use `pnpm run start` during development.

Prebuilt unsigned zips are attached to [GitHub
releases](https://github.com/typosbro/subtranslate/releases); they are for
temporary loading/development, not normal Firefox installation.

The first time you install, reload any open page once so the content script is
present. If you publish a signed build, change the placeholder
`browser_specific_settings.gecko.id` in `public/manifest.json` first.

## Get an API key

1. Open [OpenCode Console](https://opencode.ai/console).
2. Go to **Account → Personal API keys**.
3. Create a key with **Models only** permissions.
4. Copy the `oc_sk_...` value.

You need a workspace with an active **Go** subscription for Go models. The
model list endpoint is public, but generation requires the key and Go access.

## Configure

Open the extension popup → **Settings & model list**, or go to the add-on's
Options page.

1. Paste the API key and click **Save key**.
2. Click **Load models** (it usually loads automatically after saving).
3. Pick a model.

The list is sorted by output price, cheapest first. `★` marks models at or below
$0.60 per 1M output tokens.

Good starting points for translation (as of December 2026):

| Model | Input / output per 1M | Notes |
|---|---:|---|
| `hy4-flash` | $0.07 / $0.28 | default: cheap input, 1M context, $100/mo allowance |
| `mimo-v2.6-flash` | $0.14 / $0.28 | similar price, ZDR |
| `qwen3.8-flash` | $0.15 / $0.47 | cheap and fast, ZDR |
| `glm-5.3-flash` | $0.15 / $0.50 | cheap, 1M context, ZDR |
| `deepseek-v4.1-flash` | $0.15 / $0.60 | 1M context, peak-hour multiplier may apply |
| `claude-haiku-5-5` | $0.10 / $0.50 | small allowance ($15/mo) |

Prices come from OpenCode's model list and can change. The extension always
shows the current fetched values. Contributor models have separate data terms
(and may be region-limited); the model details call that out. Most Go chat
models support image input; the model details show **image input** when they do.

## Use

### Page translation

- Open a normal `http(s)` page.
- Click the toolbar icon → **Translate this page**, or press `Alt+Shift+T`.
- Translations appear below the original blocks, in bilingual mode.
- Click **Show original** to remove the injected translations and stop.
- Scroll to load more paragraphs; only blocks near the viewport are queued.
- Double-click a translated block to copy it via the extension, even on sites
  that block normal copy shortcuts.

The popup status shows translated/total blocks. If a model skips a paragraph,
you get an inline **Retry** button.

### Selection translation

- Select text on the page.
- Click the floating **文 Translate** button near the selection.
- The translation opens in a panel. Select it or click **Copy**.
- This uses the browser selection API, not the page's context menu or copy
  handler, so it also works on sites that suppress right-click or copying.

### Image translation

- Hover a reasonably large `<img>` (at least 120×80).
- Click **文 Image** in the top-right of the image.
- The extension fetches the image, sends it to a vision-capable Go model, and
  shows OCR + translation in the panel.
- If your selected model doesn't support image input, the extension picks a
  cheap vision-capable fallback automatically. The panel shows which model ran.

Image translation works on normal `http(s)` images and `data:image/...` URLs.
It does not handle CSS background images, page-local `blob:` images, SVG, or
text baked into canvas/video. It shows the translation in a panel rather than
drawing it over the image.

## Cost and rate limits

- A typical article is a few thousand tokens. Cached paragraphs are free.
- The extension batches 8 blocks / ~3.2k characters per request.
- `hy4-flash` is a cheap default with a large allowance; a full article is
  usually a fraction of a cent.
- Selection translation is one small request. Image translation costs more
  because vision tokens are larger; it is user-triggered and cached by image URL.
- Go has a 5-hour, weekly, and monthly allowance. HTTP 429 means you hit one;
  wait or switch models. The extension shows the error and stops the batch.
- The free contributor models are excluded: OpenCode only allows those inside
  OpenCode itself, not through API keys.

## OpenCode Go policy note

OpenCode Go is sold for coding-agent traffic. Its docs say traffic is monitored
for abuse and clients should send typical coding-agent requests. Page
translation is **not** a typical coding request.

Use this for personal experiments. If you want to distribute it to other people
or build a product on Go, ask OpenCode first or use pay-as-you-go Console
credits. Don't be the reason they tighten the rules.

## Privacy

- The API key is stored in `browser.storage.local` in this Firefox profile.
- Page text, selected text, requested images, and your API key are sent only to
  `https://opencode.ai`.
- Page URLs and titles are not sent to the model. Image requests send the image
  itself plus your target language.
- Translation is on-demand, so only trigger it on pages whose text/images you're
  comfortable sending to the model provider.
- Translations are cached in the extension's IndexedDB cache (30 days).
- No analytics, telemetry, or third-party server.
- LLM output is inserted with `textContent`, never `innerHTML`.
- The `clipboardWrite` permission is used only by the panel's **Copy** button
  and double-click-to-copy on translated page text.

## Limitations (v1)

- Bilingual mode only; no translation-only/hover mode.
- No PDF, EPUB, or YouTube/Netflix subtitle translation.
- Top frame only; cross-origin iframes are not translated.
- Open shadow roots are handled; closed shadow roots are not.
- Div/leaf-block detection is heuristic. It dramatically improves coverage on
  app-like sites, but can translate a UI label or miss text inside unusual
  layouts. Site rules are the next step.
- Image translation supports `<img>` (http(s)/data), not CSS backgrounds,
  `blob:` images, SVG, canvas/video, or overlay replacement inside the image.
- The prompt translates plain text; inline links/bold formatting inside a
  paragraph are not preserved in the translation line.
- SPA pages get new blocks translated via `MutationObserver`, but changing text
  inside an already translated block is not re-translated.
- Selection inside iframes and canvas-rendered text are not supported.
- Firefox only (MV3 event page + `background.scripts`; not Chrome-compatible
  as-is).

## Credits and inspiration

Subtranslate is an independent open-source project. It does not include source
code from TWP or Immersive Translate.

- **[Translate Web Pages (TWP)](https://github.com/FilipePS/Traduzir-paginas-web)**
  by **Filipe Ps** — a Firefox-first, open-source page translator (MPL-2.0).
  Its simple toolbar/shortcut flow and bilingual reading model were a major
  inspiration.
- **[Immersive Translate](https://immersivetranslate.com/)** by the Immersive
  Translate team — the side-by-side bilingual reading experience, selection
  translation, image translation, and the broader “translate the web without
  leaving it” product direction shaped this project’s UX. Immersive Translate
  is not open source; no code was used.
- **[OpenCode](https://opencode.ai/)** — for the OpenCode Go inference API and
  model catalog.
- **Firefox / Mozilla** — for the WebExtensions platform.

See [CREDITS.md](CREDITS.md) for links and the full attribution note.

## Contributing

Issues and PRs are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Security reports should follow
[SECURITY.md](SECURITY.md).

The project is intentionally local-first: no developer backend, no telemetry,
and no content sent anywhere except the provider the user configured.

## License

MIT. See [LICENSE](LICENSE).

## Development

The source is **strict TypeScript** (`strict`, `noUncheckedIndexedAccess`,
`noUnusedLocals`, `noUnusedParameters`) bundled with esbuild. This project uses
**pnpm**.

```bash
pnpm install             # TypeScript, esbuild, jsdom, web-ext
pnpm run typecheck       # tsc --noEmit for src + tests
pnpm test                # builds dist/ then runs the TypeScript tests
pnpm run lint            # builds dist/ then runs web-ext lint
pnpm run start           # builds dist/ and launches web-ext run
pnpm run build           # builds the loadable extension in dist/
pnpm run package         # builds an unsigned zip in web-ext-artifacts/
```

The built zip is unsigned. For a normal Firefox install you need to sign it
through AMO; for development use **Load Temporary Add-on** on
`dist/manifest.json` or `pnpm run start`.

The code is split by responsibility — background API/cache/stream modules,
content extraction/translator/UI modules, and small shared UI/lib helpers.
Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the runtime flow,
message contracts, and a "where to change things" table.

```
public/manifest.json     manifest source of truth
public/*.html/.css       popup/options static UI
public/icons/            extension icons
src/types.ts             shared runtime/port/settings/status contracts
src/background/          event wiring, models, cache, SSE, batches, selection, images
src/content/             page translator, extractor, selection, image tools, shadow UI
src/popup/index.ts       toolbar UI + model picker
src/options/index.ts     API key + model settings
src/ui/                  settings load, DOM helper, model formatting
src/lib/                 models, parser, languages, error helper
scripts/build.mjs        esbuild + static asset build
tsconfig.json            strict TypeScript config for src
tsconfig.test.json       typecheck config for src + tests
test/*.test.ts           node:test unit + jsdom DOM tests
docs/ARCHITECTURE.md     runtime flow + module map
dist/                     generated extension (gitignored)
```

## Troubleshooting

**"Reload this page once"** — the content script wasn't present on a page that
was already open when the extension loaded. Reload the page, or click Translate
(it injects on demand).

**401** — wrong/revoked API key. Create a new key.

**403** — the key/workspace can't use that model (no Go subscription, model
restricted, or a free model). Pick a paid Go model from the list.

**429** — Go rate/usage limit. Wait for the reset or choose another model.

**No models loaded** — the key must have Models-only access and the workspace
needs an active Go plan. Check the Console, then refresh.

**The translation is blank or lacks markers** — cheap models occasionally don't
follow the numbered format. Try a slightly stronger model, or use Retry on the
skipped paragraph.

**The image button doesn't appear** — it only targets visible `<img>` elements
at least 120×80. CSS background images, `blob:` images, SVG, and canvas/video
text are not supported.

**Image translation says it couldn't load the image** — some hosts block
hotlinking or require a referer. Try another image, or a screenshot image that
is directly reachable over http(s).

**The selection button doesn't appear** — selection inside iframes, canvas, or
closed shadow roots isn't visible to the content script. Some sites also disable
text selection entirely; page translation still works.

**Copy doesn't work** — the panel text is selectable, so you can copy it
manually. The extension also has the `clipboardWrite` permission for its Copy
button; refresh the page after updating the extension.
