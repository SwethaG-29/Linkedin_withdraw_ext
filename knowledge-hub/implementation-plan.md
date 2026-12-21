# Implementation plan

Status, decisions and remaining work for the LinkedIn Sent Invitation Withdrawer.

## Status (2026-12-15)

| Item | State |
|------|-------|
| Skeleton: manifest.json and content.js | Written. `node --check` passes on content.js and manifest.json is valid JSON |
| Checked by the owner on LinkedIn | The Sent page has no Load more button, so loading is scroll only. LinkedIn's per-invitation dialog confirms with a Withdraw button |
| Selectors against today's LinkedIn | The old tiers matched nothing on the live page (2026-12-15): hashed class names, no data-view-name, and Withdraw is a link. They were replaced, then dry-run read only: a control was found on every row and a label was parsed on every row |
| Not exercised yet | The real click on a Withdraw control, LinkedIn's dialog, and an actual withdrawal. These need the owner's golden-path run |
| Panel placement | Still bottom-right in code. It overlaps LinkedIn's messaging dock, so it moves to top-right |
| Agents and skills under .claude/ | Written and wired. They register when a new session starts |
| Git | No repository yet. The first commit is due once the golden path passes |

## Context

A minimal Chrome extension (Manifest V3) that mass-withdraws **sent** LinkedIn invitations based on a time filter ("older than X"). The user opens the Sent invitations page while signed in. The extension injects a floating panel with a threshold dropdown and a Withdraw button. Clicking it withdraws every matching invitation one by one, confirming LinkedIn's dialog each time.

Scope is skeleton only, confirmed by the owner: no tests, no persistence, no popup, no background worker, no single-withdraw (LinkedIn already has per-row Withdraw).

## Confirmed decisions

| Question | Decision | Why |
|----------|----------|-----|
| Filter direction | Older than the threshold | Clears stale pending invitations |
| Withdrawal mode | Mass only | LinkedIn already has a per-row Withdraw button |
| Controls | Floating panel on the page | Fewest files, no popup and no message passing |
| Thresholds | 1 week, 2 weeks, 4 weeks (default), Any | LinkedIn labels are fuzzy, so bucket level is the honest accuracy |
| How rows are loaded | Scrolling only, 3 attempts at the end | Checked on LinkedIn: the page has no Load more button |
| How rows are found | The Withdraw control's aria-label, then its visible text. A row is the nearest role = listitem element | Checked on LinkedIn: class names are hashed and the control is a link |

## Loopholes found and how the skeleton handles them

| Loophole | Handling |
|----------|----------|
| No LinkedIn API exists. DOM automation is the only path | Two-tier selector cascade: a link or button whose aria-label contains "withdraw", then one whose visible text is "Withdraw". Checked on the live page 2026-12-15 |
| LinkedIn's terms prohibit automation. Mass actions can trip bot detection | 1.5s pause between withdrawals |
| Withdrawal is irreversible | A native browser prompt from the extension that states the exact match count, answered before anything is touched |
| The list uses infinite scroll and has no Load more button. Rows not in the DOM cannot match | Scroll to the bottom, wait 1.5s, count. Stop after 3 attempts in a row that add no rows |
| Timestamps are fuzzy, like "Sent 2 months ago" | Bucket-level parsing: number × 30 for months, × 7 for weeks, × 365 for years |
| Every click opens LinkedIn's confirmation dialog, whose confirm button is Withdraw | Poll for that Withdraw control and click it |
| Only signed-in users should get the feature | Free. LinkedIn redirects to login when signed out, so the content script never matches |
| LinkedIn's page CSP blocks inline handlers | Handlers are assigned with `.onclick =`, never inline attributes |
| The panel can overlap LinkedIn's bottom-right messaging dock | Open. Planned fix: anchor the panel top-right |

## Files

