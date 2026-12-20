# Yuguang · AIQuotaMenu

A macOS menu bar utility for AI quotas, billing credits and membership benefits. Chinese UI. [简体中文](README.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Changes](CHANGELOG.md)

**2.0 Beta 1 — private evaluation.** No public release or open-source licence has been granted. Source builds require macOS 14+, Xcode Command Line Tools and Node.js 22+. No npm dependencies. The web features require Google Chrome in `/Applications`; other sources work without Chrome. Provider-specific CLIs and desktop apps are only needed for the sources you select.

```sh
node --test test.mjs
./privacy-check.sh
./build.sh
open build/AIQuotaMenu.app
```

1. Click the menu bar gauge. Select individual sources under **隐私与来源** and confirm with **允许所选来源**. Nothing is selected on first launch or upgrade from v1. Manual refresh is the default. No developer accounts or sessions are bundled.
2. Go to **来源** and add an independent Google or OpenAI login. Log in yourself on the official website, then click **核对**. Each group refreshes its selected profile only. Existing Chrome debugging is an advanced opt-in, not required for independent logins.
3. Press ⌘R to refresh approved quotas. Enabling **自动** schedules checks. Desktop claims require separate permission and a per-client switch. Avoid running them while working in the client. Results depend on provider availability, current login, region and UI language. Never assume an unknown balance is zero.
4. Settings → **隐私与来源**: deselect sources to revoke, or use the bottom reset command after closing dedicated windows. Reset moves registered browser profiles to Trash. Empty Trash yourself only after review.

| Source | Scope |
|---|---|
| ChatGPT / Gemini | Web plan limits; OpenAI Platform and Cloud / AI Studio billing are separate permissions. |
| Google benefits | Visible membership perks and explicit offers. Official redemption only. |
| Codex / Antigravity / Grok / Claude Code | Installed CLI; Claude Code only checks login status. |
| Kimi Code / DeepSeek | Local provider credential and official usage or balance API. |
| Claude / Grok / WorkBuddy / Kimi / MiniMax web | Optional existing local Chrome debugging connection. |
| WorkBuddy, MiniMax Code, ZCode | Experimental desktop activity checks and separate opt-in actions. Not every real reward flow has been validated. |

The local DMG workflow embeds a pinned, verified Node runtime and its licence. `./package.sh --local` is for developer QA only. Do not redistribute unnotarized images or bypass Apple security checks. `--release` requires a valid Developer ID Application identity and a Keychain profile for notarization. Release availability must be confirmed separately.
