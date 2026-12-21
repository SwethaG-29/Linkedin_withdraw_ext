# CLAUDE.md

## Project
LinkedIn Sent Invitation Withdrawer — Chrome Manifest V3 extension that mass-withdraws
sent LinkedIn invitations older than a selected threshold. Content script on
https://www.linkedin.com/mynetwork/invitation-manager/sent/* injects a floating panel
(threshold dropdown + Withdraw button + status line).

## Files
- manifest.json — MV3, zero permissions, single content script.
- content.js — everything: panel, "Sent X ago" parsing, scroll-load loop, withdraw loop.
- No build step, no dependencies, no popup, no background worker.
- .claude/agents/ — four project agents; route work per the table below.
- .claude/skills/ — vendored skills preloaded into agents (chrome-extensions, dev-browser, frontend-design).

## Execution mandate: skeleton only
- Minimum code that works. No tests, no smoke tests, no test frameworks.
- No error handling beyond basic status messages. No persistence, i18n, retries, backoff.
- No new abstractions, helpers, or features beyond what exists.
- Prefer the Withdraw control's aria-label, then its visible text, over CSS classes.
  LinkedIn class names are hashed; .invitation-card and data-view-name are gone (checked 2026-12-15).
- Use .onclick = assignment, not inline onclick= attributes (LinkedIn CSP blocks them).

## Agents — route work to them
| Need | Agent | Owns |
|------|-------|------|
| Selectors, scroll-load, timestamp parsing, withdraw loop, modal timing, "rows not withdrawing" | dom-automation-engineer (lead) | content.js logic |
| manifest.json, injection, CSP, permissions, "extension won't load" | mv3-platform-specialist | manifest.json |
| Panel placement/styling, button + status copy | ux-designer | panel block of content.js |
| Pacing, LinkedIn ToS / account risk, failures mid-run | risk-compliance-analyst | nothing (read-only) |
Trivial edits (a constant, a string) — do directly, no agent.

## Parallel workflow — concurrent by default
- Independent concerns → launch all relevant agents in ONE message (parallel tool calls), not one after another:
  - content.js logic + manifest.json → dom-automation-engineer ∥ mv3-platform-specialist (disjoint files)
  - any code change + a pacing/safety question → that agent ∥ risk-compliance-analyst (read-only, never conflicts)
  - unknown cause (panel not appearing) → mv3-platform-specialist ∥ dom-automation-engineer; whichever finds it fixes it
- Same file → sequential. dom-automation-engineer and ux-designer both edit content.js: never run them concurrently.
- Output of one is input to another → sequential (e.g., risk-compliance-analyst approves a delay change, then dom-automation-engineer applies it).

## Git
- Commit only working code — once the extension is verified working, git init (if needed) and commit.
- Never commit broken or half-finished states.
