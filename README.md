
<div align="center">

  <img src="./apps/web/public/icon.png" width="90" height="90" alt="ProductiveHix Logo" />

  <h1>ProductiveHix</h1>

  <h3>Plan your day. Understand what happened. Make tomorrow easier.</h3>

  <p>
    A personal execution and improvement workspace that brings together intentional planning,
    task management, activity intelligence, learning, and personalized AI.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Status-Active_Development-8B5CF6?style=for-the-badge" alt="Development Status" />
    <img src="https://img.shields.io/badge/Architecture-Web_First-475569?style=for-the-badge" alt="Architecture" />
    <img src="https://img.shields.io/badge/License-Proprietary-64748B?style=for-the-badge" alt="License" />
  </p>

  <p>
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" />
    <img src="https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white" />
    <img src="https://img.shields.io/badge/React-087EA4?style=flat-square&logo=react&logoColor=white" />
    <img src="https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
    <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" />
    <img src="https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white" />
    <img src="https://img.shields.io/badge/Turborepo-EF4444?style=flat-square&logo=turborepo&logoColor=white" />
    <img src="https://img.shields.io/badge/pnpm-F69220?style=flat-square&logo=pnpm&logoColor=white" />
  </p>

  <p>
    <a href="#overview">Overview</a> ·
    <a href="#the-product">Product</a> ·
    <a href="#intelligence-architecture">Intelligence</a> ·
    <a href="#system-architecture">Architecture</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="#roadmap">Roadmap</a>
  </p>

</div>

---

## Overview

**ProductiveHix is a personal execution and continuous improvement system designed for self-directed learners, developers, professionals, and knowledge workers.**

Traditional productivity tools help people organize their tasks.

Time trackers help people understand where their time went.

AI assistants help people think, plan, and solve problems.

ProductiveHix aims to connect these capabilities into a single, contextual workspace that helps users understand the relationship between their intentions, actions, outcomes, and recurring behaviour.

Rather than measuring productivity through arbitrary scores, streaks, or permanent personality labels, ProductiveHix focuses on helping people make better decisions about how they work.

> **Simple at the surface. Sophisticated underneath. Personalized through evidence, not assumptions.**

## The Product

<table>
  <tr>
    <td width="50%">
      <h3>01 — Plan with intention</h3>
      Create realistic plans, organize priorities, schedule tasks, and decide what deserves your attention.
    </td>
    <td width="50%">
      <h3>02 — Understand execution</h3>
      Compare what you intended to accomplish with what actually happened throughout your day.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>03 — Discover your patterns</h3>
      Explore recurring challenges, starting difficulties, interruptions, and estimation errors using your own evidence.
    </td>
    <td width="50%">
      <h3>04 — Improve continuously</h3>
      Work with AI to explore small adjustments, evaluate their usefulness, and retain what works for you.
    </td>
  </tr>
</table>

### The Continuous Improvement Loop

```mermaid
flowchart LR
    P("Plan") --> E("Execute")
    E --> O("Observe")
    O --> U("Understand")
    U --> A("Adapt")
    A --> P

    classDef plan fill:#EDE9FE,stroke:#8B5CF6,color:#32215F,stroke-width:2px
    classDef activity fill:#DBEAFE,stroke:#60A5FA,color:#173C76,stroke-width:2px
    classDef insight fill:#E0F2FE,stroke:#0EA5E9,color:#164C63,stroke-width:2px
    classDef adapt fill:#D1FAE5,stroke:#34D399,color:#145B43,stroke-width:2px

    class P plan
    class E,O activity
    class U insight
    class A adapt
```

ProductiveHix is designed to make this feedback loop increasingly useful as the user builds a meaningful history.

---

## Product Workspace

| Workspace | Purpose | Status |
| :--- | :--- | :--- |
| **Today** | Daily planning, calendar scheduling, priorities, workload and deliberate execution. | 🟢 Foundation implemented |
| **Tasks** | Task creation, list and Kanban views, priorities, estimates and task history. | 🟢 Foundation implemented |
| **AI** | Conversational assistance, streaming responses and persistent conversations. | 🟢 Foundation implemented |
| **Timeline** | Recorded activity, contextual classification, breakdowns and evidence inspection. | 🟢 Foundation implemented |
| **Focus** | Deliberate work sessions, task association and session history. | 🟢 Sessions foundation implemented |
| **Insights & Patterns** | Evidence-backed analysis of recurring behaviours and meaningful changes. | 🟡 Existing engine; redesign planned |
| **Learning** | Topic tracking, reflection, retrieval practice and learning assistance. | 🟡 Backend foundation |
| **Browser Extension** | Browser observation, optional check-ins and focus assistance. | 🟡 Development integration |
| **Desktop Bridge** | ActivityWatch integration, device pairing and telemetry synchronization. | 🟡 Development integration |
| **Personal Intelligence** | AI planning, transparent memory, personal hypotheses and experiments. | ⚪ Planned |

