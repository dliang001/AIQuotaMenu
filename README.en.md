# Yuguang · AIQuotaMenu

A macOS menu bar utility for AI quotas, billing credits and membership benefits. English and Simplified Chinese UI. [简体中文](README.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md) · [Changes](CHANGELOG.md)

**2.0 Beta 2 — open source.** [GPL-3.0-only](LICENSE) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md)

Commercial use and forks are welcome. When conveying covered binaries, provide Corresponding Source as specified in section 6. Third-party components retain their own licences. No notarized official installer is available. Source builds require macOS 14+, Xcode Command Line Tools and Node.js 22+. No npm dependencies. The web features require Google Chrome in `/Applications`; other sources work without Chrome. Provider-specific CLIs and desktop apps are only needed for the sources you select.

```sh
node --test test.mjs
./privacy-check.sh
./build.sh
open build/AIQuotaMenu.app
```

**Language:** Choose **English** or **简体中文** on the first screen or in the gear menu. Changes are immediate and saved on this Mac. The default is Simplified Chinese for a Chinese primary system language, English otherwise. This changes the app only, not websites, account nicknames or provider messages.

1. Click the menu bar gauge. Select individual sources under **Privacy & Sources** and confirm with **Allow selected sources**. Nothing is selected on first launch or upgrade from v1. Manual refresh is the default. No developer accounts or sessions are bundled.
2. Go to **Sources** and add an independent Google or OpenAI login. Log in yourself on the official website, then click **Verify**. Each group refreshes its selected profile only. Existing Chrome debugging is an advanced opt-in, not required for independent logins.
3. Press ⌘R to refresh approved quotas. Enabling **Auto** schedules checks. Desktop claims require separate permission and a per-client switch. Avoid running them while working in the client. Results depend on provider availability, current login, region and UI language. Never assume an unknown balance is zero.
4. Settings → **Privacy & Sources**: deselect sources to revoke, or use the bottom reset command after closing dedicated windows. Reset moves registered browser profiles to Trash. Empty Trash yourself only after review.

| Source | Scope |
|---|---|
| ChatGPT / Gemini | Web plan limits; OpenAI Platform and Cloud / AI Studio billing are separate permissions. |
| Google benefits | Visible membership perks and explicit offers. Official redemption only. |
| Codex / Antigravity / Grok / Claude Code | Installed CLI; Claude Code only checks login status. |
| Kimi Code / DeepSeek | Local provider credential and official usage or balance API. |
| Claude / Grok / WorkBuddy / Kimi / MiniMax web | Optional existing local Chrome debugging connection. |
| WorkBuddy, MiniMax Code, ZCode | Experimental desktop activity checks and separate opt-in actions. Not every real reward flow has been validated. |

The local DMG workflow embeds a pinned, verified Node runtime and its licence. `./package.sh --local` is for developer QA only. We recommend notarization for distribution. Do not bypass Apple security checks. `--release` requires a valid Developer ID Application identity and a Keychain profile for notarization. Release availability must be confirmed separately.
