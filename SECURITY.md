# Security policy

## Reporting a vulnerability

Please do **not** open a public issue for security problems. Use GitHub's
private vulnerability reporting for this repository:

<https://github.com/typosbro/subtranslate/security/advisories/new>

Include:

- A description of the issue and impact
- Steps to reproduce
- Firefox and extension versions
- Whether an API key, page content, or clipboard data is exposed

## Scope

Relevant areas:

- API key storage and transmission
- Content-script isolation and prompt-injection handling
- Cross-site image fetching and SSRF-like behavior
- Clipboard handling
- XSS through model output or extension UI
- Permission misuse

## Handling

The project is a local, open-source extension with no backend. Reports are
reviewed on a best-effort basis. Please allow time for a fix before public
disclosure.