> [!NOTE]
> ProductiveHix is under active development. The deeper intelligence and personalization capabilities described in this README represent the target architecture. They should not be interpreted as fully implemented or production-validated functionality.

### Progressive Product Experience

ProductiveHix should be useful on the first day without requiring users to understand every internal subsystem.

```mermaid
flowchart TB
    subgraph Core["Core Workspace"]
        direction LR
        T["Today"]
        K["Tasks"]
        C["AI"]
        T --- K --- C
    end

    T --> O["Optional Activity Observation"]
    O --> V["Timeline"]
    V --> I["Insights"]
    I --> H["Personal Hypotheses"]
    H --> X["Optional Experiments"]
    X --> T
    I --> L["Optional Learning"]

    classDef core fill:#EDE9FE,stroke:#8B5CF6,color:#352362
    classDef observation fill:#DBEAFE,stroke:#60A5FA,color:#193C71
    classDef depth fill:#D1FAE5,stroke:#34D399,color:#145B43

    class T,K,C core
    class O,V observation
    class I,H,X,L depth
```

The core workspace prioritizes Today, Tasks, and AI assistance.

Observation, advanced insights, focus sessions, check-ins, and learning are available as additional capabilities rather than compulsory workflows.

---

## Core Product Capabilities

### Today — Intentional Daily Planning

A workspace for deciding what matters today and turning those intentions into an actionable schedule.

- Daily goals and priorities.
- Scheduled and unscheduled tasks.
- Calendar-based planning.
- Optional task duration estimates.
- Workload and capacity awareness.
- Progress and task completion.
- Deliberate postponement and carryover.
- Daily reflection and shutdown workflows.

### Tasks — Flexible Task Management

A unified task system designed to support different working styles without duplicating task records.

- Compact task rows.
- Quick task capture.
- List and Kanban views.
- Task priorities and statuses.
- Task scheduling and estimates.
- Search, filtering, and historical activity.
- Contextual task actions.
- Optional association with focus sessions.

Future calendar views and planning actions will operate on the same underlying task model.

### Timeline — Planned vs Happened

A contextual reconstruction of the user's recorded day.

The Timeline is designed to separate what the user planned from what the system actually observed.

| Planned | Happened |
| :--- | :--- |
| Intended task | Recorded activity |
| Planned start | Observed or confirmed start |
| Estimated duration | Known actual duration |
| Declared priority | Recorded or user-confirmed outcome |
| Original commitment | Subsequent revisions and contextual changes |

Additional Timeline capabilities include:

- Chronological activity streams.
- Application and website breakdowns.
- Activity categories and customizable rules.
- Source-aware telemetry.
- Contextual task associations.
- Classification corrections.
- Observation coverage and unknown intervals.

> [!IMPORTANT]
> Missing telemetry is not proof of inactivity. An open application is not proof of attention. Recorded computer activity is not inherently equivalent to productive work.

### Focus — Optional Deliberate Work

Focus sessions provide a structured execution environment for users who prefer deliberate work blocks.

- Task-linked and independent sessions.
- Session timers and history.
- Pause and resume controls.
- Optional browser focus assistance.
- Session reflection and context.

Users who do not prefer timers should be able to use the product without them.

### Insights — Understanding Your Work

The Insights experience is designed to answer meaningful questions rather than simply display more charts.

Examples include:

- Why do certain tasks frequently start later than planned?
- Are my daily plans consistently overloaded?
- Which types of tasks do I underestimate?
- What happens when I return to interrupted work?
- Is my working pattern changing over time?
- Which previously attempted adjustments appear useful?

Pattern findings must remain descriptive, evidence-linked, and open to correction.

### Learning — Understanding and Retaining Knowledge

An optional learning layer intended for users who want to strengthen the relationship between time spent studying and knowledge retained.

Planned capabilities include:

- Learning-topic history.
- Contextual reflection.
- AI-generated recall questions.
- Delayed retrieval practice.
- Topic-level understanding.
- Optional voice or text reflection.

Learning depth will be introduced progressively and evaluated independently of recorded computer activity.

---

# Intelligence Architecture