| Path | Role |
|------|------|
| manifest.json | Manifest V3, zero permissions, one content script matched to the Sent invitations URL |
| content.js | Everything: panel, parsing, scroll-load loop, withdraw loop |
| CLAUDE.md | Skeleton mandate, agent routing table, parallel workflow rule, git rule |
| .claude/agents/ | Four agents: dom-automation-engineer, mv3-platform-specialist, ux-designer, risk-compliance-analyst |
| .claude/skills/ | Vendored skills: chrome-extensions (24 files), dev-browser, frontend-design |
| knowledge-hub/ | These documents |

## How content.js is organised

| Function | Responsibility |
|----------|----------------|
| injectPanel() | Creates the floating panel, keeps it on the Sent route, removes it elsewhere. Re-run every 1.5s |
| setStatus() | Writes a message into the status line |
| withdrawAll() | Orchestrates one run: load, match, safety prompt, withdraw loop, final status |
| loadAllRows() | Scrolls to the bottom, waits 1.5s and counts. Stops after 3 attempts in a row that add no rows |
| scrollToEnd() | Scrolls the window and the inner list container to the bottom |
| getWithdrawButtons() | Two tiers: controls whose aria-label contains "withdraw", then controls whose visible text is "Withdraw". Dialog controls are excluded |
| getCard() | Resolves a Withdraw control to its row, the nearest element with role = listitem |
| getSentAgeDays() | Finds the label that starts with "Sent" and ends with "ago", then captures number and unit. Month × 30, week × 7, day × 1, year × 365, hour or less 0 |
| getMatchingButtons() | Dedupes rows and keeps the ones at or above the threshold |
| confirmDialog() | Polls for the Withdraw control inside LinkedIn's dialog and clicks it |

## Constants worth knowing

| Constant | Value | Meaning |
|----------|-------|---------|
| DELAY_MS | 1500 | Pause after each withdrawal. The only bot-detection mitigation |
| Load loop | 3 attempts | Scroll to the bottom, wait 1.5s, count. Stop after 3 attempts in a row that add no rows |
| confirmDialog poll | 30 × 100ms | Waits up to 3s for LinkedIn's dialog |
| Thresholds | 7 / 14 / 28 / 0 days | 1 week, 2 weeks, 4 weeks (default), Any |
| Panel check | every 1.5s | Idempotent injection, removed off the Sent route |

## Verification: golden path

1. chrome://extensions, turn on Developer mode, Load unpacked, choose the project folder.
2. Open the Sent invitations page. The panel appears.
3. Pick a threshold that matches a few rows, click Withdraw, click OK on the safety prompt. The status counts up and the rows disappear.

Detection and label parsing are already checked read only against the live page. The steps above are the first time anything is actually withdrawn, so start with a threshold that matches only a row or two.

## Out of scope on purpose

Tests, non-English UI, persistence, rate-limit backoff, retry on a failed dialog, style isolation, i18n, Chrome Web Store publishing.

## Next steps, in order

1. Start a new session so the four agents register.
2. ux-designer: move the panel to the top-right corner. One change to the cssText string in injectPanel().
3. Owner: reload the extension, then run the golden path with a threshold that matches one or two old rows.
4. If LinkedIn's dialog is not confirmed: dom-automation-engineer inspects the dialog markup and adjusts confirmDialog().
5. Once green: `git init`, then the first commit, per the CLAUDE.md Git rule.
6. Optional: `npm install -g dev-browser` so the DOM agent can probe a signed-in Chrome itself.

## References

Selector research:

- https://github.com/shaghil65/linkedin-withdraw-sent-invitations
- https://github.com/icypeas/linkedin-cleaner
- https://github.com/yashrajnayak/linkedin-invitation-manager

The selectors those projects documented no longer match. The current cascade comes from a read-only inspection of the live page on 2026-12-15.

Skills:

- https://github.com/GoogleChrome/modern-web-guidance
- https://github.com/sawyerhood/dev-browser
- https://github.com/anthropics/skills
- https://code.claude.com/docs/en/sub-agents
