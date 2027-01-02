# Chrome Web Store Listing — Auto Withdraw — Withdraw Sent Invites for LinkedIn

> Last Updated: 2027-01-02

## Store Listing

**Extension Name** [REQUIRED]
Auto Withdraw — Withdraw Sent Invites for LinkedIn

**Short Description** [REQUIRED]
Bulk-withdraw unanswered LinkedIn invitations by age and limit, locally in your browser.

**Detailed Description** [REQUIRED]
Automatically withdraw old, unanswered LinkedIn sent connection requests directly inside your browser — nothing ever leaves your computer.

FEATURES
• Flexible age filters — Withdraw invitations older than 7, 14, 30, 60, 90, or 180 days, set a custom number of days, or clear any pending invitations.
• Oldest-first or newest-first sorting — Choose whether to remove your oldest stale requests first or start with the most recent ones.
• Per-run safety limit — Cap each cleanup session between 1 and 500 invitations so you stay in full control.
• Confirm before starting — Review the exact number of matching invitations before anything is removed.
• Calm, human-like pacing — Waits naturally between actions and automatically pauses if LinkedIn reports an error or stops confirming withdrawals.
• Live progress & activity log — Track each withdrawn or skipped invitation in real time, cancel anytime mid-run, and see your lifetime withdrawn count.

HOW TO USE
1. Open your LinkedIn Sent invitations page (linkedin.com/mynetwork/invitation-manager/sent/).
2. Click the Auto Withdraw icon in your Chrome toolbar — it automatically scans your pending list.
3. Choose your sort order, age filter, and maximum limit per run.
4. Click "Start withdrawing", confirm the count, and watch the live progress. Click "Cancel withdrawal" at any time to stop.

PRIVACY
Auto Withdraw collects zero personal data, uses no analytics or tracking, and makes zero external network requests. Your saved filter preferences and lifetime withdrawal counter stay strictly on your own device.

PERMISSIONS
• Access to linkedin.com — Needed to scan your Sent invitations list and withdraw matching requests when you start a run.
• Tabs — Needed to detect whether your active tab is on the LinkedIn Sent invitations page and provide a one-click shortcut to open it.
• Storage — Needed to remember your filter preferences and lifetime withdrawn count locally on your device.
• Scripting — Needed to connect to an already-open LinkedIn Sent invitations tab without requiring a manual page reload.

NOTE
Withdrawing a LinkedIn invitation cannot be undone, and LinkedIn prevents re-inviting the same person for up to 3 weeks. Auto Withdraw is an independent browser utility and is not affiliated with or endorsed by LinkedIn.

SUPPORT
If you face any problem or have a suggestion, please leave a comment in the Support/Reviews section

Version 1.1 — Added inline pre-run confirmation, automatic safety pause on errors, improved list scanning, and a local lifetime withdrawn counter.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Withdraws unanswered sent LinkedIn connection invitations matching the user's chosen age filter and per-run limit.

**Primary Language** [REQUIRED]
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `store-assets/store-icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 PNG (RGB) | ✅ Ready | `store-assets/screenshot-1-rules-1280x800.png` |
| Screenshot 2 [RECOMMENDED] | 1280×800 PNG (RGB) | ✅ Ready | `store-assets/screenshot-2-confirm-1280x800.png` |
| Screenshot 3 [RECOMMENDED] | 1280×800 PNG (RGB) | ✅ Ready | `store-assets/screenshot-3-progress-1280x800.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 PNG (RGB) | ✅ Ready | `store-assets/promo-small-440x280.png` |
| Marquee Promo Tile | 1400×560 PNG | ⬜ Optional | — |

### Screenshot Notes
- **Screenshot 1 (`screenshot-1-rules-1280x800.png`)**: Shows the Cleanup Rules view (`12 matching` badge, Sort filter, Which invitations age selector, Max limit per run, and Start withdrawing button).
- **Screenshot 2 (`screenshot-2-confirm-1280x800.png`)**: Shows the inline pre-run safety confirmation dialog ("Withdraw 12 matching invitations?" with Back and Yes, withdraw buttons).
- **Screenshot 3 (`screenshot-3-progress-1280x800.png`)**: Shows a completed run (`3 / 3 withdrawn`, 100% progress bar, live Withdrawn log entries, and Lifetime withdrawn counter).

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `tabs` | permissions | Checks whether the user's active tab is on `https://www.linkedin.com/mynetwork/invitation-manager/sent` so the popup can enable cleanup controls, and navigates the tab to the Sent invitations page when the user clicks "Open Sent invitations". |
| `storage` | permissions | Stores the user's chosen filter settings (sort order, age threshold, custom days, max limit per run) and their lifetime withdrawn counter locally on the device (`chrome.storage.local` only; never synced or transmitted). |
| `scripting` | permissions | Injects the extension's local content script on demand into an already-open LinkedIn Sent invitations tab if the user opens the popup immediately after installing or updating without refreshing the tab. |
| `https://www.linkedin.com/*` | host_permissions | Strictly scoped to LinkedIn so the extension can read the pending Sent invitations list, scroll to load older pending invitations, and click Withdraw and its confirmation prompt when explicitly started by the user. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

Auto Withdraw does not collect, transmit, or sell any user data. All processing happens locally inside the user's browser tab, and only the user's filter preferences and numeric lifetime withdrawn count are stored locally on the device.

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
`https://github.com/SwethaG-29/Linkedin_withdraw_ext/blob/main/PRIVACY.md`

> Push `PRIVACY.md` to `main` on GitHub before submitting so the review team receives HTTP 200 (not 404).

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
`[Fill in your Chrome Web Store Developer Display Name]`

**Contact Email** [REQUIRED]
`[Fill in your monitored developer contact email]`

**Support URL / Email** [RECOMMENDED]
`https://github.com/SwethaG-29/Linkedin_withdraw_ext/issues`

**Homepage URL** [RECOMMENDED]
`https://github.com/SwethaG-29/Linkedin_withdraw_ext`

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.1.1 | 2027-01-02 | Updated extension store title to "Auto Withdraw — Withdraw Sent Invites for LinkedIn". | Draft |
| 1.1 | 2026-12-30 | Initial Chrome Web Store release as Auto Withdraw: age/sort filters, per-run limit, inline pre-run confirmation, humanized pacing, error auto-pause, live log, and local lifetime counter. | Published |

## Review Notes

### Known Issues / Limitations
- Only operates on `https://www.linkedin.com/mynetwork/invitation-manager/sent*` while the user is signed in to LinkedIn.
- LinkedIn displays relative ages (e.g., "Sent 2 months ago"), which are converted to approximate day buckets (month = 30 days, week = 7 days, year = 365 days).
- Uses zero remote code, zero analytics, and zero `fetch()` / `XMLHttpRequest` calls.
