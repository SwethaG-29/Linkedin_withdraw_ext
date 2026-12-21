# Architecture and internals

## 1. Component map

```mermaid
flowchart LR
    subgraph PROJ["Project folder: linkedin_ext"]
        MF["manifest.json<br/>Manifest V3, zero permissions<br/>one content script matched to the Sent invitations URL"]
        CJ["content.js<br/>one IIFE, no dependencies"]
        CM["CLAUDE.md<br/>skeleton mandate, agent routing, git rule"]
        KH["knowledge-hub/<br/>these documents"]
        subgraph DOT[".claude/"]
            AG["agents/<br/>dom-automation-engineer<br/>mv3-platform-specialist<br/>ux-designer<br/>risk-compliance-analyst"]
            SK["skills/<br/>chrome-extensions<br/>dev-browser<br/>frontend-design"]
        end
    end
    subgraph CHROME["Chrome"]
        EXP["chrome://extensions<br/>Load unpacked"]
        CS["Content script<br/>content.js running inside the LinkedIn tab"]
        subgraph PAGE["LinkedIn tab"]
            LIST["Invitation list<br/>one role = listitem row per invitation"]
            MODAL["LinkedIn's confirmation dialog<br/>role = dialog"]
            DOCK["Messaging dock<br/>bottom-right corner"]
        end
    end
    EXP -- "loads the folder" --> MF
    MF -- "declares" --> CS
    CJ -- "is the source of" --> CS
    CS -- "injects" --> PANEL["Floating panel<br/>dropdown, Withdraw, status"]
    CS -- "scrolls, reads rows, clicks Withdraw" --> LIST
    CS -- "clicks Withdraw inside" --> MODAL
    PANEL -. "can overlap, known issue" .-> DOCK
    AG -. "edits" .-> CJ
    AG -. "edits" .-> MF
    SK -. "preloaded into" .-> AG
```

Deliberately absent:

- No background service worker.
- No popup or toolbar page.
- No permissions of any kind.
- No network calls. Nothing leaves the browser.
- No build step and no dependencies.

## 2. One withdraw run, step by step

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant P as Floating panel, content.js
    participant L as LinkedIn page DOM
    U->>P: Pick a threshold, click Withdraw
    loop Scroll, wait 1.5s, count. Stop after 3 attempts in a row add no rows
        P->>L: Scroll to the bottom of the page
        L-->>P: New rows rendered, or none once the end is reached
    end
    P->>L: Read each row's Sent X ago label
    P->>P: Turn each label into days, keep rows at or above the threshold
    alt No matches
        P-->>U: Status: No matching invitations found
    else N matches
        P->>U: Safety prompt from the extension, a native browser dialog: Withdraw N invitation(s)?
        alt User clicks Cancel
            P-->>U: Status: Cancelled
        else User clicks OK
            loop For each matching row
                P->>L: Click the Withdraw control on the row
                L-->>P: LinkedIn's confirmation dialog opens
                P->>L: Click Withdraw inside LinkedIn's dialog
                L-->>P: Row removed from the list
                P-->>U: Status: k withdrawn
                Note over P: Wait 1.5s before the next row
            end
            P-->>U: Status: Done, N withdrawn
        end
    end
```

Loading is scroll only. The Sent page has no Load more button, so the script scrolls to the bottom, waits 1.5s and counts. It stops after 3 attempts in a row that add no rows.

## 3. The two dialogs in the code

| Call in content.js | Which dialog | Role |
|--------------------|--------------|------|
| `confirm(...)` inside withdrawAll() | The extension's own safety prompt, native to the browser | The user answers it once. OK starts the run, Cancel stops it |
| `confirmDialog()` | LinkedIn's confirmation dialog | The script finds LinkedIn's Withdraw control inside the dialog and clicks it. The user never touches this one |

## 4. Selector cascade

Class names on LinkedIn are hashed, so the code hooks on things that carry meaning: the control's aria-label, its visible text, the row's role and the label's wording.

```mermaid
flowchart TD
    B["getWithdrawButtons()"] --> T1{"Tier 1: a link or button inside main<br/>whose aria-label contains withdraw"}
    T1 -- "Found" --> CARD
    T1 -- "None" --> T2["Tier 2: a link or button inside main<br/>whose visible text is Withdraw"]
    T2 --> CARD["getCard(): the nearest element with role = listitem,<br/>else the control itself"]
    CARD --> AGE["getSentAgeDays(): find the element whose text<br/>starts with Sent and ends with ago"]
    AGE --> SKIP["No such label: the row is skipped"]
    AGE --> DAYS["A number of days"]
    DAYS --> MATCH{"Threshold is Any,<br/>or days at least threshold?"}
    MATCH -- "Yes" --> OUT["Control added to the withdraw list"]
    MATCH -- "No" --> OUT2["Skipped"]