ProductiveHix is designed around an intelligence system in which deterministic analytics, personal context, research-supported interventions, and AI have distinct responsibilities.

The LLM is not intended to become the source of truth for the application.

```mermaid
flowchart TB
    U["User"] --> AI["AI Orchestration"]

    subgraph Intelligence["Intelligence Services"]
        direction TB

        MET["Deterministic Analytics"]
        EVI["Evidence Qualification"]
        MEM["User-Controlled Memory"]
        MOD["Personal Hypotheses"]
        LIB["Research Intervention Library"]
        EXP["Personal Experiments"]

        MET --> EVI
        EVI --> MOD
        EXP --> MOD
    end

    MET --> AI
    EVI --> AI
    MEM --> AI
    MOD --> AI
    LIB --> AI

    AI --> ACT["Validated Action Proposals"]
    ACT --> U
    ACT --> EXP

    DB[("PostgreSQL")]

    DB --> MET
    DB --> MEM
    DB --> EXP

    classDef ai fill:#EDE9FE,stroke:#8B5CF6,color:#352362,stroke-width:2px
    classDef evidence fill:#DBEAFE,stroke:#60A5FA,color:#173C76
    classDef context fill:#D1FAE5,stroke:#34D399,color:#145B43
    classDef storage fill:#F1F5F9,stroke:#94A3B8,color:#334155

    class AI,ACT ai
    class MET,EVI evidence
    class MEM,MOD,LIB,EXP context
    class DB,U storage
```

## Intelligence Responsibilities

| Component | Responsibility |
| :--- | :--- |
| **Analytics Engine** | Calculate reproducible facts from product data. |
| **Evidence Engine** | Establish provenance, coverage, sufficiency, and uncertainty. |
| **Personal Memory** | Retain confirmed preferences, goals, and relevant user context. |
| **Personal Model** | Maintain revisable, evidence-supported behavioural hypotheses. |
| **Intervention Library** | Retrieve suitable research-informed approaches and their limitations. |
| **Experiment Engine** | Evaluate whether a proposed adjustment appears useful to an individual. |
| **AI Orchestration** | Connect these services, explain findings, and propose appropriate actions. |

## The Truth Model

ProductiveHix separates different kinds of information rather than treating them as interchangeable.

| Layer | Meaning |
| :--- | :--- |
| **Intention** | What the user planned or committed to. |
| **Observation** | What a connected source actually recorded. |
| **Reflection** | What the user reported or corrected. |
| **Outcome** | What is known about task or goal completion. |
| **Retention** | What the user can demonstrate or recall later. |
| **Pattern** | A recurring relationship supported by comparable observations. |
| **Insight** | Why a supported observation or pattern might matter. |
| **Recommendation** | A proposed action that the user may choose to consider. |

This distinction prevents the system from interpreting incomplete observations as established facts.

---

## Personalized AI

The intended AI architecture separates assistant behaviour, durable memory, and personal hypotheses into three conceptual contracts.

### SOUL · Assistant Behaviour

Defines how the assistant communicates and operates.

- User-selected communication preferences.
- Direct or supportive feedback.
- Appropriate explanation depth.
- Planning preferences.
- Proactive assistance settings.
- Product-wide evidence and safety rules.

Personalization must not encourage sycophancy, manipulation, or unsupported conclusions.

### MEMORY · User-Controlled Context

Stores relevant and explicitly managed information about the user.

- Long-term goals.
- Current priorities.
- Planning preferences.
- Availability and constraints.
- User-confirmed working preferences.
- Previously accepted or rejected suggestions.

Memory records should support provenance, confirmation, correction, expiration, deletion, and permission controls.

### MODEL · Revisable Personal Hypotheses

Represents context-specific hypotheses derived from valid observations and user feedback.

For example:

> Starting a study task appears more difficult than continuing an already-started session.

This is a hypothesis about a particular execution context, not a permanent classification of the user.

The system should allow users to inspect, challenge, correct, or dismiss such findings.

| Contract | Purpose | Intended Storage |
| :--- | :--- | :--- |
| `SOUL.md` | Communication preferences and assistant behaviour | Structured configuration |
| `MEMORY.md` | Confirmed personal context | Versioned, user-scoped records |
| `MODEL.md` | Evidence-supported personal hypotheses | Structured findings with provenance |

These Markdown files describe human-readable conceptual views and exports. PostgreSQL remains the intended authoritative storage layer.

---

## Evidence-Based Intelligence

The research-informed architecture distinguishes between:

