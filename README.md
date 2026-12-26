<!-- ProductiveHix · Repository overview · Product direction: December 2026
Implementation baseline: accessible main snapshot ba81cb8 (2026-12-19).
<div align="center">
  <img src="./apps/web/public/icon.png" alt="ProductiveHix logo" width="86" height="86" />
<h1>ProductiveHix</h1>
<h3>Plan your day. Understand what happened. Make tomorrow easier.</h3>
<p>
    A personal execution and improvement workspace for people who want to work with intention,<br />
    understand their habits, and make progress without managing another complicated system.
  </p>
<p>
    <img alt="Development status: Active development" src="https://img.shields.io/badge/status-active%20development-8B5CF6?style=flat-square" />
    <img alt="Architecture: Web first" src="https://img.shields.io/badge/architecture-web%20first-64748B?style=flat-square" />
    <img alt="License: Proprietary" src="https://img.shields.io/badge/license-proprietary-64748B?style=flat-square" />
  </p>
<p>
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" />
    <img alt="Next.js" src="https://img.shields.io/badge/Next.js-111827?style=flat-square&amp;logo=nextdotjs&amp;logoColor=white" />
    <img alt="React" src="https://img.shields.io/badge/React-087EA4?style=flat-square&amp;logo=react&amp;logoColor=white" />
    <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&amp;logo=postgresql&amp;logoColor=white" />
    <img alt="Prisma" src="https://img.shields.io/badge/Prisma-34445A?style=flat-square&amp;logo=prisma&amp;logoColor=white" />
    <img alt="Express" src="https://img.shields.io/badge/Express-404040?style=flat-square&amp;logo=express&amp;logoColor=white" />
    <img alt="Turborepo" src="https://img.shields.io/badge/Turborepo-EF4444?style=flat-square&amp;logo=turborepo&amp;logoColor=white" />
  </p>
<p>
    <a href="#the-product">Product</a> &nbsp;·&nbsp;
    <a href="#the-intelligence-layer">Intelligence</a> &nbsp;·&nbsp;
    <a href="#system-architecture">Architecture</a> &nbsp;·&nbsp;
    <a href="#local-development">Development</a> &nbsp;·&nbsp;
    <a href="#roadmap">Roadmap</a>
  </p>
</div>
---
The product
Most task managers help you organize what you intend to do. Most time trackers explain where recorded computer time went. Neither, on its own, closes the gap between intention and execution.
ProductiveHix brings planning, task management, optional activity observation, reflection and AI assistance into one personal workspace. It is designed for independent developers, students, self-directed learners and knowledge workers who want to improve how they work, not simply measure more of it.
The long-term goal is to help people answer four questions:
<table>
  <tr>
    <td width="50%">
      <h3>01 · What should I do?</h3>
      Capture tasks, set priorities and create a realistic daily plan.
    </td>
    <td width="50%">
      <h3>02 · What actually happened?</h3>
      Reconstruct the day from recorded activity, task outcomes and optional self-report.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>03 · What keeps happening?</h3>
      Understand recurring friction, estimation errors and context changes using your own evidence.
    </td>
    <td width="50%">
      <h3>04 · What should I change?</h3>
      Explore a small, practical adjustment and evaluate whether it helped.
    </td>
  </tr>
