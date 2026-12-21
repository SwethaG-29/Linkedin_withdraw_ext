# User flow

How a user gets from an unpacked folder to withdrawn sent invitations: every step, every branch, and what is on screen.

## Entry conditions

- Chrome with the extension loaded unpacked (Developer mode on).
- A LinkedIn account, signed in.
- At least one invitation still pending on the Sent tab.

## 1. End-to-end flow

```mermaid
flowchart TD
    A["Start: the project folder holds manifest.json and content.js"] --> B["Open chrome://extensions"]
    B --> C["Turn on Developer mode"]
    C --> D["Click Load unpacked and choose the project folder"]
    D --> E["Extension installed. It asks for zero permissions, so no prompt appears"]
    E --> F["Open the Sent invitations page: linkedin.com/mynetwork/invitation-manager/sent/"]
    F --> G{"Signed in to LinkedIn?"}
    G -- "No" --> H["LinkedIn redirects to the login page"]
    H --> H1["The URL no longer matches the content-script pattern, so no panel is injected"]
    H1 --> I["User signs in"]
    I --> F
    G -- "Yes" --> J["Page loads. content.js runs at document_idle"]
    J --> K["injectPanel() adds the floating panel"]
    K --> K1["Every 1.5s the check repeats: panel kept on the Sent tab, removed on any other page"]
    K -.-> K2["Known issue: the panel sits bottom-right and can overlap LinkedIn's messaging dock. Planned fix: move it top-right"]
    K1 --> L["Panel shows: Older than dropdown, Withdraw button, empty status line"]
    L --> M["User picks a threshold: 1 week, 2 weeks, 4 weeks (default) or Any"]
    M --> N["User clicks Withdraw"]
    N --> O["Status: Loading invitations…"]
    subgraph LOAD["Load every row. The page has no Load more button, only scrolling"]
        O --> P["Scroll to the bottom of the page"]
        P --> Q["Wait 1.5s, then count the Withdraw buttons on the page"]
        Q --> R{"3 scroll attempts in a row brought no new rows?"}
        R -- "No, new rows appeared" --> P
    end
    R -- "Yes, the end of the list is reached" --> S["Turn each row's Sent X ago label into days.<br/>Example: Sent 2 months ago gives 2 × 30 = 60 days"]
    S --> T{"Threshold is Any, or the age in days is at least the threshold?"}
    T -- "No" --> U["Card skipped"]
    T -- "Yes" --> V["Card added to the match list"]
    U --> W{"Any matches?"}
    V --> W
    W -- "None" --> X["Status: No matching invitations found"]
    X --> Z["Idle. The panel stays for another run"]
    W -- "N matches" --> Y{"Safety prompt from the extension itself, a native browser dialog: Withdraw N invitation(s)?"}
    Y -- "Cancel" --> AA["Status: Cancelled"]
    AA --> Z
    Y -- "OK, start the run" --> AB["Take the next matching card"]
    AB --> AC{"Card still in the DOM?"}
    AC -- "No" --> AD["Skip it"]
    AC -- "Yes" --> AE["Click the Withdraw button on that card"]
    AE --> AF["LinkedIn opens its own confirmation dialog. Its confirm button is labelled Withdraw"]
    AF --> AG["Poll for up to 3s to find the Withdraw button inside LinkedIn's dialog"]
    AG --> AH{"Withdraw button found?"}
    AH -- "Yes" --> AI["Click Withdraw. The invitation is withdrawn and the row disappears"]
    AH -- "No" --> AJ["Counter stays as it is"]
    AI --> AK["Status: k withdrawn"]
    AK --> AL["Wait 1.5s before the next card"]
    AJ --> AM{"More matches left?"}
    AD --> AM
    AL --> AM
    AM -- "Yes" --> AB
    AM -- "No" --> AN["Status: Done — N withdrawn"]
    AN --> AO["User reloads the page: withdrawn rows are gone and the Sent count is lower"]
    AO --> Z
```

## 2. What the user sees at each stage

| Stage | Where on screen | Text shown |
|-------|-----------------|------------|
| Install | chrome://extensions | Card "LinkedIn Sent Invitation Withdrawer". No permission warning |
| Enter | LinkedIn Sent tab | Floating panel, bottom-right: "Older than [4 weeks]" with a Withdraw button |
| Loading | Panel status line | "Loading invitations…" then "Loading invitations… N found" |
| No match | Panel status line | "No matching invitations found" |
| Safety prompt | A native browser dialog raised by the extension. Not a LinkedIn dialog | "Withdraw N invitation(s)?" with OK and Cancel. OK starts the run, Cancel stops it |
| Withdrawing | Panel status line. LinkedIn's own dialog appears for each row and the script confirms it | "1 withdrawn", "2 withdrawn", and so on. Nothing to click |
| Finished | Panel status line | "Done — N withdrawn" |
| Cancelled | Panel status line | "Cancelled" |

