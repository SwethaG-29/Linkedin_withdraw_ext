# Agents, skills and parallel workflow

Four project agents live in .claude/agents/. Each one embeds the skeleton mandate, so each pushes back on scope creep by default.

## 1. Routing: which agent handles a request

```mermaid
flowchart LR
    REQ["Incoming request"] --> T{"Trivial edit: a constant or a string?"}
    T -- "Yes" --> DIRECT["Edit directly, no agent"]
    T -- "No" --> R{"Which area?"}
    R -- "Selectors, scroll-load, parsing, withdraw loop" --> DOM["dom-automation-engineer<br/>lead, owns content.js logic<br/>skills: dev-browser, chrome-extensions"]
    R -- "manifest, injection, CSP, permissions" --> MV3["mv3-platform-specialist<br/>owns manifest.json<br/>skills: chrome-extensions"]
    R -- "Panel placement, styling, copy" --> UX["ux-designer<br/>owns the panel block of content.js<br/>skills: frontend-design"]
    R -- "Pacing, ToS, account risk" --> RISK["risk-compliance-analyst<br/>read-only, owns nothing<br/>skills: none"]
```

## 2. Parallel by default, sequential when they touch the same file

```mermaid
flowchart TD
    subgraph PAR["Parallel: launch together in one message"]
        direction LR
        A1["dom-automation-engineer<br/>content.js logic"] -- "disjoint files" --- A2["mv3-platform-specialist<br/>manifest.json"]
        B1["any code agent"] -- "read-only, never conflicts" --- B2["risk-compliance-analyst"]
        C1["mv3-platform-specialist"] -- "unknown cause, panel not appearing" --- C2["dom-automation-engineer"]
    end
    subgraph SEQ["Sequential: never overlap"]
        direction LR
        S1["dom-automation-engineer"] -- "same file: content.js" --> S2["ux-designer"]
        S3["risk-compliance-analyst<br/>approves a delay change"] -- "output feeds the next step" --> S4["dom-automation-engineer<br/>applies it"]
    end
```

## 3. Skills wiring

| Agent | Skill | Source | Why this skill |
|-------|-------|--------|----------------|
| dom-automation-engineer | dev-browser | SawyerHood/dev-browser, MIT | Lets the agent probe a signed-in Chrome and test each selector tier itself, instead of asking for console output |
| dom-automation-engineer | chrome-extensions | GoogleChrome/modern-web-guidance, Apache 2.0 | Authoritative content-script and CSP rules for the file it owns |
| mv3-platform-specialist | chrome-extensions | same | Its whole domain: 20 mandatory MV3 rules plus permissions and CSP references |
| ux-designer | frontend-design | anthropics/skills, see LICENSE.txt | Copy rules map onto the panel: the button names the action, the verb stays the same through the flow, errors are directional |
| risk-compliance-analyst | none | | No skill covers LinkedIn ToS or account risk. Its judgment lives in its prompt |

## 4. Lifecycle notes

- Agents in .claude/agents/ register when a session starts. The session that created them reported "Agent type 'ux-designer' not found". A new session is needed before they can be used.
- An agent's `skills:` frontmatter preloads the full SKILL.md into that agent at startup. Reference files are read on demand.
- Two guards are written into the agent prompts because the skill defaults clash with the skeleton mandate: never create CHROMEWEBSTORE.md (this is a personal, unpacked extension), and the skeleton mandate wins over production checklists.
- dev-browser stays inert until `npm install -g dev-browser` is run.

## 5. Considered and rejected

| Skill | Source | Why rejected |
|-------|--------|--------------|
| webapp-testing | anthropics/skills | Python Playwright for local dev servers. It cannot reach a signed-in LinkedIn session and adds heavy dependencies |
| modern-web-guidance | GoogleChrome | 277 general web-feature guides. Irrelevant to a two-file content script |
| chrome-extension-developer | masayan1126 | Unvetted, and superseded by Google's official skill |
| browser-extension-developer | repomix | Good, but scoped to repomix's own codebase |