</table>
```mermaid
flowchart LR
    P("Plan") --> E("Execute")
    E --> O("Observe")
    O --> U("Understand")
    U --> A("Adapt")
    A --> P

    classDef plan fill:#EDE9FE,stroke:#8B5CF6,color:#32215F,stroke-width:1.5px
    classDef activity fill:#DBEAFE,stroke:#60A5FA,color:#173C76,stroke-width:1.5px
    classDef insight fill:#E0F2FE,stroke:#0EA5E9,color:#164C63,stroke-width:1.5px
    classDef adapt fill:#D1FAE5,stroke:#34D399,color:#145B43,stroke-width:1.5px
    class P plan
    class E,O activity
    class U insight
    class A adapt
```
> **Simple at the surface. Sophisticated underneath.** The user should not need to maintain an analytics system in order to benefit from one.
A workspace that grows with you
Experience	What it is designed to do	Development status
Today	Daily goals, task worklist, scheduling, capacity and day-end reflection.	🟢 Implemented foundation
Tasks	List, Kanban and history; task creation, filtering, statuses, priorities and estimates.	🟢 Implemented foundation
AI	Conversational workspace with streaming generation and conversation storage.	🟢 Implemented foundation
Timeline	Date-based activity, breakdowns, categorization rules and evidence inspection.	🟢 Implemented foundation
Focus / Sessions	Deliberate work blocks, task association and session history.	🟢 Implemented foundation
Insights & Patterns	Evidence-backed descriptions of repeated behaviour and meaningful changes.	🟡 Existing engine and views; consolidation and validation planned
Learning	Optional topic tracking, recall questions and reflection on what was learned.	🟡 Backend foundation; UI incomplete
Desktop & Extension	Optional observation, device pairing, browser activity, reminders and focus guard.	🟡 Development integrations; distribution and reliability validation pending
Personal intelligence	AI-assisted plans, transparent memory, contextual hypotheses and small experiments.	⚪ Planned
> [!NOTE]
> Statuses describe the accessible source baseline, not a claim of production readiness. The current AI runtime is conversational; its system prompt explicitly distinguishes the conversation from unavailable product records. The deeper intelligence features below describe the intended architecture, not already-shipped functionality. The December 2026 redesign is ongoing.
From a first plan to a personal feedback loop
```mermaid
flowchart TB
    subgraph Front["Start here · Web workspace"]
        direction LR
        T["Today"] --- K["Tasks"] --- C["AI conversation"]
    end
    Front --> M["Optional observation and reflection"]
    M --> V["Timeline · What happened"]
    V --> I["Insights · What recurs"]
    I --> H["Personal hypothesis"]
    H --> X["Optional small experiment"]
    X --> T
    I --> L["Optional learning and recall"]

    classDef front fill:#EDE9FE,stroke:#8B5CF6,color:#352362
    classDef observation fill:#DBEAFE,stroke:#60A5FA,color:#193C71
    classDef depth fill:#D1FAE5,stroke:#34D399,color:#145B43
    class T,K,C front
    class M,V observation
    class I,H,X,L depth
```
The first visit should be useful with only a browser. Desktop observation, browser tracking, timers and periodic check-ins are optional extensions of the experience. Deeper analysis should appear when it has sufficient evidence or when the user asks to explore it.
The intended navigation consolidates Patterns and weekly Review into Insights, moves Devices into Settings, and keeps Focus and Learning optional. Existing routes are retained while the redesign evolves.
---
The intelligence layer
ProductiveHix is not intended to be a generic chatbot next to a task list. The target architecture combines measurable product evidence, user-controlled context and research-informed interventions, with the LLM responsible for explanation, reasoning and proposals rather than inventing facts.
1. A truth model, not a productivity score
Layer	Meaning	Example
Intention	What the user planned or committed to.	Study arrays at 9 AM for 50 minutes.
Observation	What a connected source actually recorded.	An editor and documentation were observed during part of that interval.
Reflection	What the user reports or corrects.	The first portion was offline study.
Outcome	What is known about task or goal completion.	The practice questions were completed.
Retention	What the learner can recall or demonstrate later.	Explain the two-pointer approach without notes.
Pattern	A repeatable relationship supported by comparable evidence.	Recorded starts are often later than the original plan.
Recommendation	A proposed adjustment, not an established fact.	Define an easier first step for tomorrow.
An open application is not proof of attention. A completed task is not necessarily a completed goal. Missing telemetry is not proof of inactivity, distraction, sleep or failure. An interval can remain unknown.
The target Plan vs Happened calendar preserves prior intention separately from revised schedules and observed activity. The source already includes task schedule history and timeline snapshots; a complete committed-plan version contract remains a foundation milestone. Corrections must not silently erase the evidence needed to understand the original plan.
2. Four responsibilities, one intelligence loop
```mermaid
flowchart TB
    subgraph UI["Product experience"]
        direction LR
        PLAN["Plan and tasks"]
        TIME["Timeline"]
        INS["Insights"]
        CHAT["AI workspace"]
    end

    subgraph ENGINE["Target intelligence services"]
        direction TB
        MET["Deterministic metrics"]
        EVI["Evidence and eligibility gates"]
        MEM["Confirmed memory and preferences"]
        MOD["Revisable personal hypotheses"]
        LIB["Audited intervention library"]
        EXP["Personal experiment evaluation"]
        AI["AI orchestration"]
        ACT["Validated action proposals"]
        MET --> EVI --> MOD
        EXP --> MOD
        MEM --> AI
        EVI --> AI
        MOD --> AI
        LIB --> AI
        AI --> ACT
        ACT --> EXP
    end

    PG[("PostgreSQL · canonical records")]
    PLAN --> PG
    TIME --> PG
    PG --> MET
    PG --> MEM
    PG --> EXP
    EVI --> INS
    CHAT --> AI
    ACT --> PLAN

    classDef ui fill:#EDE9FE,stroke:#8B5CF6,color:#352362
    classDef evidence fill:#DBEAFE,stroke:#60A5FA,color:#193C71
    classDef learning fill:#D1FAE5,stroke:#34D399,color:#145B43
    classDef data fill:#F1F5F9,stroke:#94A3B8,color:#334155
    class PLAN,TIME,INS,CHAT,AI,ACT ui
    class MET,EVI evidence
    class MEM,MOD,LIB,EXP learning
    class PG data
```
Service	Owns
Analytics	Time arithmetic, plan comparison, coverage, baselines and reproducible metrics.
Evidence	Provenance, sample sufficiency, comparability, freshness, uncertainty and correction lineage.
Personal context	Explicit goals and preferences, relevant memories, and separately identified hypotheses.
Interventions	Research-supported candidates, eligibility, limitations and personal-experiment outcomes.
AI orchestration	Retrieval, explanation, structured proposals and user-authorized assistance.
All five responsibilities should be independently testable. Model responses must not become canonical data merely because they sound plausible.
3. Personalization without permanent labels
The planned memory architecture separates three conceptual contracts. The Markdown names describe exportable, human-readable views; structured PostgreSQL records are the intended source of truth.
<table>
  <tr>
    <th align="left" width="24%">Contract</th>
    <th align="left">Purpose</th>
  </tr>
  <tr>
    <td><code>SOUL.md</code></td>
    <td>Product-wide behavioural rules plus user-controlled communication preferences: directness, explanation depth and proactive assistance.</td>
  </tr>
  <tr>
    <td><code>MEMORY.md</code></td>
    <td>Confirmed goals, constraints, working preferences and durable user-provided facts. Editable, scoped, timestamped and revocable.</td>
  </tr>
  <tr>
    <td><code>MODEL.md</code></td>
    <td>Visible, context-specific hypotheses about recurring work behaviour. Evidence-linked, contestable, expiring and never a covert personality profile.</td>
  </tr>
