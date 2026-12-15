# Privacy policy

Subtranslate is a local Firefox extension. It has no analytics, telemetry, or
developer-operated server.

## What is sent where

- **Page text** is sent to the model provider configured by the user
  (currently OpenCode Go at `https://opencode.ai`) when the user starts page
  translation.
- **Selected text** is sent to the configured provider when the user presses the
  floating selection translation button.
- **Images** are fetched by the extension and sent to the configured provider
  when the user presses the image translation button.
- **The API key** is sent to the configured provider as authentication.
- **Page URLs and titles are not sent to the model.**

OpenCode Go is a third-party service. Its own privacy and data-retention terms
apply to requests made with the user's key. The extension cannot control how
the provider retains or uses request data.

## What is stored locally

- The API key in `browser.storage.local`.
- The normalized model list and the selected model/target language.
- A 30-day IndexedDB translation cache (source text hash and translated text).
- No page history, browsing history, or analytics.

The API key is stored in the Firefox profile and is not encrypted at rest beyond
the protection Firefox provides for the profile. Anyone with access to the
profile may be able to read extension storage.

## Clipboard

The `clipboardWrite` permission is used only when the user clicks a **Copy**
button or double-clicks a translated block. The extension never reads the
clipboard.

## Deleting data

- Remove the API key in Settings → **Remove**.
- Clear the extension's site data / IndexedDB in Firefox if you want to delete
  the translation cache immediately.
- Uninstalling the extension removes its local storage.

## Contact

Open an issue at <https://github.com/typosbro/subtranslate/issues> for privacy
questions. Do not include API keys or private page content in an issue.