1. Evidence that an intervention helped people in a research setting.
2. Evidence that a particular user exhibits a relevant pattern.
3. Evidence that trying the intervention helped that particular user.

The first two do not automatically establish the third.

```mermaid
flowchart TD
    S["Comparable Observations"] --> G{"Enough Reliable Evidence?"}

    G -->|No| N["Insufficient Evidence"]
    G -->|Yes| D["Descriptive Finding"]

    D --> H["Revisable Hypothesis"]
    H --> C{"User Wants to Explore?"}

    C -->|No| Q["Retain or Dismiss Finding"]
    C -->|Yes| R["Retrieve Eligible Intervention"]

    R --> P["Propose a Small Change"]
    P --> X{"User Approves?"}

    X -->|No| Q
    X -->|Yes| E["Record Exposure and Outcomes"]

    E --> V["Evaluate Results and Limitations"]
    V -->|Retain, Revise or Abandon| D

    classDef neutral fill:#F1F5F9,stroke:#94A3B8,color:#334155
    classDef evidence fill:#DBEAFE,stroke:#60A5FA,color:#193C71
    classDef decision fill:#FEF3C7,stroke:#D97706,color:#78350F
    classDef action fill:#D1FAE5,stroke:#34D399,color:#145B43

    class S,D,H evidence
    class G,C,X decision
    class N,Q neutral
    class R,P,E,V action
```

ProductiveHix does not aim to diagnose users, assign permanent personality categories, or guarantee the effectiveness of any intervention.

Its research foundation is intended to support candidate interventions, transparent limitations, and optional personal experimentation.

---

## The Analytics Engine

The analytics architecture is responsible for producing measurable, testable, and explainable calculations.

| Analytics Domain | Example Measurements |
| :--- | :--- |
| **Planning** | Planned effort, carryover, schedule variance, workload |
| **Initiation** | Start latency, confirmed starts, unknown outcomes |
| **Execution** | Task duration, completion, session continuity |
| **Time Estimation** | Estimate error, historical duration ranges |
| **Context Switching** | Recorded application and task-context transitions |
| **Resumption** | Returns to tasks after interruptions |
| **Coverage** | Observed time, missing intervals, source availability |
| **Classification** | Category distribution, unresolved activity, corrections |
| **Learning** | Topic-linked reflection and delayed recall |
| **Experiments** | Exposure, outcomes, usefulness, and uncertainty |

The existing analytics foundation includes detectors for:

- Start friction.
- Schedule variance.
- Planned versus actual duration.
- Context-switching density.
- Task execution fragmentation.
- Extended continuous activity.
- Contextual time-of-day patterns.

Additional detectors should be introduced only when their underlying observations are reliable and their findings support meaningful decisions.

### Detector Qualification

A weekly review interval is not a universal statistical threshold.

Each detector should establish its own eligibility requirements:

- Number of comparable observations.
- Number of distinct observation days.
- Evidence coverage.
- Baseline availability.
- Missing-data limitations.
- Context comparability.
- Whether the finding is descriptive or inferential.

```mermaid
stateDiagram-v2
    [*] --> Insufficient

    Insufficient --> Descriptive: Evidence available
    Descriptive --> Hypothesis: Repeated comparable evidence
    Hypothesis --> Experiment: User accepts proposal
    Experiment --> Evaluation: Outcomes recorded

    Evaluation --> Hypothesis: Revise
    Evaluation --> Retained: Useful adjustment
    Evaluation --> Dismissed: Not useful

    Hypothesis --> Descriptive: Contradictory evidence
    Descriptive --> Insufficient: Evidence invalidated
```

---

# System Architecture

ProductiveHix uses a modular TypeScript monorepo with independently owned applications and shared domain packages.

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        direction LR
        WEB["Next.js Web Application"]
        EXT["Chromium Extension"]
        DESK["Desktop Bridge"]
    end

    AW["ActivityWatch Local REST API"] --> DESK

    WEB -->|REST and WebSocket| API["Express API"]
    EXT -->|Browser Telemetry| API
    DESK -->|Telemetry Batches| API

    API --> AUTH["Authentication and Validation"]
    AUTH --> SERVICES["Domain Services"]

    SERVICES --> DB[("PostgreSQL")]
    SERVICES --> AI["AI Provider Runtime"]
    SERVICES --> ANALYTICS["Analytics Engine"]

    AI --> GROQ["Groq"]
    AI --> GEMINI["Gemini"]

    ANALYTICS --> DB

    DB -->|Work Rows and Outbox| WORKER["Background Worker"]
    WORKER -->|Timeline and Pattern Processing| ANALYTICS
    WORKER -->|Materialized Results| DB

    classDef clients fill:#EDE9FE,stroke:#8B5CF6,color:#352362
    classDef services fill:#DBEAFE,stroke:#60A5FA,color:#193C71
    classDef workers fill:#D1FAE5,stroke:#34D399,color:#145B43
    classDef storage fill:#F1F5F9,stroke:#94A3B8,color:#334155

    class WEB,EXT,DESK clients
    class API,AUTH,SERVICES,AI,ANALYTICS services
    class AW,WORKER workers
    class DB,GROQ,GEMINI storage