</table>
For example, the hypotheses “starting a study task is often harder than continuing it” and “a smaller first step may help” are different claims. The former needs observation; the latter needs an intervention test. Neither should become a permanent trait label.
Retrieve only relevant, current and permitted context. Use structured filters and lexical search first; add hybrid semantic retrieval with pgvector if evaluation justifies it. Memory deletion and corrections must also invalidate applicable derived claims and retrieval indexes.
4. From evidence to a useful action
```mermaid
flowchart TD
    S["Comparable observations"] --> G{"Enough reliable evidence?"}
    G -->|No| N["Insufficient or unknown"]
    G -->|Yes| D["Descriptive finding"]
    D --> H["Revisable hypothesis"]
    H --> C{"User wants to explore?"}
    C -->|No| Q["Keep or dismiss finding"]
    C -->|Yes| R["Retrieve eligible intervention"]
    R --> P["Propose a small change"]
    P --> X{"User accepts?"}
    X -->|No| Q
    X -->|Yes| E["Record exposure and outcomes"]
    E --> V["Evaluate with limitations"]
    V -->|Retain, revise or abandon| D

    classDef neutral fill:#F1F5F9,stroke:#94A3B8,color:#334155
    classDef evidence fill:#DBEAFE,stroke:#60A5FA,color:#193C71
    classDef decision fill:#FEF3C7,stroke:#D97706,color:#78350F
    classDef action fill:#D1FAE5,stroke:#34D399,color:#145B43
    class S,D,H evidence
    class G,C,X decision
    class N,Q neutral
    class R,P,E,V action
```
The present detector catalog contains implementations for examples including start friction, schedule variance, planned versus actual duration, context switching, task fragmentation and continuous activity. Time-of-day associations and other contextual patterns are not universal prescriptions.
Future promotion rules should depend on each finding's coverage, comparable occasions, distinct days, denominator and uncertainty. A weekly review interval is not a universal statistical baseline. A short personal trial may establish feasibility or preference without establishing causality.
<details>
<summary><strong>Explore the intended analytics repertoire</strong></summary>
Question	Measurement candidate
Did I start when I intended to?	Initiation latency and known versus unknown start outcomes
How realistic was my workload?	Committed effort, task outcome and observed or confirmed effort
Do I estimate similar work accurately?	Estimate-error distribution, completed and incomplete task accounting
How do I return after interruptions?	Task-linked resumption intervals and context transitions
What did I actually observe?	Activity mix, source coverage, unresolved categories and gaps
What repeats over time?	Within-person comparisons, qualified baselines and recurrence
Did trying a change help?	Eligible opportunities, exposure, outcomes and uncertainty
What do I still remember?	Topic-linked delayed recall and user-confirmed learning evidence
The analytics backlog is intentionally larger than the first release. A calculation should ship only when its inputs are trustworthy and the result supports a meaningful user decision.
</details>
5. A research-informed approach
The research program investigates execution friction, planning, self-regulation, prompts, memory, personalization, learning and individual interventions. Its systematic-screening approach separates empirical findings, transfer limitations and hypotheses. It supports an internal intervention library, not a claim that ProductiveHix itself is clinically or scientifically proven.
Treat literature as candidate evidence, not a verdict about an individual.
Track source locators, limitations, intended outcomes and contraindications.
Prefer small reversible interventions over a broad personality taxonomy.
Separate descriptive findings, prediction and evidence of intervention benefit.
Validate research entries and personal results before promoting recommendations.
The full research corpus is not represented as production data in this repository. No diagnostic assessment or guaranteed improvement is part of the product claim.
---
System architecture
Current implementation
ProductiveHix is a TypeScript monorepo: Next.js for the web experience, Express for product endpoints, a provider-agnostic AI runtime, an ActivityWatch-backed desktop bridge, a Chromium extension, PostgreSQL-backed persistence and a separate materialization worker.
```mermaid
flowchart TB
    subgraph Clients["Client surfaces"]
        direction LR
        W["Next.js web"]
        B["Chromium extension"]
        D["Desktop bridge"]
    end

    AW["ActivityWatch local REST"] --> D
    W -->|"REST and WebSocket"| API["Express API"]
    B -->|"Browser telemetry and product actions"| API
    D -->|"Paired telemetry batches"| API

    API --> AUTH["Auth, validation and services"]
    AUTH --> DB[("PostgreSQL via Prisma")]
    AUTH --> AI["AI runtime"]
    AI --> PROVIDERS["Groq / Gemini"]
    AUTH --> ANALYTICS["Shared analytics"]
    ANALYTICS --> DB

    DB -->|"Work rows and outbox"| WORKER["Background worker"]
    WORKER -->|"Timeline and pattern computation"| ANALYTICS
    WORKER -->|"Materialized results"| DB

    classDef client fill:#EDE9FE,stroke:#8B5CF6,color:#352362
    classDef service fill:#DBEAFE,stroke:#60A5FA,color:#193C71
    classDef worker fill:#D1FAE5,stroke:#34D399,color:#145B43
    classDef storage fill:#F1F5F9,stroke:#94A3B8,color:#334155
    class W,B,D client
    class API,AUTH,AI,ANALYTICS service
    class AW,WORKER worker
    class DB,PROVIDERS storage
```
<details>
<summary><strong>How the existing telemetry pipeline works</strong></summary>
```mermaid
sequenceDiagram
    participant AW as ActivityWatch
    participant D as Desktop bridge
    participant API as Express API
    participant DB as PostgreSQL
    participant W as Worker
    participant UI as Web workspace

    AW-->>D: Local window / AFK observations
    D->>D: Normalize and queue events
    D->>API: Upload paired telemetry batch
    API->>DB: Persist observations and schedule work
    API-->>D: Batch acknowledgement
    W->>DB: Claim timeline work / outbox rows
    W->>W: Build activity blocks and evidence
    W->>DB: Store derived timeline and pattern results
    UI->>API: Request day or analysis
    API-->>UI: Return available materialized evidence
```
The desktop collector uses ActivityWatch REST rather than implementing its own native window watcher. The browser extension supplies browser-side context. Attribution and reconciliation must distinguish overlapping sources, known-away states and unrecorded gaps. Future display aggregation must never destroy original evidence; brief events may be visually grouped without changing measured totals.
</details>
Architecture decisions
Decision	Rationale
PostgreSQL first	Canonical user, task, plan, observation, conversation and derived-result records. Avoid dual authoritative stores.
Postgres-backed workers	Existing leased work rows and outbox support asynchronous processing without Redis or BullMQ.
ActivityWatch bridge	Reuse an established local observation source instead of recreating OS watchers.
Deterministic analytics	Measurements are reproducible, testable and independent of LLM output.
Typed, server-owned AI tools (planned)	Narrow authenticated retrieval and action contracts; no arbitrary production SQL.
DuckDB offline only (target)	Optional rebuildable analytics extracts when cohort analysis or volume warrants it; not another product-path database.
Measured retrieval upgrades (target)	Start with scoped structured/lexical retrieval before introducing pgvector or another index.
AI action boundary — target design
```mermaid
sequenceDiagram
    actor U as User
    participant UI as AI workspace
    participant O as AI orchestrator
    participant R as Read tools
    participant A as Action service
    participant DB as PostgreSQL

    U->>UI: Replan tomorrow around unfinished work
    UI->>O: Request with authenticated context
    O->>R: Get permitted tasks, constraints and evidence
    R->>DB: Scoped, validated reads
    R-->>O: Typed facts and limitations
    O-->>UI: Proposed plan with changes
    UI-->>U: Preview original vs proposed schedule
    alt User approves
        U->>UI: Approve
        UI->>A: Execute approved proposal
        A->>DB: Validate and write new revision
        A-->>UI: Outcome and undo reference
    else User edits or rejects
        U->>UI: Edit or cancel
        UI-->>U: No silent mutation
    end
```
This is the proposed mechanism for task creation, scheduling, rescheduling and categorization-rule drafts. The current conversation runtime does not expose these product actions. The intended read tool contract includes identity derived by the server, explicit source and time bounds, numeric provenance and sufficient coverage. Separate confirmation and validation controls apply to mutations.
---
Technology stack
Area	Technology
Frontend	Next.js App Router, React, TypeScript
Interface	Tailwind CSS, Framer Motion, Lucide, dnd-kit
State and forms	TanStack Query, React Hook Form, Zod
Visualization	Recharts
API	Node.js, Express, WebSocket, Pino, Helmet
Persistence	PostgreSQL, Prisma, PostgreSQL adapter
Intelligence	Groq SDK, Google Gen AI SDK, provider abstraction
Analytics	Shared TypeScript analytics, simple-statistics
Observation	ActivityWatch REST, Chrome Manifest V3 extension
Background processing	PostgreSQL work table, outbox, timeline and pattern workers
Tooling	pnpm workspaces, Turborepo, tsup, Vitest, ESLint, Prettier
Repository structure
```text
Productivity-Hix/
├── apps/
│   ├── web/          # Next.js product workspace and feature modules
│   ├── api/          # Express HTTP API, auth, WebSocket and domain services
│   ├── ai/           # Provider adapters, model config and streaming runtime
│   ├── desktop/      # ActivityWatch bridge, pairing, local queue and sync
│   ├── extension/    # Chromium MV3 popup, background, telemetry and focus guard
│   └── worker/       # Postgres outbox, timeline / pattern materialization
├── packages/
│   ├── db/           # Prisma schema, migrations, database client
│   ├── analytics/    # Metrics, semantic evidence, detectors and baselines
│   ├── data/         # Ingestion and data access
│   ├── telemetry/    # Event contracts and normalization
│   ├── activitywatch/ # REST client, discovery and parsing
│   ├── types/        # Shared domain contracts
│   ├── validation/   # Shared Zod schemas and invariants
│   ├── ui/           # Shared UI primitives and design tokens
│   ├── eslint-config/
│   ├── prettier-config/
│   ├── tailwind-config/
│   └── typescript-config/
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── LICENSE
└── THIRD_PARTY_NOTICES.md
```
Source guide
Looking for	Start here
Pages and feature ownership	Web application
Endpoint registration	Express app
Database model	Prisma schema
AI provider interface	AI provider module
Current AI context boundary	Chat prompt contract
Deterministic pattern analysis	Detector catalog
Worker orchestration	Worker bootstrap
Desktop observation	Desktop bridge
Browser permission scope	Extension manifest
Shared validation	Validation package
UI design tokens	Shared UI package
---
Local development
> [!IMPORTANT]
> The repository is governed by its [proprietary license](./LICENSE). The following instructions are for authorized development and review environments only. They are not a grant of permission to host or redistribute the software.
The commands below use the accessible workspace manifests. Use a dedicated local database or an approved development instance. A fresh-machine installation has not been validated in this README update.
Prerequisites
Node.js 24 or newer and the repository-pinned pnpm version (see package.json).
PostgreSQL with a development database and migration permissions.
Optional: ActivityWatch running locally for desktop observations.
Optional: a Groq or Gemini API credential for conversational AI.
Optional: a Chromium-based browser for unpacked extension testing.
1. Install dependencies
From an authorized checkout at the monorepo root:
```bash
pnpm install --frozen-lockfile
```
2. Configure the environment
Copy the provided templates. Bash example (on Windows, use your preferred shell or copy the files manually).
```bash
cp packages/db/.env.example packages/db/.env
cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env

# Optional subsystems
cp apps/ai/.env.example apps/ai/.env
cp apps/desktop/.env.example apps/desktop/.env
```
Location	Main configuration
`packages/db/.env`	`DATABASE_URL`, `DIRECT_URL` (direct migration connection)
`apps/api/.env`	`API_PORT`, `WEB_ORIGIN`, `DATABASE_URL`, local auth configuration
`apps/web/.env.local`	`NEXT_PUBLIC_API_URL`, optional `NEXT_PUBLIC_WS_URL` and development identity
`apps/worker/.env`	`DATABASE_URL`, outbox polling configuration
`apps/ai/.env`	`AI_PROVIDER`, `AI_MODEL`, provider-specific API key
`apps/desktop/.env`	`ACTIVITYWATCH_BASE_URL`, `PRODUCTIVEHIX_API_URL`, local development identity
Use the same intended development database for the API and worker. Never commit real credentials. Development authentication bypasses are strictly for isolated local testing, never a production identity mechanism.
<details>
<summary><strong>Optional AI configuration</strong></summary>
The provider must be configured with a supported model and its matching credential. Choose either Groq or Gemini. For example:
```dotenv
AI_PROVIDER=groq
AI_MODEL=<supported-groq-model>
GROQ_API_KEY=<your-local-development-key>
```
The values above are placeholders. The checked-in AI environment template is the reference for configuration. If AI is not configured, the planner and task workspace should remain independent of a model provider.
</details>
3. Prepare the database
```bash
pnpm --filter @repo/db db:validate
pnpm --filter @repo/db db:status
```
Review the migration history before applying it. The accessible history includes incremental migrations, so an empty database may require an approved initial baseline. Do not reset a shared database or assume schema push reproduces SQL-only invariants.
After the development database is ready and its migration baseline is confirmed:
```bash
pnpm --filter @repo/db db:deploy
pnpm --filter @repo/db build
pnpm --filter @repo/db db:seed-catalog
```
4. Run the core workspace
Run each process in a separate terminal from the root.
```bash
# API
pnpm --filter @repo/api dev

# Web app
pnpm --filter web dev

# Background materialization
pnpm --filter @repo/worker dev
```
Service	Local endpoint
Web	http://localhost:5173
API	http://localhost:5000
API health	http://localhost:5000/api/health
ActivityWatch (optional, separately running)	http://127.0.0.1:5600
A health response confirms that the API is responding, not that every subsystem is healthy. Verify database access, authentication and worker materialization separately.
5. Connect optional observation
<details>
<summary><strong>Desktop bridge</strong></summary>
Start ActivityWatch locally, configure the desktop environment and pair the bridge through the web workspace:
```bash
pnpm --filter @repo/desktop start --pair
```
For subsequent runs:
```bash
pnpm --filter @repo/desktop start
```
The bridge reads ActivityWatch's local API, queues observations and uploads them to ProductiveHix after pairing (or through explicitly enabled development auth). The existing component is a development bridge; a signed consumer installer is a separate delivery milestone.
</details>
<details>
<summary><strong>Browser extension</strong></summary>
```bash
pnpm --filter @repo/extension build
```
Open the Chromium extension-management page (for Chrome: `chrome://extensions`).
Enable Developer mode.
Choose Load unpacked and select `apps/extension/dist`.
Open the extension popup and verify account connection and permissions.
Review the manifest before enabling tracking. The current manifest is configured for local endpoints and includes broad content-script matching; production permissions should be reviewed and minimized.
</details>
Quality checks
```bash
pnpm lint
pnpm check-types
pnpm test
pnpm build
```
Some integration tests require a configured database or running services. Run package-specific tests in isolation when debugging, for example:
```bash
pnpm --filter @repo/api test
pnpm --filter @repo/analytics test
pnpm --filter @repo/worker test
pnpm --filter web test
```
<details>
<summary><strong>API route families</strong></summary>
Area	Routes registered by the API
System and identity	`/api/health`, `/api/auth`, `/api/user`
Planning and execution	`/api/plans`, `/api/tasks`, `/api/sessions`
Observation and context	`/api/activity`, `/api/telemetry`, `/api/work-contexts`
Classification	`/api/activity-rules`, `/api/attribution-corrections`
Understanding	`/api/analytics`, `/api/patterns`, `/api/insights`
Reflection and learning	`/api/check-ins`, `/api/learning`
AI	`/api/ai`, `/api/ai/conversations`
Data access	`/api/export`
These are route families, not a full API contract. See the route implementations and shared validation for specific methods, payloads, auth and error behaviour.
</details>
---
Trust and product boundaries
ProductiveHix is built around the principle that recording an event and interpreting a person are different things.
Principle	Product commitment
Choice	The target experience is useful without installing a tracker, using a timer or enabling check-ins.
Provenance	Important calculations should disclose sources, time windows, coverage and limitations.
Uncertainty	Unobserved time remains unknown unless supported by additional evidence.
Control	Users should be able to correct labels, inspect memory, decline suggestions and revoke relevant permissions.
Intention	Replanning should preserve original commitments; meaningful AI changes require appropriate approval.
Privacy	Minimize collection, scope retrieval to the authenticated user, and establish explicit retention, export and deletion policies.
No coercion	Do not rank people by productivity, shame lapses or infer permanent personality identities.
These are design commitments and acceptance criteria, not a security certification or guarantee that all controls are implemented. The existing source contains auth checks, validation, migration-level access-control work, user settings, activity rules and correction paths. Production readiness requires explicit tenancy, authorization, data lifecycle, secret management, telemetry permission and AI provider reviews.
For AI, product records, imported files, browser titles and retrieved memory are untrusted data, not privileged instructions. Planned tools must enforce permission independently of model output. Any future code execution or file analysis capability belongs in a separately bounded sandbox, never alongside production database credentials.
Roadmap
The roadmap is dependency-driven. Dates and feature availability are not promises.
```mermaid
flowchart LR
    F["Foundation"] --> P["Plan and act"]
    P --> O["Reliable observation"]
    O --> I["Evidence and review"]
    I --> E["Personal experiments"]
    E --> L["Learning depth"]

    classDef base fill:#F1F5F9,stroke:#94A3B8,color:#334155
    classDef next fill:#EDE9FE,stroke:#8B5CF6,color:#352362
    classDef later fill:#D1FAE5,stroke:#34D399,color:#145B43
    class F base
    class P,O,I next
    class E,L later
```
Stage	Focus	Exit condition
Foundation	Committed plan versions, trustworthy interval arithmetic, privacy controls, instrumentation and AI usage ledger.	Original intent is recoverable; unknown time cannot masquerade as failure.
Plan and act	Today calendar, shared task views, AI draft planner, explicit preferences and visible memory.	A user can plan and adjust work without a desktop installation.
Reliable observation	Optional desktop distribution, pairing, deduplication, categorization, Day / Stream and Plan vs Happened.	Recorded time and gaps reconcile with source evidence.
Evidence and review	Merged Insights and Patterns, evidence cards, start/resume and estimate measures, weekly review.	Each finding has sufficient data or an honest insufficient-data state.
Personal experiments	Audited intervention templates, user-visible hypotheses, lightweight result evaluation.	Recommendations can be declined, revised and evaluated without claiming false causality.
Learning depth	Topic-linked recall, optional reflective questions and learning assistance.	User benefit is demonstrated without adding compulsory management overhead.
<details>
<summary><strong>Deliberate non-goals and later-stage work</strong></summary>
Not part of the core design: hidden personality profiles, global productivity scores, compulsory check-ins, silent autonomous replanning, raw unrestricted SQL for AI, employee surveillance and hundreds of speculative detectors.
Deferred until validated: advanced calendar and external connectors, broader research workflows, code/file capabilities, opt-in voice reflection, semantic memory indexing and full learning-review tools. Desktop distribution, AI quality and willingness to pay must be validated independently of feature breadth.
</details>
License and acknowledgements
ProductiveHix is proprietary software. See LICENSE for terms and THIRD_PARTY_NOTICES.md for attribution and applicable third-party licenses. Public source visibility does not mean the project is open source.
The project uses ActivityWatch as the local desktop observation source. The TypeScript, React, PostgreSQL, Prisma and other open-source ecosystems provide the foundation on which the product is built. ProductiveHix is independent of these projects; their licenses remain applicable to their respective components.
<br />
<div align="center">
  <img src="./apps/web/public/icon.png" alt="" width="36" height="36" />
ProductiveHix
Make your intentions visible. Make your next step easier.
<sub>Designed for people, built around evidence.</sub>
</div>
