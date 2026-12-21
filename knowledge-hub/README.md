# Knowledge hub

Everything decided and built so far for the LinkedIn Sent Invitation Withdrawer, in one place.

| File | What it holds |
|------|---------------|
| [user-flow.md](user-flow.md) | How a user enters the extension and reaches the end result: end-to-end flow, what is on screen, run state machine, journey |
| [architecture.md](architecture.md) | Component map, withdraw sequence, selector cascade, timestamp parsing, troubleshooting tree, function map |
| [agents-workflow.md](agents-workflow.md) | Which agent owns what, what runs in parallel, skills wiring and lifecycle notes |
| [implementation-plan.md](implementation-plan.md) | Context, decisions, loopholes and handling, files, verification, status and next steps |

## Rendering the charts

Charts are Mermaid blocks inside the markdown.

- GitHub renders them automatically.
- VS Code: install "Markdown Preview Mermaid Support" and open the markdown preview.
- Browser: paste any block into https://mermaid.live.

## Status at a glance (2026-12-15)

- Skeleton written: manifest.json and content.js. Script syntax and manifest JSON verified.
- Checked by the owner on LinkedIn: the Sent page has no Load more button, so loading is scroll only. LinkedIn's per-invitation dialog confirms with a Withdraw button.
- Live DOM check (2026-12-15): the old selectors matched nothing on today's LinkedIn, so they were replaced. Row detection and label parsing are verified read only. The real withdrawal is not exercised yet.
- Live golden path on LinkedIn: not run yet. It needs the owner's signed-in session.
- Open fix: move the panel from bottom-right to top-right. It can overlap LinkedIn's messaging dock.
- Agents and skills live in .claude/. They register when a new session starts.
- No git repository yet. The first commit is due once the golden path passes.