```

## Technology Stack

### Frontend

<p>
  <img src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/React-087EA4?style=for-the-badge&logo=react&logoColor=white" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
</p>

- Next.js App Router.
- React and TypeScript.
- Tailwind CSS.
- TanStack Query.
- Framer Motion.
- Recharts.
- React Hook Form and Zod.
- dnd-kit.
- Lucide icons.

### Backend and Persistence

<p>
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
  <img src="https://img.shields.io/badge/Express-404040?style=for-the-badge&logo=express&logoColor=white" />
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" />
  <img src="https://img.shields.io/badge/Prisma-34445A?style=for-the-badge&logo=prisma&logoColor=white" />
</p>

- Express HTTP API.
- PostgreSQL.
- Prisma ORM.
- WebSocket communication.
- Zod validation.
- Pino logging.
- PostgreSQL-backed background workers.
- Transactional outbox and materialization.

### AI, Analytics and Observation

| Area | Technology |
| :--- | :--- |
| AI providers | Groq SDK, Google Gen AI SDK |
| Conversational runtime | Provider-agnostic TypeScript abstraction |
| Analytics | Deterministic TypeScript calculations, simple-statistics |
| Desktop observation | ActivityWatch REST API |
| Browser integration | Chromium Manifest V3 |
| Semantic retrieval | PostgreSQL and optional future pgvector |
| Offline analytics | Optional future DuckDB projections |

### Developer Tooling

<p>
  <img src="https://img.shields.io/badge/Turborepo-EF4444?style=flat-square&logo=turborepo&logoColor=white" />
  <img src="https://img.shields.io/badge/pnpm-F69220?style=flat-square&logo=pnpm&logoColor=white" />
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white" />
  <img src="https://img.shields.io/badge/ESLint-4B32C3?style=flat-square&logo=eslint&logoColor=white" />
  <img src="https://img.shields.io/badge/Prettier-F7B93E?style=flat-square&logo=prettier&logoColor=black" />
</p>

---

## Telemetry and Data Processing

```mermaid
sequenceDiagram
    participant AW as ActivityWatch
    participant D as Desktop Bridge
    participant API as Express API
    participant DB as PostgreSQL
    participant W as Background Worker
    participant UI as Web Workspace

    AW-->>D: Local Activity Observations
    D->>D: Normalize and Queue Events

    D->>API: Upload Telemetry Batch
    API->>DB: Persist Observations and Work Records
    API-->>D: Acknowledge Batch

    W->>DB: Claim Pending Work
    W->>W: Reconcile Observations
    W->>W: Materialize Timeline and Evidence
    W->>DB: Persist Derived Results

    UI->>API: Request Timeline or Insights
    API->>DB: Retrieve Available Evidence
    DB-->>API: Materialized Data
    API-->>UI: Evidence and Coverage
```

### Data Architecture Principles

- PostgreSQL remains the authoritative product database.
- Telemetry ingestion and derived interpretations are separated.
- Background processing uses leased PostgreSQL work records and outbox events.
- Overlapping desktop and browser observations require reconciliation.
- Missing intervals remain explicitly unknown unless further evidence resolves them.
- Brief events may be visually aggregated without destroying original observations.
- User corrections must retain appropriate provenance.
- Historical calculations should remain reproducible.

DuckDB may be introduced as an offline, rebuildable analytical projection when measured requirements justify it. It is not intended to become a second authoritative product database.

---

## AI Tool Execution

The target AI action architecture separates reasoning, retrieval, human approval, and actual execution.

```mermaid
sequenceDiagram
    actor U as User
    participant AI as AI Orchestrator
    participant R as Read Tools
    participant A as Action Service
    participant DB as PostgreSQL

    U->>AI: Replan My Unfinished Work

    AI->>R: Retrieve Permitted Tasks and Context
    R->>DB: Authenticated Scoped Query
    DB-->>R: Relevant Product Data
    R-->>AI: Evidence and Limitations

    AI-->>U: Proposed Plan Changes

    alt User Approves
        U->>A: Approve Proposal
        A->>A: Validate Permissions and Constraints
        A->>DB: Apply Versioned Changes
        A-->>U: Result and Undo Reference
    else User Rejects or Edits
        U-->>AI: Reject or Modify Proposal
        AI-->>U: No Silent Mutation
    end