## 3. Two different confirmations

The run contains two dialogs. They sound alike but come from different places.

| | Safety prompt | LinkedIn's dialog |
|---|---|---|
| Who shows it | The extension, through the browser's native confirm() | LinkedIn |
| When | Once, before the run starts | Once per invitation |
| Buttons | OK and Cancel | Withdraw and Cancel |
| Who clicks | The user | The script clicks Withdraw. The user never touches it |

The OK and Cancel wording on the safety prompt is fixed by the browser. The extension cannot rename that OK button to Withdraw.

## 4. How "Sent X ago" becomes a number of days

1. The script finds the label on the row: the text that starts with "Sent" and ends with "ago".
2. A pattern captures two things: the number and the unit word, in long or short form.
3. The unit picks a factor: month 30, week 7, day 1, year 365. Hours, minutes and seconds count as 0.
4. Number × factor = age in days. The card matches when that age is at least the threshold, or when the threshold is Any.

| Label on the card | Number captured | Factor | Age in days | At least 28 days, the 4 weeks threshold? |
|-------------------|-----------------|--------|-------------|------------------------------------------|
| Sent 20 minutes ago | 20 | × 0 | 0 | No |
| Sent 3 days ago | 3 | × 1 | 3 | No |
| Sent 3 weeks ago | 3 | × 7 | 21 | No |
| Sent 6 weeks ago | 6 | × 7 | 42 | Yes |
| Sent 2 months ago | 2 | × 30 | 60 | Yes |
| Sent 1 year ago | 1 | × 365 | 365 | Yes |
| Sent 2mo ago, the short form | 2 | × 30 | 60 | Yes |

Accuracy: "2 months" really means somewhere around two months. The script treats it as exactly 60 days, so the result is a bucket and not an exact age.

Checked on the live page on 2026-12-15: labels read "Sent 2 months ago" and "Sent 20 minutes ago", so both patterns match. If LinkedIn changes the wording, nothing matches under a time threshold, and the label pattern needs a one-line change. The full chart is in [architecture.md](architecture.md).

## 5. Run state machine

The status line is the only progress indicator. This is every state a run can pass through.

```mermaid
stateDiagram-v2
    [*] --> OffRoute: content.js loaded on a page that is not the Sent tab
    OffRoute --> PanelReady: pathname starts with the Sent route
    PanelReady --> OffRoute: user leaves the Sent tab, panel removed
    PanelReady --> PanelReady: panel check re-runs every 1.5s
    PanelReady --> Loading: Withdraw clicked
    Loading --> Loading: scrolled to the bottom, new rows appeared
    Loading --> Matching: 3 scroll attempts in a row added no rows
    Matching --> NoMatches: 0 matches
    Matching --> AwaitingConfirm: N matches found
    AwaitingConfirm --> Cancelled: user clicks Cancel
    AwaitingConfirm --> Withdrawing: user clicks OK
    Withdrawing --> Withdrawing: one card withdrawn, 1.5s pause
    Withdrawing --> Done: all matches processed
    NoMatches --> PanelReady: ready for another run
    Cancelled --> PanelReady: ready for another run
    Done --> PanelReady: ready for another run
    note right of Done
        The status text stays until the next run starts
    end note
```

## 6. User journey

Effort per step, scored 1 (painful) to 5 (effortless).

```mermaid
journey
    title Withdrawing sent invitations with the extension
    section Install
      Load the unpacked folder in Chrome: 3: User
      Skip the permissions prompt entirely: 5: User
    section Reach the page
      Sign in after LinkedIn redirects: 2: User
      Open the Sent invitations tab: 4: User
      See the floating panel appear: 5: User
    section Withdraw
      Pick a threshold and click Withdraw: 4: User
      Wait while the page scrolls to the end: 3: User
      Click OK on the safety prompt: 4: User
      Watch the counter reach Done: 5: User
```

## Exit outcomes

- **Done — N withdrawn.** The withdrawals are permanent and cannot be undone.
- **No matching invitations found.** Nothing was touched.
- **Cancelled.** Nothing was touched.

## Known issue on this path

The panel is fixed to the bottom-right corner. LinkedIn's messaging dock sits in the same corner on this page, so the two can overlap. Planned fix: anchor the panel top-right instead.