```

Controls inside LinkedIn's dialog are left out of the list.

Checked on the live page (2026-12-15):

| Part | What the page has today | Consequence |
|------|-------------------------|-------------|
| Class names | Hashed, for example `aoxayy` | CSS classes are useless as hooks |
| `data-view-name` | Not present anywhere on the page | An older tier based on it matched nothing |
| `.invitation-card` | Not present anywhere on the page | An older tier based on it matched nothing |
| Withdraw control | A link with an aria-label containing "withdraw" and the text "Withdraw" | An older tier that only looked at buttons matched nothing |
| Row | An element with `role="listitem"`, exactly one control per row | Reliable hook for the row |
| Time label | "Sent 2 months ago", "Sent 20 minutes ago" | Ends with "ago", long unit words |

A read-only dry run of this cascade on that page found a control on every row and parsed a label on every row. Nothing was clicked.

## 5. How "Sent X ago" becomes days

Worked example for a row that reads "Sent 2 months ago", checked against the 4 weeks threshold.

```mermaid
flowchart LR
    L["Label: Sent 2 months ago"] --> R["The pattern captures n = 2 and unit months"]
    R --> U{"Unit starts with"}
    U -- "mo" --> A1["days = n × 30<br/>so 2 × 30 = 60"]
    U -- "w" --> A2["days = n × 7<br/>so 3 weeks would give 21"]
    U -- "d" --> A3["days = n<br/>so 5 days would give 5"]
    U -- "y" --> A4["days = n × 365<br/>so 1 year would give 365"]
    U -- "h, m or s" --> A5["days = 0<br/>so 20 minutes gives 0"]
    A1 & A2 & A3 & A4 & A5 --> C{"Threshold is Any,<br/>or days at least threshold?"}
    C -- "Yes. 60 is at least 28" --> M["Keep the row"]
    C -- "No" --> N["Skip the row"]
```

Labels seen on the live page and how they convert:

| Label on the page | Conversion | Days | Matches 28 days, the 4 weeks threshold? |
|-------------------|------------|------|------------------------------------------|
| Sent 20 minutes ago | 20 × 0 | 0 | No |
| Sent 2 months ago | 2 × 30 | 60 | Yes |

Two patterns do the work in getSentAgeDays():

```
SENT_RE = /^Sent\s+[\w\s]+ago$/
AGE_RE  = /(\d+)\s*(months?|mo|weeks?|w|days?|d|hours?|h|minutes?|m|seconds?|s|years?|yrs?|y)\s+ago/i
```

| Pattern | What it does |
|---------|--------------|
| `SENT_RE` | Picks the label. The row's class names are hashed, so the label is found by its shape: text that starts with "Sent" and ends with "ago" |
| `AGE_RE` | From that label, captures the number and the unit word, in long or short form, for example "2 months" or "2mo" |

After the capture, the code lowercases the unit and looks at its first letters: mo means 30, w means 7, d means 1, y means 365, anything else is 0.

Accuracy: "2 months" really means somewhere around two months. The code treats it as exactly 60 days, so the result is a bucket and not an exact age.

Checked on the live page on 2026-12-15: labels end with "ago" and use long unit words, so both patterns match. If LinkedIn changes the wording, nothing matches under a time threshold, and SENT_RE needs a one-line change.

## 6. Troubleshooting decision tree

```mermaid
flowchart TD
    S{"Symptom"} --> A["Panel not appearing"]
    S --> B["Rows not withdrawing"]
    S --> C["Withdrawals stop in the middle of a run"]

    A --> A1{"Signed in and on the Sent invitations URL?"}
    A1 -- "No" --> A2["Sign in, open the Sent tab, reload"]
    A1 -- "Yes" --> A3{"Extension enabled and loaded without errors?"}
    A3 -- "No" --> A4["mv3-platform-specialist: validate manifest.json, reload at chrome://extensions"]
    A3 -- "Yes" --> A5["dom-automation-engineer: read the tab console for content.js errors"]

    B --> B1{"Which selector tier matches the live DOM?"}
    B1 -- "Tier 1, the aria-label" --> B2["Selector is fine, look further down"]
    B1 -- "Tier 2, visible text only" --> B3["dom-automation-engineer: update the selector cascade, minimal change"]
    B1 -- "No tier matches" --> B3
    B2 --> B4{"Row label starts with Sent and ends in ago?"}
    B4 -- "No" --> B5["dom-automation-engineer: adjust SENT_RE in getSentAgeDays()"]
    B4 -- "Yes" --> B6{"Withdraw control inside LinkedIn's dialog found within 3s?"}
    B6 -- "No" --> B7["dom-automation-engineer: inspect the dialog markup"]
    B6 -- "Yes" --> B8["Threshold too high: no row is old enough"]

    C --> C1["risk-compliance-analyst: look for account restriction signals, stop for the day"]
    C1 --> C2["dom-automation-engineer: resume only once the account is clear"]
```

## 7. Function map of content.js

| Function | Responsibility |
|----------|----------------|
| injectPanel() | Creates the floating panel, keeps it on the Sent route, removes it elsewhere. Re-run every 1.5s |
| setStatus() | Writes a message into the panel's status line |
| withdrawAll() | Orchestrates one run: load, match, safety prompt, withdraw loop, final status |
| loadAllRows() | Scrolls to the bottom, waits 1.5s and counts. Stops after 3 attempts in a row that add no rows |
| scrollToEnd() | Scrolls the window and the inner list container to the bottom |
| getWithdrawButtons() | Two tiers: controls whose aria-label contains "withdraw", then controls whose visible text is "Withdraw". Dialog controls are excluded |
| getCard() | Resolves a Withdraw control to its row, the nearest element with role = listitem |
| getSentAgeDays() | Finds the label that starts with "Sent" and ends with "ago", then captures number and unit. Month × 30, week × 7, day × 1, year × 365, hour or less 0 |
| getMatchingButtons() | Dedupes rows and keeps the ones at or above the threshold |
| confirmDialog() | Polls for the Withdraw control inside LinkedIn's dialog and clicks it |