```

Planned AI capabilities include:

- Creating and updating tasks.
- Drafting daily and weekly plans.
- Proposing schedule recalibration.
- Explaining historical activity and execution patterns.
- Proposing categorization rules.
- Preparing learning and recall sessions.
- Suggesting optional personal experiments.

> [!WARNING]
> AI must never receive unrestricted production database access. Tool permissions, identity, validation, and execution must be enforced by the application rather than delegated to model output.

The existing AI runtime supports conversational interaction. Product-aware retrieval and operational tool execution are planned intelligence-layer extensions.

---

## Repository Structure

```text
Productivity-Hix/
│
├── apps/
│   ├── web/                   # Next.js product workspace
│   ├── api/                   # Express API and domain services
│   ├── ai/                    # AI runtime and provider adapters
│   ├── desktop/               # ActivityWatch desktop bridge
│   ├── extension/             # Chromium browser extension
│   └── worker/                # Background processing
│
├── packages/
│   ├── db/                    # Prisma schema and database access
│   ├── analytics/             # Metrics, evidence and detectors
│   ├── data/                  # Data access and ingestion
│   ├── telemetry/             # Event contracts and normalization
│   ├── activitywatch/         # ActivityWatch client integration
│   ├── types/                 # Shared domain contracts
│   ├── validation/            # Shared Zod schemas and invariants
│   ├── ui/                    # Shared UI primitives
│   ├── eslint-config/
│   ├── prettier-config/
│   ├── tailwind-config/
│   └── typescript-config/
│
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
├── LICENSE
├── THIRD_PARTY_NOTICES.md
└── README.md
```

### Source Navigation

| Component | Source |
| :--- | :--- |
| Web workspace | [apps/web](./apps/web) |
| Express API | [apps/api](./apps/api) |
| AI runtime | [apps/ai](./apps/ai) |
| Database schema | [schema.prisma](./packages/db/prisma/schema.prisma) |
| Analytics engine | [packages/analytics](./packages/analytics) |
| Detector catalog | [Detector Catalog](./packages/analytics/src/patterns/catalog.ts) |
| Background worker | [apps/worker](./apps/worker) |
| Desktop bridge | [apps/desktop](./apps/desktop) |
| Browser extension | [apps/extension](./apps/extension) |
| Shared validation | [packages/validation](./packages/validation) |
| Shared UI | [packages/ui](./packages/ui) |

---

# Getting Started

> [!IMPORTANT]
> ProductiveHix is proprietary software. These instructions are intended for authorized development and review environments, subject to the terms of the repository license.

## Prerequisites

Ensure the following are available:

- Node.js 24 or newer.
- pnpm, using the version declared in `package.json`.
- PostgreSQL.
- Optional Groq or Gemini API credentials.
- Optional ActivityWatch installation.
- Optional Chromium-based browser.

## 1. Install Dependencies

```bash
pnpm install --frozen-lockfile
```

## 2. Configure Environment Variables

Create local environment files using the provided templates:

```bash
cp packages/db/.env.example packages/db/.env
cp apps/api/.env.example apps/api/.env
cp apps/worker/.env.example apps/worker/.env
```

For optional AI and observation capabilities:

```bash
cp apps/ai/.env.example apps/ai/.env
cp apps/desktop/.env.example apps/desktop/.env
```

On Windows, these files may also be copied manually.

| Configuration | Purpose |
| :--- | :--- |
| `packages/db/.env` | Database and direct migration connection |
| `apps/api/.env` | API, database and authentication settings |
| `apps/web/.env.local` | Frontend API and WebSocket configuration |
| `apps/worker/.env` | Worker database and polling configuration |
| `apps/ai/.env` | Provider, model and API credentials |
| `apps/desktop/.env` | ActivityWatch and bridge configuration |

Never commit real credentials or enable development authentication bypasses in production.

<details>
<summary><strong>AI Provider Configuration</strong></summary>

```dotenv
AI_PROVIDER=groq
AI_MODEL=<supported-model>
GROQ_API_KEY=<your-api-key>
```

Alternatively, configure Gemini using the appropriate provider, model, and credential.

Consult the [AI environment template](./apps/ai/.env.example) for the current configuration contract.

</details>

## 3. Prepare the Database

Validate the database configuration and migration state:

```bash
pnpm --filter @repo/db db:validate
pnpm --filter @repo/db db:status
```

After confirming the database has the appropriate initial migration baseline:

```bash
pnpm --filter @repo/db db:deploy
pnpm --filter @repo/db build
pnpm --filter @repo/db db:seed-catalog
```

> [!CAUTION]
> Review the existing migration history before initializing an empty database. Do not reset a shared database or assume schema push preserves SQL-only migration invariants.

## 4. Start Development Services

Run each command in a separate terminal.

```bash
# Start the API
pnpm --filter @repo/api dev

