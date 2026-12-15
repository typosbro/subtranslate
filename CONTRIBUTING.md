# Contributing

Thanks for considering a contribution. Subtranslate is a small Firefox
WebExtension written in strict TypeScript and bundled with esbuild.

## Development setup

This project uses **pnpm**.

```bash
pnpm install
pnpm run typecheck
pnpm test
pnpm run lint
pnpm run start     # builds dist/ and runs web-ext
pnpm run build     # loadable extension in dist/
pnpm run package   # unsigned zip in web-ext-artifacts/
```

Load `dist/manifest.json` through `about:debugging#/runtime/this-firefox` if you
do not want to use `web-ext run`.

## Architecture

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing code. It
explains the runtime message contracts, the page/selection/image flows, and
which module owns each responsibility.

## What to work on

Good first issues:

- Site-specific extraction rules for app-like pages
- Image translation fallbacks (screenshots, `blob:` images, CSS backgrounds)
- Translation-only and hover modes
- Inline formatting preservation inside paragraphs
- Subtitle and PDF support
- Tests for DOM edge cases

Open an issue before a large feature so the approach can be discussed.

## Code style

- Strict TypeScript, Firefox MV3, esbuild only for bundling.
- Keep the extension dependent only on the user's API key — no developer
  backend, telemetry, or proxy.
- Prefer typed contracts in `src/types.ts` over `any`. Explicit `any` is only
  acceptable at external boundaries and should be narrowed immediately.
- Use `textContent` / DOM nodes for model output, never `innerHTML`.
- Store secrets only in `browser.storage.local`; never commit API keys.
- Keep UI code accessible and keyboard-friendly where practical.
- Add or update tests for parser, model normalization, and DOM behavior.

## Pull requests

1. Fork the repo and create a topic branch.
2. Run `pnpm run typecheck`, `pnpm test`, and `pnpm run lint`.
3. Describe the user-visible change and include screenshots for UI changes.
4. Note any new permissions or data flows in the PR and update `PRIVACY.md` /
   `README.md` when needed.
5. Keep provider-specific behavior behind a clear provider boundary.

## Data and privacy rules

- Do not add analytics or third-party tracking.
- Do not send page content anywhere except the provider the user configured.
- Do not log page text, selected text, images, or API keys.
- New permissions must be explained in the README and privacy policy.

## Credit

By contributing, you agree that your contribution is licensed under the MIT
license in `LICENSE`. Please keep the inspiration credits in `CREDITS.md`
accurate.
