# Yuguang · AIQuotaMenu

[简体中文](README.md) · [Quick start](#quick-start) · [Supported services](#supported-services) · [Roadmap](#roadmap) · [Changelog](CHANGELOG.md)

![Yuguang — AI quotas in the macOS menu bar, illustrated with sample data](docs/images/banner.png)

[![Yuguang CI](https://github.com/dliang001/AIQuotaMenu/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dliang001/AIQuotaMenu/actions/workflows/ci.yml) [![macOS 14+](https://img.shields.io/badge/macOS-14%2B-0B4F4A)](https://support.apple.com/109033) [![GPL-3.0-only](https://img.shields.io/badge/license-GPL--3.0--only-0B7064)](LICENSE) [![GitHub Stars](https://img.shields.io/github/stars/dliang001/AIQuotaMenu?style=flat&color=D9A02B)](https://github.com/dliang001/AIQuotaMenu/stargazers)

**See how much AI usage you have left, when limits reset and which credits expire next.** Yuguang keeps subscription limits, API credits and membership benefits separate in the Mac menu bar. Shared credits count once.

> **2.0 Beta 2 · Build from source.** There is no notarized official installer yet. Nothing is selected by default. Start with one service and refresh manually. Use your own provider accounts; no Yuguang account is needed.

## Quick start

You need **macOS 14+, Xcode Command Line Tools and Node.js 22+**. Check with `xcode-select -p` and `node -v`. No npm install is required. Web integrations need Google Chrome in `/Applications`.

```sh
git clone https://github.com/dliang001/AIQuotaMenu.git
cd AIQuotaMenu
node --test test.mjs && ./privacy-check.sh && ./build.sh && open build/AIQuotaMenu.app
```

Look for the gauge in the menu bar, not a Dock window. To keep the app in `~/Applications`, quit it and run `./build.sh --install`. The script refuses to overwrite a namesake with another bundle identifier. Keep Gatekeeper enabled.

### Check your first limit

For Codex alone, sign in to the official Codex CLI, allow only Codex under **Privacy & Sources**, press **⌘R**, then open **Agent**. Chrome is not needed for this check.

**Language:** Choose **English** or **简体中文** on the first screen or in the gear menu. Changes are immediate and saved on this Mac. The default is Simplified Chinese for a Chinese primary system language, English otherwise. This changes the app only, not websites, account nicknames or provider messages.

1. Click the menu bar gauge. Select individual sources under **Privacy & Sources** and confirm with **Allow selected sources**. Nothing is selected on first launch or upgrade from v1. Manual refresh is the default. No developer accounts or sessions are bundled.
2. Go to **Sources** and add an independent Google or OpenAI login. Log in yourself on the official website, then click **Verify**. Each group refreshes its selected profile only. Existing Chrome debugging is an advanced opt-in, not required for independent logins.
3. Press ⌘R to refresh approved quotas. Enabling **Auto** schedules checks. Desktop claims require separate permission and a per-client switch. Avoid running them while working in the client. Results depend on provider availability, current login, region and UI language. Never assume an unknown balance is zero.
4. Settings → **Privacy & Sources**: deselect sources to revoke, or use the bottom reset command after closing dedicated windows. Reset moves registered browser profiles to Trash. Empty Trash yourself only after review.

## Interface

These native panels use the same synthetic data. Bars show **remaining** usage, not consumption. An 8% reading is nearly depleted; a stale reading is not zero. Select an image to enlarge it.

| 简体中文 | English |
|:--:|:--:|
| ![余光：Codex、Grok 与 Antigravity 的剩余额度示例](docs/images/agent-zh.png) | ![Yuguang showing sample remaining limits and reset times](docs/images/agent-en.png) |

## Supported services

| Source | What you can check | Requirements and limits |
|---|---|---|
| ChatGPT and Gemini web | Plan, visible limits and resets | Dedicated Chrome sign-in. No guesses about image or video counts. |
| Codex, Antigravity, Grok CLI | Usage windows and resets; Codex reset passes | Sign in to each CLI. Passes are not API credits. |
| Claude Code | Sign-in status only | No quota estimate. |
| OpenAI API | Active grants, remaining balances and expiry dates | Separate billing permission. Eligibility does not mean a grant has posted. |
| Gemini API | Cloud developer grants and AI Studio eligible credits | These can refer to the same pool. Do not add them. |
| Google benefits | Google One, Developer Program and AI Studio offers | Check eligibility on the official site. Opening an offer does not redeem it. |
| DeepSeek and Kimi Code | Provider balance or usage | Opt in to local credentials per source. See [Privacy](PRIVACY.md). |
| Claude, Grok, Kimi, WorkBuddy and MiniMax web | Information visible in a signed-in browser | Advanced: existing local Chrome debugging connection. Only use trusted, dedicated profiles. |
| WorkBuddy, MiniMax Code and ZCode | Activity checks and optional claims | Experimental. Quit the signed-in desktop client first. Not every claim flow has been verified. |

**Missing a value?** Check the source permission, selected account and billing organization. Complete any verification on the official site. Plans, regions and page layouts vary. Signed out, unavailable and zero are distinct states.

## Roadmap

Planned work, not release commitments:

- **Distribution:** sign with Developer ID, notarize and test across Mac architectures before offering an installer.
- **Account isolation:** expand tests for multiple Google billing accounts, profile switches and stale readings.
- **Rewards:** verify receipts and distinguish prior claims, ineligible accounts and unknown outcomes.

## Community

[Discuss ideas](https://github.com/dliang001/AIQuotaMenu/discussions) · [Report a bug](https://github.com/dliang001/AIQuotaMenu/issues/new/choose) · [Contribute](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a vulnerability privately](https://github.com/dliang001/AIQuotaMenu/security/advisories/new)

Fork the project and submit a focused PR. Use synthetic examples only. Never post real screenshots, bills, credentials or sessions. External workflow runs need approval. Merges require a secret scan and macOS build and tests. See [Security](SECURITY.md).

**[GPL-3.0-only](LICENSE)**. Commercial use is permitted. When conveying covered binaries, provide Corresponding Source as specified in section 6. Third-party components retain their own licences.

<details>
<summary>Packaging and notarization for maintainers</summary>

The local DMG workflow embeds a pinned, verified Node runtime and its licence. `./package.sh --local` is for developer QA only. We recommend notarization for distribution. Do not bypass Apple security checks. `--release` requires a valid Developer ID Application identity and a Keychain profile for notarization. Release availability must be confirmed separately.

</details>