# Start the web application
pnpm --filter web dev

# Start the background worker
pnpm --filter @repo/worker dev
```

| Service | Local Address |
| :--- | :--- |
| Web Application | http://localhost:5173 |
| Backend API | http://localhost:5000 |
| API Health Endpoint | http://localhost:5000/api/health |
| ActivityWatch | http://127.0.0.1:5600 |

## 5. Optional Desktop and Browser Integrations

<details>
<summary><strong>Desktop Bridge Setup</strong></summary>

Start ActivityWatch locally and configure the desktop bridge.

Pair the device with the ProductiveHix workspace:

```bash
pnpm --filter @repo/desktop start --pair
```

For subsequent runs:

```bash
pnpm --filter @repo/desktop start
```

The bridge reads observations from the ActivityWatch REST API, normalizes events, and synchronizes permitted telemetry with ProductiveHix.

A signed consumer desktop installer and distribution workflow are separate development milestones.

</details>

<details>
<summary><strong>Browser Extension Setup</strong></summary>

Build the extension:

```bash
pnpm --filter @repo/extension build
```

Then:

1. Navigate to `chrome://extensions`.
2. Enable Developer Mode.
3. Select **Load unpacked**.
4. Choose `apps/extension/dist`.
5. Verify account connection and permissions.

Review the extension manifest before enabling activity collection.

</details>

## Development Commands

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Run workspace development tasks |
| `pnpm build` | Build workspace packages |
| `pnpm lint` | Run linting |
| `pnpm check-types` | Run TypeScript checks |
| `pnpm test` | Execute workspace tests |
| `pnpm format` | Format source files |

Package-specific testing:

```bash
pnpm --filter @repo/api test
pnpm --filter @repo/analytics test
pnpm --filter @repo/worker test
pnpm --filter web test
```

Some integration tests require a configured development database or running services.

---

## API Domains

<details>
<summary><strong>Explore the API route families</strong></summary>

| Domain | Route |
| :--- | :--- |
| Health | `/api/health` |
| Authentication | `/api/auth` |
| User Preferences | `/api/user` |
| Tasks | `/api/tasks` |
| Daily Plans | `/api/plans` |
| Focus Sessions | `/api/sessions` |
| Activity | `/api/activity` |
| Telemetry | `/api/telemetry` |
| Activity Rules | `/api/activity-rules` |
| Attribution Corrections | `/api/attribution-corrections` |
| Work Contexts | `/api/work-contexts` |
| Analytics | `/api/analytics` |
| Patterns | `/api/patterns` |
| Insights | `/api/insights` |
| Check-ins | `/api/check-ins` |
| Learning | `/api/learning` |
| AI | `/api/ai` |
| Conversations | `/api/ai/conversations` |
| Export | `/api/export` |

These are route families rather than complete endpoint contracts.

See the [API implementation](./apps/api/src/routes) for supported methods, request schemas, authorization, and response behaviour.

</details>

---

# Product Principles

<table>
  <tr>
    <td width="50%">
      <h3>Evidence over assumptions</h3>
      Important findings should be connected to observable data, user feedback, and clear measurement limitations.
    </td>
    <td width="50%">
      <h3>User control over automation</h3>
      AI may assist with planning and decisions, but users should retain meaningful authority over changes.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>Personalization without profiling</h3>
      Learn relevant preferences and contextual patterns without assigning permanent personality labels.
    </td>
    <td width="50%">
      <h3>Progress without guilt</h3>
      Avoid arbitrary productivity scores, compulsory reflection, and shame-based engagement.
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>Depth without complexity</h3>
      Provide powerful capabilities while keeping the primary daily experience simple.
    </td>
    <td width="50%">
      <h3>Honesty about uncertainty</h3>
      Insufficient information is a valid outcome. The system must not fabricate certainty.
    </td>
  </tr>
