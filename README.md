# SentClean

Clean up old, unanswered LinkedIn connection requests locally in Chrome. Nothing leaves your computer.

## What it does

- **Filter & sort** — Withdraw oldest or newest invitations past a chosen age (7–180 days, custom, or any pending).
- **Stay in control** — Set a per-run limit (1–500) and confirm before anything is removed.
- **Calm pacing** — Uses randomized human-like delays and auto-pauses if LinkedIn shows an error or stops confirming.
- **Lifetime counter** — Tracks how many invitations you have withdrawn across all runs, saved only on your device.

## Screenshots

| 1. Pick your rules | 2. Confirm before starting | 3. Track live progress |
| :---: | :---: | :---: |
| ![Pick cleanup rules](screenshots/1-rules.png) | ![Confirm before withdrawing](screenshots/2-confirm.png) | ![Live progress and withdrawn log](screenshots/3-progress.png) |

## Getting started

1. Download or clone this repository.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select this project folder.
5. Open your [LinkedIn Sent invitations](https://www.linkedin.com/mynetwork/invitation-manager/sent/) page, click the **SentClean** toolbar icon, pick your rules, and start cleaning.

## Good to know

- **100% local** — No servers, no tracking, no external requests.
- **Permanent action** — Withdrawn invitations cannot be undone, and LinkedIn blocks re-inviting the same person for 3 weeks.
- **Start small** — Use small batches (like 20–50 at a time) and stop if LinkedIn asks you to slow down.