</table>

## Privacy and Security

The target design prioritizes:

- Authenticated, user-scoped data access.
- Explicit consent for optional tracking and reflection.
- Transparent personal memory.
- User-controlled correction and deletion workflows.
- Minimal necessary telemetry collection.
- Independent authorization of AI tool actions.
- Appropriate retention and data lifecycle controls.
- Clear distinction between observations and inferred context.

Imported files, activity titles, websites, and retrieved memories must be treated as untrusted data rather than privileged instructions.

These principles represent product commitments and architectural requirements, not a claim of completed compliance certification.

---

# Roadmap

ProductiveHix follows a dependency-driven development strategy.

```mermaid
flowchart LR
    F["Reliable Foundation"] --> P["Planning and Execution"]
    P --> O["Reliable Observation"]
    O --> I["Evidence and Insights"]
    I --> E["Personal Experiments"]
    E --> L["Learning Intelligence"]

    classDef foundation fill:#F1F5F9,stroke:#94A3B8,color:#334155
    classDef core fill:#EDE9FE,stroke:#8B5CF6,color:#352362
    classDef depth fill:#D1FAE5,stroke:#34D399,color:#145B43

    class F foundation
    class P,O,I core
    class E,L depth
```

## Foundation and Core Workspace

- [x] TypeScript monorepo.
- [x] Web application foundation.
- [x] Tasks and daily planning.
- [x] PostgreSQL persistence.
- [x] ActivityWatch bridge foundation.
- [x] Browser extension foundation.
- [x] Initial Timeline and activity classification.
- [x] Background worker and outbox architecture.
- [x] Conversational AI runtime.
- [x] Initial analytics and pattern detectors.
- [ ] Complete committed-plan versioning.
- [ ] Unified and refined calendar planning.
- [ ] Production-ready authentication and distribution validation.
- [ ] Reliable cross-source telemetry reconciliation.

## Intelligence and Personalization

- [ ] AI draft planning and approved task actions.
- [ ] Typed, authenticated analytical tools.
- [ ] AI usage and cost instrumentation.
- [ ] Visible, user-controlled memory.
- [ ] Contextual retrieval and memory lifecycle.
- [ ] Consolidated Insights and Patterns experience.
- [ ] Per-finding evidence qualification.
- [ ] Honest weekly review.
- [ ] Audited research intervention library.
- [ ] Optional personal experimentation.
- [ ] Outcome-based recommendation refinement.

## Learning and Extended Capabilities

- [ ] Topic-level learning workspace.
- [ ] AI-assisted retrieval practice.
- [ ] Optional voice reflection.
- [ ] Learning and retention experiments.
- [ ] Validated external integrations.
- [ ] Optional semantic memory retrieval.
- [ ] Offline founder analytics projections.

> [!NOTE]
> Roadmap items are planned capabilities rather than release promises. Feature expansion depends on infrastructure readiness, evidence quality, usability, and demonstrated user value.

---

## Non-Goals

ProductiveHix is not intended to become:

- An employee surveillance platform.
- A universal productivity scoring system.
- A compulsory habit and notification manager.
- A hidden personality classification engine.
- A system that silently changes user commitments.
- A collection of speculative behavioural detectors.
- An unrestricted AI agent with production database credentials.

The objective is to help users work more intentionally, understand their own execution, and explore practical improvements without creating another management burden.

---

## License

ProductiveHix is proprietary software.

See [LICENSE](./LICENSE) for the applicable terms.

Public visibility of the source repository does not itself grant permission to modify, redistribute, host, or commercially exploit the software.

See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for third-party attribution and applicable component licenses.

## Acknowledgements

ProductiveHix uses and builds upon technologies from the following ecosystems:

- [ActivityWatch](https://github.com/ActivityWatch/activitywatch)
- [Next.js](https://nextjs.org/)
- [React](https://react.dev/)
- [PostgreSQL](https://www.postgresql.org/)
- [Prisma](https://www.prisma.io/)
- [Turborepo](https://turbo.build/)
- [TanStack Query](https://tanstack.com/query/latest)
- [Recharts](https://recharts.org/)

ProductiveHix is an independent project. Third-party components remain subject to their respective licenses.

---

<div align="center">

  <img src="./apps/web/public/icon.png" width="42" height="42" alt="ProductiveHix" />

  <h3>ProductiveHix</h3>

  <p><strong>Make your intentions visible. Make your next step easier.</strong></p>

  <sub>Designed for people. Built around evidence.</sub>

</div>
````
