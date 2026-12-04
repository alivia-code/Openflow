# OpenFlow — System Design Architecture
**Version:** 5.0 — corrected engineering contract
**Date:** 30 November 2026
**Status:** Repository design baseline; contract freeze and implementation evidence remain pending
**Product baseline:** PRD v2.1, FR-01–25 and NFR-01–15
**Audience:** Engineering, QA, product owner and Codex
**Companions:** [PRD](PRD.md), [Database Design](DATABASE_DESIGN.md), [API Specification](API_SPECIFICATION.md), [OpenAPI 3.1](openapi.json), [Design](DESIGN.md), [Narration](NARRATION.md). §18 records alignment and remaining evidence gates.

## 1. Purpose, scope and authority

OpenFlow is a web-based AI motion-graphics studio. It converts a brief into researched, editable scenes, narration-synchronized animation and a real downloadable MP4, followed by controlled social publishing. Its main architectural objective is a reusable video engine, not a chatbot that generates arbitrary executable animation code.

This document owns component boundaries, runtime topology, cross-component invariants, execution and failure recovery. PRD owns product scope and policy; database design owns physical fields, indexes, transactions and migrations; API/OpenAPI owns wire schemas and endpoints; approved Stitch/DESIGN owns presentation. Do not duplicate those specifications or silently change scope. MUST denotes an invariant; proposed numeric defaults are not measured service guarantees.

| Capability | Private MVP | Complete V1 extension |
| --- | --- | --- |
| Access | Approved accounts; personal workspace | Teams, invitations and grants |
| Create | Idea, basic research/brainstorm, unified storyboard, approval, revisions | Strategist, Content DNA, originality, series/batch |
| Output | 60/90 s; Indian English male/female; 9:16 1080×1920; 30 fps H.264/AAC MP4 | 30 s, Hindi, 16:9 1920×1080, expanded motion registry |
| Media | Built-in editorial theme, verified assets, captions and narration | Brand Kit, uploads, caption settings, licensed optional music |
| Distribution | Exact-version review, export, Instagram and scheduling | YouTube, team reviews, bounded opt-in Autopilot |
| Insights | Actual project/job/publish status and usage | Social analytics and performance intelligence |


Creation preview is a valid internal milestone if real Instagram publication or scheduling is unavailable; it is not the completed publishing MVP. Public launch is a separate decision. No avatars, voice cloning, cinematic generation, billing, paid image generation, unrestricted timeline, public media sharing, real-time co-editing, extra database/queue, or automatic paid fallback. No paid service activation without separate owner authorization.

## 2. Architecture decisions

| ID | Choice | Engineering rationale / condition |
| --- | --- | --- |
| ADR-01 | Next.js + React + TypeScript/Node.js modular monolith; Tailwind CSS/shadcn/ui; separate worker runtime | One repository and domain model; CPU-heavy work outside HTTP lifetime |
| ADR-02 | Better Auth; server-side sessions | Private provisioning, account state, secure recovery; Google sign-in optional after validation |
| ADR-03 | MongoDB Atlas; development replica set acceptable | Workspace-scoped documents, immutable snapshots, atomic CAS and short multi-document transactions; verify actual plan support |
| ADR-04 | Inngest orchestration + Mongo durable job state/outbox | Durable activation and scheduling; Inngest is not render compute or a second job authority |
| ADR-05 | Gemini intelligence and primary TTS; optional ElevenLabs | Preserve approved voice configs; no Azure baseline or paid fallback |
| ADR-06 | Shared TypeScript/Zod schemas, allowlisted versioned motion registry | Reject untrusted executable output; deterministic rendering inputs |
| ADR-07 | Filesystem dev adapter; private B2 candidate; Vercel web candidate | Media stored outside DB; cloud provider choice conditional on real capability, cost, rights and fetch tests |
| ADR-08 | REST /api/v1, optimistic revisions, cursor pagination, durable idempotency | Stable frontend contract, concurrency and replay safety |
| ADR-09 | Three separate approvals; manual default | Creative approval, final QA/version review, publication confirmation are distinct |
| ADR-10 | Local Windows worker first; portable alignment adapter | Existing System.Speech prototype is not portable by assumption |
| ADR-11 | Polling first; SSE optional | Durable progress without extra infrastructure |
| ADR-12 | Independent publishing executor | Schedules cannot depend on renderer availability |
| ADR-13 | Owner-controlled quotas, capability gates and kill switches | No unapproved cost or external mutation |
| ADR-14 | Design in Stitch before application screen implementation | Actual API states, accessible responsive UX, no mock completion |


Avoid Kubernetes, separate microservices, Redis/BullMQ, vector databases or GPU infrastructure unless measured constraints justify a reviewed ADR. A process boundary is not a requirement to create another service repository.

## 3. System context and runtime topology

```mermaid
flowchart LR
  U[Browser] -->|HTTPS session| A[Next.js UI and REST API]
  A --> AUTH[Better Auth]
  A --> DB[(MongoDB)]
  D[Outbox dispatcher and reconciler] --> DB
  D -->|Job ID and event ID| I[Inngest]
  I --> H[Authenticated workflow handler]
  H --> DB
  W[Render worker] -->|Outbound claim heartbeat checkpoint| A
  W --> G[Gemini and optional ElevenLabs]
  W --> T[Research adapter]
  W --> R[Alignment Remotion FFmpeg QA]
  R --> S[(Private media storage)]
  A --> S
  H --> P[Independent publishing executor]
  P --> A
  P --> S
  P --> IG[Instagram official API]
  P --> YT[YouTube official API V1]
  H --> AN[Analytics and Autopilot V1]
  AN --> A
```
Control plane: API, domain services, MongoDB, dispatcher, orchestration and reconciliation. Owns authentication, authorization, versions, approvals, budgets, execution claims, schedules and state. Data plane: worker, AI adapters, aligner, rendering, media validation and object transfer. Owns computation, not permission decisions. Publishing has independent bounded I/O execution; it must not queue behind render slots. Workers use outbound authenticated connections; no laptop inbound public port. Browser never receives provider credentials or service tokens.

| Environment | Web/control plane | Worker/storage/orchestration |
| --- | --- | --- |
| Prototype | Existing local engine | Local Remotion/FFmpeg, cached audio, Windows alignment |
| Development | Local Next.js; isolated replica-set DB | Local worker, filesystem, Inngest dev runner; test credentials |
| Private MVP | Approved HTTPS web runtime and isolated DB | Local or approved hosted render worker; validated private object storage; continuously available publishing/control services for scheduling |
| Production candidate | Approved web host, backups, monitoring | Isolated workers scaled by measured demand; durable orchestration, dispatcher, reconciliation and publishing always available |


Hosting is not selected by assumption. Verify platform runtime limits, process lifecycle, database transaction/index support, object version/immutability and social fetch, regional privacy, egress, commercial rights and actual account/free-tier constraints before deployment. If a viable always-on publisher is unavailable, disable reliable scheduling and label the release creation preview. Local development remains supported.

## 4. Module boundaries and repository layout

Preserve existing Stage A–C code and adapt through interfaces. Paths below are suggested, not claims about local repository contents.

```text
src/
  app/                      # pages, layouts, API and authenticated handlers
  modules/
    identity/ workspaces/   # sessions, approvals, memberships, grants
    projects/ storyboard/   # draft CRUD, versions, proposals, creative approvals
    intelligence/           # brainstorm, research, DNA, originality, strategy
    media/ branding/        # asset intents, manifests, authorization, themes
    generation/ quality/    # job admission, version assembly, QA, review
    publishing/             # connections, confirmations, schedule, reconciliation
    series/ automation/     # V1 plans, batch and bounded rules
    analytics/              # V1 observation import and recommendations
    usage/ operations/      # quotas, capability checks, audit, operator controls
  engine/                   # reusable speech, alignment, registry, render, QA
  workers/                  # render runtime and independent publishing entrypoint
  infrastructure/           # Mongo, storage, provider and Inngest adapters
  shared/                   # canonical schemas, types, errors, hashing
 tests/                     # unit, integration, contract, E2E, media, recovery
 docs/
```

Domain service owns its writes; routes validate/authorize and delegate. Repositories accept explicit workspace scope; never query user-controlled ID alone. Shared contracts have no browser or server dependencies; browser bundle must exclude secrets and worker dependencies. Engine does not import UI/domain persistence. Adapters expose typed capability, timeout, error and result contracts. V1 modules are feature-gated; no speculative microservices or unfinished UI features.

| Owner | Authoritative records / behavior |
| --- | --- |
| Identity/workspaces | account status, sessions, memberships, grants, authority revision, transfer |
| Projects/storyboard | draft revision, stable scene IDs, immutable snapshots, revision proposals, storyboard approval |
| Generation/quality | logical jobs, checkpoints, render versions, governing QA, final approval |
| Media | upload state, verified byte locator/hash, references, retention |
| Publishing | connections, intent, schedule, confirmation, attempts, remote outcomes, global duplicate guards |
| Usage/operations | request bindings, outbox, operation journal, quotas, usage lines, readiness, audit |
| V1 modules | plans/items, Content DNA, rules/runs, comments, observations and recommendations |


## 5. Identity, tenant isolation and authorization

Better Auth handles identity/session mechanics; domain authorization is separate. Private access requires approved, active account plus active membership. Public signup off; email verification, recovery and session revocation tested before rollout. Personal workspace created idempotently; exactly one active owner. Platform operator is a separate role, never automatically a private-content reader; exceptional support access scoped, time-bounded and audited.

| Action | Owner | Admin | Editor | Reviewer | Viewer |
| --- | --- | --- | --- | --- | --- |
| Read | Yes | Yes | Yes | Yes | Yes |
| Create/edit/generate | Yes | Yes | Yes | No | No |
| Comment/revision request | Yes | Yes | Yes | Yes | No |
| Approve storyboard/video | Yes | Yes | No | Yes | No |
| Publish/schedule | Yes | Grant | Grant | Grant | No |
| Connections/settings | Yes | Yes | No | No | No |
| Manage lower roles | Yes | Restricted | No | No | No |
| Delete project, subject to M04 recovery gate | Yes | Yes | No | No | No |
| Assign admin/publish grant | Yes | No | No | No | No |
| Transfer/delete workspace/authorize expense | Yes | No | No | No | No |


MVP exposes personal owner only. V1 admin targets editor/reviewer/viewer only, not peer admins or owner; no granting publish indirectly or self-promotion. Viewer downgrade clears grant. Invite acceptance revalidates inviter authority and target email/identity; expire/single-use tokens. Owner transfer is explicit, recent-authenticated, expiring and accepted by active target; atomic owner pointer, membership changes and authority revision; former owner becomes admin without publish grant. No direct owner-role PATCH or owner departure leaving zero owners.

Every sensitive mutation validates account, membership, resource scope, role/grant, feature and current revision server-side. Queued work stores actor/rule provenance and rechecks current authority at claim, external submission and sensitive finalization. Cross-tenant resources return non-disclosing errors.

Shared authority guard protocol: Each authority scope has a monotonic authorityRevision and a separate submissionSerial (or equivalent write-conflict counter). Account/session revocation, membership/grant/owner changes, connection revoke, project content/approval change, rule update and platform/workspace kill switch update the corresponding guard in the same transaction as the business mutation. Arming performs conditional writes (increment submissionSerial, not authorityRevision) on every applicable guard using the authorized revision and active state, in deterministic order, plus the job/intent/attempt and relevant reservation or dedupe guard. No read-only permission snapshot suffices. Guard absence or CAS failure denies arming; transaction retry reruns authorization against current state, never reuses old reads. Account suspension conflicts across workspaces. Session-specific revocation affects work bound to that session; account-wide revoke invalidates account authority. Ordinary logout ends the interactive session. A separately confirmed schedule carries purpose-scoped authority rather than a session token; security revocation invalidates affected delegated authority. Scheduled intents remain subject to current account, membership, grant, connection and rule checks. In-flight external evidence is still recorded after revocation.

Owner-transfer creation and acceptance are two distinct commands. Creation binds current owner, active target, workspace authority revision, recent-auth evidence, expiry and one-time token hash. Acceptance requires target's current session/recent auth, unexpired pending transfer, unchanged current owner and authority revision; atomically demote former owner to admin/no publish grant, promote target, update owner pointer, consume request and increment authority revision. Unique active-owner constraint must hold after commit; demotion before promotion in the same transaction, verified against the actual Mongo index behavior. Expired, cancelled or competing transfer cannot succeed; neither party may directly patch ownership.

## 6. Data and API contracts

Mongo is the system of record for durable control state; private storage holds bytes. Use immutable render inputs and referenced artifacts, not embedded MP4/audio. Collections are logical contract names; DBD defines exact physical representation and Better Auth mappings. Store UTC timestamps and IANA intended timezone; integer milliseconds and frame indices; integer quota units and currency minor units; server-generated IDs. Bound document sizes, arrays and text; store growing history in separate collections.

| Data group | Logical entities and constraints |
| --- | --- |
| Identity | users/auth accounts/sessions, workspaces, memberships, invites, transfers; unique membership, one active owner |
| Creation | projects, storyboardVersions, revisionProposals, storyboardApprovals; draft CAS, unique version sequence, immutable approved content |
| Media/output | assets, uploadIntents, videoVersions, manifests, qualityReports, finalApprovals; immutable bytes, selected governing QA and exact hashes |
| Execution | jobs, jobAttempts/checkpoints, outbox, requestBindings; unique logical job and durable request identity, indexed claim/lease/due state |
| Publishing | socialConnections, publishRecords, publicationAttempts, destination guards; unique operation IDs, globally scoped destination/hash protection |
| Budget | providerOperations, providerAttempts, usageLines, budgetBuckets, reservations; unique settlement line and atomic multi-bucket allocation |
| Operations | capabilityEvidence, auditEvents, deletionTasks, durable deletion/recovery journal; indexed expiry/reconciliation, redaction |
| V1 | contentDNA, series/items, batch jobs, brandKits, comments, automationRules/runs, metricObservations, recommendations; scoped unique identities |


Transactions: atomic project/version pointers and approval invalidation, job/request/budget/outbox admission, claim/fence and checkpoint CAS, settlement and usage dedupe, membership/owner change, publication arming and authority guard, schedule update, asset reference/deletion transition. No network call inside a database transaction. Unique/partial indexes enforce invariants; list/claim/due indexes follow actual query shapes. Verify transaction retry and unknown commit by durable identity. TTL only for data that can safely expire (e.g. response cache, unused invite/session where applicable); never TTL unresolved effect, reservation or live reference. Explicit migrations and index verification before rollout.

### 6.1 External API conventions

REST /api/v1; authenticated session by default. Auth/health and verified OAuth callbacks, signed webhooks or purpose-bound receipts use their dedicated access rules. Resource groups: workspaces, projects, storyboard, revision proposals, jobs, versions, quality/approvals, assets, connections, publications/calendar, preferences, usage and gated V1 features. Action endpoints for approve, proposal retrieval/apply/discard, generate, cancel/retry, connect/disconnect, confirm/reschedule/reconcile, transfer request/accept; no mass-assignment of state/role. API spec defines exact routes and typed DTOs.
- 200/201 for sync read/create, 202 for durable admitted job with job ID/status URL, 204 where body unnecessary; no success response before durable commit.
- Error envelope {error:{code,message,requestId,details?,retryable?}}; validation 400/422, unauthenticated 401, unauthorized 403 or non-disclosing 404, stale/conflict 409, rate limit/quota 429, unavailable 503; stable domain codes including REVISION_CONFLICT, IDEMPOTENCY_KEY_REUSED, QUALITY_BLOCKED, APPROVAL_STALE, AUTHORITY_REVOKED, PROVIDER_UNCERTAIN, QUOTA_EXCEEDED.
- Lists use opaque cursor (bound to workspace, filter and sort), stable sort plus unique tie-breaker, bounded page size, allowlisted filters; no unbounded list/regex or count on hot path. Proposed default 20, max 100.
- Mutations of editable resources use expected revision or If-Match; conflict returns current safe revision, not last-write-wins. Side-effecting operations require an idempotency key; exact semantics in §9. Errors redact provider internals and credentials.
- Shared Zod schemas and versioned OpenAPI 3.1; contract fixtures validated in API and worker. Browser polls job state with backoff, stops at terminal state, resumes after reload. No server-side rendering of MP4 inside HTTP request.

## 7. Creation flow, versions and approval

```mermaid
flowchart TD
  A[Save idea and settings] --> B[Research and storyboard job]
  B --> C[Editable draft and scene preview]
  C --> D[Approve exact snapshot]
  D --> E[Admit generation job]
  E --> F[Actual rendered version and QA]
  F --> G[Preview and valid draft download]
  G --> H[Approve exact video and QA]
  H --> I[Confirm destination metadata and intent]
  I --> J[Publish now or schedule]
  F -->|Revision| C
```
Separate mutable draft revision, creative content epoch, immutable storyboard version, render version, governing quality report, approval and publication intent. A project rename is not creative input unless used as rendered/published text. Autosave with revision CAS; stale AI results become typed proposals for explicit apply/discard. A proposal stores proposalId, project, source job, immutable base revision/hash, typed changes, conflict status, creator and expiry policy. GET/list returns safe proposal and affected scenes; apply supplies proposal ID and expected current draft revision. If current draft differs from the proposal base, show conflict and require a newly reviewed rebased proposal (no automatic overwrite). Successful apply atomically CASes draft, validates schema, marks proposal applied and invalidates affected eligibility; discard CASes pending proposal to discarded without editing draft. Replays return original outcome. Never overwrite newer edits. Duplicate project starts independent draft without approvals, jobs or schedules. Archive/delete block new work as appropriate; restore does not reauthorize publishing. New versions never replace older bytes or scheduled version pointers silently.

| Change | Required consequence |
| --- | --- |
| Narration/visual/scene order/voice/format/theme/rendered captions/audio | New storyboard approval and new generation/final review; affected pending schedule held |
| Material fact/source/rights | Reassess affected storyboard and QA; fresh relevant approval and confirmation |
| Governing QA identity/hash changes | Final approval stale; affected schedule held; fresh review and confirmation |
| Destination/material platform metadata | Recheck capability/rights/QA if needed; fresh publisher confirmation; no unnecessary creative approval |
| Scheduled instant/timezone affecting intent | Explicit reschedule and revalidate |
| Non-rendered organizational edit | No approval invalidation |
| Authority/connection/rule revoked | Preserve history; stop new unauthorized submission; reconcile armed attempts |


Technically valid unapproved drafts may be downloaded by authorized users; invalid/corrupt output cannot. Each immutable render has a mutable control record containing governingQualityReportId, governingQualityHash, qaRevision and eligibility; reports themselves are immutable. A QA recheck job captures the expected QA revision and artifact hash; append validated report then atomically CAS the governing pointer/revision, invalidate applicable final eligibility and hold affected not-yet-armed schedules, bump approval/authority guard and write audit/outbox. On stale CAS keep report as non-governing evidence, never silently replace newer QA. Approval reads current pointer and requires expected QA revision, report ID/hash and exact set equality of required acknowledgeable warning IDs (no missing, extra, duplicate or foreign IDs). Final approval transaction conditionally writes the same guard, validates required checks and current reviewer authority, appends immutable approval and updates eligibility. Final approval binds immutable version ID, artifact hash, governing QA ID/hash/revision, exact acknowledged noncritical warning IDs, reviewer and authority evidence. Required failed or unknown checks block publication; only noncritical warnings are acknowledgeable. Historical versions require fresh current review and separate explicit publisher confirmation. Overdue schedules require Publish now, future reschedule or cancel; never silently catch up. Independently approved unrelated posts unaffected.

## 8. Reusable AI video engine

### 8.1 Canonical contracts

Use one shared strict schema (schemaVersion:1 proposed for new runtime); reject unsupported version, unknown fields and aliases. Legacy prototype fixtures need explicit migration. Canonical JSON serialization sorts object keys, preserves array order, normalizes defined text fields and includes schema/normalization version before SHA-256. Stable scene IDs survive reorder/edit. No arbitrary generated JS, HTML, shell, CSS or URLs; component props and actions allowlisted, bounded and validated.

| Contract | Required content |
| --- | --- |
| Storyboard | schemaVersion, title, locale, durationSec, aspectRatio, themeKey, voice snapshot, ordered scenes |
| Scene | sceneId, narration, estimatedDurationMs, component/version, typed props, elements, events, assetIds, claims/source links |
| Event | id, targetId, action, anchor, durationMs, offsetMs (default 0) |
| Anchor | phrase + 1-based occurrence OR textSpan + normalized Unicode code-point start/endExclusive; stable ID for independently editable anchors |
| Timing | audio/transcript SHA-256, normalization version, aligner/build, locale, durationMs, word timings/source spans, quality evidence |
| Resolved render spec | storyboardVersionId, engine/registry/schema build, config hash, dimensions/fps, durationInFrames, scene startFrame/endFrameExclusive, resolved events/captions, asset locators/hashes |
| Manifest | stage/input fingerprint, parent artifacts, exact output identities/hashes, schema/build/provider settings, validation, lineage |


durationSec = requested duration; durationMs = measured decoded media; estimatedDurationMs = planning only. Integer ms for speech; frames for rendering. Resolve repeated phrase anchors by declared occurrence or exact normalized span; unresolved critical anchor fails. Use global cumulative decoded audio offsets (not per-scene rounded totals). Canonical frame rule (retained from V3 and Stage C): for any nonnegative global timestamp tMs, use integer ceil(tMs * fps / 1000) for cue/caption/event start and exclusive end; total frames also use ceiling. Use exact cumulative decoded sample offsets (normalize to one sample rate; derive integer milliseconds once for the exported timing record). Persist integer milliseconds for speech timings and preserve exact sample offsets in the audio manifest. When a boundary has a sample offset, resolve it directly as ceil(samples × fps / sampleRate); otherwise use its canonical integer milliseconds. The worker emits resolved frames; API and UI do not recompute them. Do not separately round per-scene sample offsets into frames. Scene boundaries use the same global millisecond timeline with shared end/start boundary, not sums of independently rounded scene lengths. Event start is cue plus signed offset; narration-triggered reveals MUST NOT precede cue (negative offsets only for explicitly non-reveal preparatory actions). Resolve end from explicit global end time; reject negative/out-of-scene or empty intervals, do not silently shift them. Captions/reveals begin at the first frame at or after their cue.

Golden fixture at 30 fps (integer-ms source of truth): scene A [0,1001) → frames [0,31); scene B [1001,2002) → [31,61). Scene A cue [101,334) → [4,11); scene B cue at local 101 ms, ending at local 334 ms → global [1102,1335) → [34,41). Repeated phrase occurrence 2 must map to its own measured word span, not occurrence 1. At 48 kHz and 30 fps, also assert sample 1600 maps to frame 1, including at a scene join. Converting that sample to 34 ms first would add a frame. Assert all starts are not earlier than the resolved cue, exclusive ends adjacent at scene boundaries, no drift, and total=61 frames (not 62). Reject zero-frame interval and unsupported anchors; test captions, events, reorder, nonintegral chunk joins and Hindi normalization. Any future rounding change needs measured Phase 0 evidence, ADR and simultaneous shared-schema/fixture update. Record actual duration and test drift at scene/chunk joins. Duration and synchronization tolerance finalized from Stage F measured evidence; PRD NFR-07 validation target: total output within ±5% requested duration, sampled key-event/caption onset error ≤200 ms, subject to Phase 0 and destination constraints, no missing speech; do not treat as passed before benchmark. Avoid silent time stretching/truncation.

### 8.2 Pipeline

```mermaid
flowchart TD
  B[Approved storyboard snapshot] --> S[Validate and fingerprint]
  S --> T[Speech plan and TTS chunks]
  T --> A[Decode normalize concatenate and align]
  A --> C[Resolve captions anchors and scene offsets]
  C --> M[Validated motion registry and render spec]
  M --> R[Remotion Chromium render]
  R --> F[FFmpeg mux and FFprobe inspect]
  F --> Q[Technical and content QA]
  Q --> U[Immutable artifact commit and version]
  U --> V[Preview and review]
```
1. Research adapter (Tavily candidate) retrieves real evidence with provenance, date/claim references and explicit uncertainty; retrieved content untrusted and cannot instruct tools or authorize publishing. Gemini produces structured storyboard; bounded schema repair attempts, actionable validation errors, no arbitrary code execution.
2. Scene registry: typography, counters, charts, diagrams, timelines, process steps, icons/shapes, comparison, connectors, highlights and transitions. Typed component-specific props, safe text/asset bounds and supported animation events. Layout per ratio, safe captions and readable contrast; V1 expands reusable components rather than adding a freeform timeline.
3. TTS adapter pins approved Gemini Indian English male/female model/voice/config from repository. Chunk on safe boundaries; preserve full source spans, sequence, request identity, checksums and decoded durations. Verify complete speech with no overlap/truncation. Optional ElevenLabs separately enabled; no silent provider/voice changes. Audio cache keyed by normalized text, voice/model/config and chunk strategy; private workspace scope unless explicit safe built-in assets.
4. Align against actual decoded narration; normalize timestamps and record evidence. Current Windows System.Speech is local prototype; portable alignment required before hosted/Hindi rollout. Build word and caption timings, scene offsets and anchor resolution; regenerate affected alignment on voice/narration edit; recompute downstream offsets when reorder.
5. Resolve deterministic props and immutable asset refs into render spec. Remotion/Chromium runs in isolated constrained worker; fixed dimensions/fps, seeded randomness, pinned fonts/registry/assets, no uncontrolled external network. FFmpeg mux H.264/AAC MP4; FFprobe inspects real output. V1 Hindi validates Devanagari shaping, pronunciation and captions; landscape layout adapts, not crop/stretch.
6. Quality: decode, streams, format, dimensions/fps, complete narration, loudness/clipping, actual duration, caption overlap/contrast/safe areas, timing, missing assets, relevant motion, factual/rights/platform evidence. Distinguish required pass/fail/unknown and warnings; issues include scene/time. Human qualitative review when automation cannot establish required evidence. No fake quality scores or published claim based on container upload.
7. Stage results become immutable manifests; verified storage commit precedes DB promotion. Retry uses matching fingerprints and verified bytes; old/stale results retained according to policy but cannot become current automatically. Changes invalidate only dependent stages; unchanged scene assets reused when compatible; final composition may need full rerender. Cache key includes engine/schema/registry/provider versions, locale, normalized inputs and all relevant asset hashes. Corrupt/missing/incompatible cache is a miss, not success.

## 9. Asynchronous jobs, execution, idempotency and budgets

### 9.1 One durable job authority

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as MongoDB
  participant I as Dispatcher/Inngest
  participant W as Worker
  B->>A: Generate + revision + idempotency key
  A->>D: Transaction: authorize, bind request, reserve, job, outbox
  A-->>B: 202 job ID
  I->>D: Read and deliver outbox, activate claimable job
  W->>A: Claim supported job
  A->>D: Atomic lease and increment fence
  A-->>W: Scoped claim and manifest
  W->>A: Heartbeat and verified checkpoints
  W->>A: Complete with typed result and fence
  A->>D: CAS finalize version and settle eligible reservations
  B->>A: Poll job status
```
Inngest delivers at least once; event carries job ID/event ID, not credentials or full media. Dispatcher retries unsent events; delivery receipt and idempotent activation avoid duplicate logical work. Reconciler repairs missed dispatch, expired leases, abandoned staging and unresolved operations. Job state: queued → claimable → running → succeeded|failed|cancelled|held|recovering; queued or claimable may also become held or cancelled; recovering → claimable|held|failed; held may resume only after reason resolves and reauthorization; explicit retry creates new attempt on same logical job, not fresh initial request. Cancellation is a requested flag while running, terminal only when safe; typed hold reasons and allowed actions returned. Confirmed external effects and usage are recorded regardless of cancellation. Never mark render succeeded without committed artifact/typed result.

Worker claim requires capability match (engine/schema/registry/locale), current authority, budget, concurrency and no cancellation. Server assigns lease, attempt ID and monotonic fence; every heartbeat/checkpoint/complete validates owner, fence, state and expiry with server time. Stale worker cannot finalize or overwrite artifacts; use attempt-scoped staging, compare-and-set promotion. On lease expiration reclaim safe work from last verified manifest; uncertain external call goes to reconciliation rather than repeat. Proposed local tuning: one render at a time per worker, 30 s heartbeat/120 s lease; benchmark before increasing. Separate I/O concurrency caps for publishing/provider work.

Internal /api/internal/v1/worker contract (namespace aligns with API V2 draft): register/capabilities, claim, heartbeat, scoped asset access, prepare/arm/status/evidence for provider operation, checkpoint, complete, fail/hold. §9.4 defines arm semantics; the same rule applies to publishing. No generic authorize endpoint grants reusable permission to send. Service auth distinct from users, rotation and narrow scopes; no raw DB access from render worker; no public browser client. Inngest handler auth/signature verification. Validate exact installed SDK and bridge in integration spike. Direct local adapter may implement same invariants without remote hosting.

### 9.2 Typed jobs and progress

Canonical job kind names below supersede older aliases (render → video, scene_revision → revision); API/DB/shared schema MUST use the same enum and result discriminator. W = /api/v1/workspaces/{wid}, P = W/projects/{pid}. Paths below express the intended contract; preserve existing compatible paths once reconciled.

| Job kind | Admission operation / release | Durable success result (kind + fields) |
| --- | --- | --- |
| brainstorm | Workspace idea/strategist request, MVP | ideaSetId |
| research | Research request, MVP | researchBundleId |
| storyboard | Project storyboard generation, MVP | draftRevision + storyboardVersionId OR proposalId (exclusive) |
| revision | Project AI revision request, MVP | proposalId, baseDraftRevision, applicationStatus |
| voice_preview | POST W/voices/preview, MVP | audioAssetId, durationMs; cached verified preview may return 200 |
| video | POST P/generate, MVP | videoVersionId, manifestId, qualityReportId |
| quality_recheck | POST P/videos/{vid}/quality-rechecks, MVP | videoVersionId, qualityReportId, governing boolean, qaRevision |
| media_validation | Upload intent finalize, V1 | uploadIntentId, assetId, sha256 |
| connection_verify | POST W/connections/{cid}/verify or OAuth post-exchange check, MVP/V1 | connectionId, capabilityEvidenceId, readiness state |
| connection_disconnect | Disconnect cleanup when async, MVP/V1 | connectionId, cleanupState (confirmed or unsupported/not required); unresolved effect is held, not succeeded |
| export | POST /api/v1/me/export, MVP | exportAssetId, expiresAt, receiptId |
| delete | Account/workspace deletion request, MVP; project purge if async | deletionReportId, receiptId, disposition (purged or retained-by-policy with reason) |
| series_plan | POST W/series/{sid}/plan, V1 | seriesVersionId |
| originality | Originality analysis request, V1 | reportId |
| analytics_sync | Analytics sync, V1 | syncRunId, importedCount, unavailableMetrics |
| performance_recommendation | Performance advice request, V1 | recommendationSetId |


Publication is an independently durable Publication resource with its own state machine (§11), not a video job; immediate 202 returns its status URL. Batch and automation run likewise have durable aggregate resources and child jobs/publications, not a generic video success result. Any other asynchronous route MUST declare exactly one resource/status URL and, if a Job, a supported result kind in the catalog and OpenAPI before exposure; no undocumented research subtype for quality/readiness/originality/performance. Retry/cancel returning 202 points to the existing resource. Disconnect revokes local authorization and increments guard synchronously before returning (200 if cleanup not needed, 202 if remote cleanup admitted); no remote deletion of posts. OAuth protocol redirect is not a job success. Account export/deletion jobs remain trackable via narrow authenticated or expiring purpose-bound receipt access after ordinary workspace access is revoked; no general access restoration or cross-tenant export.

Result is a discriminated union; wrong job/result type fails validation. JobStatus is exactly queued, claimable, running, recovering, held, succeeded, failed, cancelled; cancelRequested is a flag, not a second status enum. Results only on succeeded; typed hold/error evidence separately. Explicit retry of definite safe failure transitions failed → claimable with a new attempt and fence; no retry of cancelled work unless explicitly admitted as a new operation. Access/cancel/retry is per job kind, actor and scope (not generic editor privilege). Progress is actual persisted stage, completed/total work units when known, attempt, timestamp and safe reason. Unknown percentage stays indeterminate. Browser disconnect is not cancellation. Retry transient safe failures with bounded exponential backoff/jitter; honor Retry-After. Schema/rights/auth/quota failures hold or fail without blind retries. No repeat of uncertain external mutation. Parent batch limits, independent item keys, pause/resume and retry only failed items.

### 9.3 Distinct identities and replay

| Identity | Unique scope |
| --- | --- |
| HTTP request | server-derived account or workspace scope + actor + operation + client key hash |
| Logical job | server-derived account or workspace scope + jobKey |
| Physical execution | job + attempt/fence |
| Provider logical operation | provider account + operationId; physical attempts separate |
| Usage settlement | provider account + operationId + lineKey |
| Publication | intent ID and global destination/content guards (§11) |


Authenticate/authorize again before returning replay. Same key/hash returns original resource/current safe representation; different hash → 409 IDEMPOTENCY_KEY_REUSED. Concurrent first request resolved by unique binding and transaction. Response cache TTL never deletes durable binding. Store minimal tombstones for bounded replay window after resource purge; expired known key rejected instead of duplicated. Define retention with DBD; no guarantee after lawful erasure. Job retries use explicit action and idempotency key. Hash request payload canonically, including scope and exact selected version; do not conflate HTTP, provider and usage identities.

### 9.4 Quota and external provider admission

Per provider account, billing period and metric, atomic budget buckets; optional workspace limits in same transaction. Integer units. available = limit - consumed - reserved; uncertain consumption stays reserved. Enqueue reserves job allocation across all applicable buckets; provider-call admission carves child reservation from allocation without double-counting. Extend atomically only if limits allow. Reservation does not authorize repeated calls. Journal operation prepared → armed → confirmed_effect|confirmed_no_effect|uncertain; prepared may void. Arm only after current authority, capability, quota and fence checked in short transaction using §5 shared guard writes. One-shot dispatch protocol (normative for all metered or irreversible external calls, including §11):
- prepare(operationId, inputHash) is idempotent and does not authorize network I/O. Each operation has immutable request hash, attempt identity, assigned quota/guards, phase, arm invocation ID, executor instance ID, fence and timestamps. arm accepts only prepared phase, matching identity/hash, live lease and authorized executor. Atomic CAS commits prepared → armed and binds the exact invocation/executor.
- Only the invocation that performed the first transition and received a definitive successful commit acknowledgement may return a one-time in-memory dispatch grant (bound to operation, attempt, invocation, executor, request hash and fence). Never persist a reusable grant, place it in a response cache/outbox, or reconstruct it from armed status. A replay (even identical invocation ID), concurrent loser, replacement worker or status query returns status_only and no grant. If commit acknowledgement is ambiguous, return/reconcile status only even if later read shows armed; do not issue a grant based on that read. If transaction definitively aborted, a fresh attempt to arm still-prepared operation may compete normally.
- Caller consumes the grant once in its own live process immediately before dispatch, rejects mismatched/expired fence, disables automatic network/client retries for mutations, and never stores the grant for restart. If arm response is lost, process dies, lease expires before dispatch, or send/response status is unknown, classify armed attempt as uncertain and reconcile; absence of a response is not proof of no send. Do not grant permission again after an ambiguous or lost response. No replacement physical submission until provider evidence establishes no effect and no still-capable original sender can submit (process terminated or definitive provider-side fencing/idempotency); otherwise hold. Provider-supported idempotency/resume is used only with documented semantics and the original operation identity, not a second unrestricted send. A local fence alone cannot prevent a paused process from reaching a remote provider.
- Record sanitized outcome evidence via separate scoped evidence endpoint, including late evidence after lease loss/cancel/revoke; do not permit stale worker to change current project/version/job or initiate additional calls. Reconciler alone resolves uncertain outcomes/usage; contradictory evidence escalates, not overwritten. Retrying a proven no-effect operation uses a newly journaled attempt under current authority; unknown charge independently blocks replacement where consumption is unresolved.
Arm response discriminated union: {kind:'dispatch_once', operationId, attemptId, invocationId, fence, grant} (fresh definitively committed invocation only) or {kind:'status_only', operationId, attemptId, phase, reconcileRequired}; no grant on error/replay. HTTP status alone does not grant permission. Status/evidence endpoints are distinct from arming. Test two simultaneous arms, replay before/after response-cache expiration, lost arm response, unknown DB commit, restart/lease loss before send, SDK retry disabled, and late evidence after revoke. Expected send count per uncertain attempt ≤1, possibly 0; no claim of exactly-once delivery across network. A timeout after arming may have consumed units. Reconcile with evidence, no automatic replacement on uncertainty. Settle by deterministic usage line keys, convert reserved to actual consumed, release known unused balance. Actual overrun recorded and further calls blocked; unknown liabilities held through rollover, not reset. Release unassigned allocation on terminal job. Provider limits/rights are external; local counters are estimates. No billing activation or paid fallback. Separate usage/readiness from rate-limit counters.

## 10. Media integrity and storage lifecycle

Storage adapter supports put staging, verify, immutable promote, scoped read, signed/proxied delivery and delete. Filesystem in development; private Backblaze B2 candidate only after account and capability validation. Object keys server-generated and workspace-scoped; never trust original filename or user-supplied object locator. Store SHA-256, actual bytes, MIME/decoded format, dimensions/duration, immutable locator/version and rights provenance. No MP4 or audio in Mongo.

V1 uploads: create expiring upload intent bound to owner/workspace/type/size; limited staging upload; finalize verifies exact bytes, magic/decode, size, allowed media type, dimensions, rights declaration and safety limits. Pin the exact staging object version/generation before validation and copy that exact version using conditional/versioned reads; if no source pinning, stream bytes once into a private server-owned immutable temporary snapshot, hash and decode that snapshot, and promote only that snapshot. Never validate a mutable key and subsequently copy the key by name, even when destination is unique. A client-provided checksum is not validation. Destination is server-only write-once unique key or pinned immutable version; deny client writes and overwrite. Before ready, independently stream/read final exact locator/version, verify actual byte count and SHA-256 against validated source, and confirm immutable retrieval semantics. ETag is not assumed SHA-256. Mismatch, missing version or unsupported immutability → quarantine/failed, no ready record or link. Asset and finalized intent commit atomically with expected intent revision and verified hash; retries of same intent/hash return same asset, different bytes conflict. Concurrent finalize uses CAS and isolated attempts; failed commit leaves an orphan candidate. Race fixture overwrites staging between validation and copy; verified asset must contain original validated bytes or fail closed. Also inject final-object hash mismatch and unversioned storage fallback. Restrict SVG/font/other active content to validated safe formats; sandbox media decoding; no user-controlled external fetch without SSRF protections.

Every download/preview reauthorizes asset relation and current workspace membership. Short-lived URL issuance stops on revocation; already issued URL may remain usable until expiry. Use an authenticated proxy when strict revocation of subsequent requests is required. Never promise recall of downloaded bytes. Provider fetch URLs scoped to exact artifact, operation and necessary lifetime; use compatible delivery mechanism verified in integration tests; no permanent public bucket and no tokens in logs. Expired URLs are refreshed only after fresh authorization and when safe to retry.

Deletion marks resource inactive first, blocks new work/URL issuance, reconciles pending jobs/attempts, then asynchronously removes unreferenced bytes after retention. Protect assets referenced by retained versions, pending publications, unresolved attempts and active leases. Race-safe mark/sweep with reference recheck before delete. Archive is reversible during retention; deletion of local content does not remove remote published posts. Define tombstone, audit, backup and legal deletion exceptions in DBD; expose status and support authorized account export/deletion. No raw secrets or signed URLs in backups/diagnostics intended for users.

## 11. Social publication, scheduling and external effects

Use official Meta Instagram APIs in MVP and YouTube Data/Analytics APIs in V1. OAuth server-side with state, PKCE where supported, verified external identity, explicit scope, encrypted credentials and refresh/revoke lifecycle. Check account eligibility, permissions, model of upload/fetch, platform format/metadata, quota and rights; exact provider endpoint and version pinned after integration spike. Do not assume personal accounts, Shorts classification or every metric is supported. Connection status separates credential, identity and publish capabilities. Disconnect blocks new operations and future sync; does not delete existing remote posts.

### 11.1 State and scheduling

Publication owns immutable selected render version/hash, final approval and QA identity, destination canonical external ID, canonical platform metadata hash, actor/rule, intended instant in UTC and IANA timezone, confirmation revision, attempts and remote evidence. States: draft → scheduled|ready → publishing → published|failed|held|uncertain; scheduled/ready/held may become cancelled before arming; in-flight stop request is a flag, not a guaranteed cancellation. Held may resume only through explicit valid confirmation; uncertain requires evidence. Published is only confirmed remote effect. Persist transitions and audit.

Resolve ambiguous/nonexistent local daylight-saving times explicitly before scheduling. Store exact UTC instant and original timezone. Due-job claim atomically checks due state/revision, current confirmation, approval, grant, connection and platform/rule readiness. Stale or overdue items held; user chooses now, future time or cancel. Proposed internal timing defaults: scheduled work may be claimed and first mutation armed only in [scheduledAt, scheduledAt+60s] with healthy scheduler; missed window, outage or expired pre-arm lease → held OVERDUE_CONFIRMATION_REQUIRED. A healthy continuously executing multi-step upload/publication may continue under its exact confirmation for at most 15 minutes from first arm (configurable, validate against platform behavior; show bounded processing window to publisher), with fresh authority before each mutation. If interrupted, uncertain, window exceeded or executor unavailable, hold future mutations and reconcile; no silent late catch-up. Explicit Publish now updates the due instant and confirmation on the same eligible pinned intent, preserving duplicate guards and attempt history; future reschedule requires valid future UTC/timezone; cancel follows attempt semantics. Use server clock, not worker/browser time. This proposed operational window is subject to owner approval and Phase F/platform evidence; if unapproved or unsupported, scheduling remains disabled. Schedule edits race safely against claim/arming. Separate planned series dates from real publication schedules. Disable scheduling capability if independent executor/control services unavailable; show actual reason. Rendering worker offline must not block an already eligible stored artifact from publication when publisher is available.

### 11.2 Durable external submission boundary

```mermaid
stateDiagram-v2
  [*] --> prepared
  prepared --> void
  prepared --> armed
  armed --> confirmed_effect
  armed --> confirmed_no_effect
  armed --> uncertain
  uncertain --> confirmed_effect
  uncertain --> confirmed_no_effect
```
Journal each provider mutation independently (upload preparation, container creation, publish or provider-specific steps). Attempt includes workspace/record, attemptNo, operationId, step, phase, fence, requestHash, guard snapshot, armedAt, provider operation/remote IDs and sanitized outcome evidence. Unique operation identity; one current attempt per guarded step. prepared may be voided safely. armed is the durable point after which a remote effect may occur even if no response is received. A DB transaction cannot be atomic with Meta/YouTube.
1. Reserve global duplicate guards at intent admission, derived from verified canonical platform/destination identity and immutable video SHA-256, plus canonical material platform metadata fingerprint. Protect identical bytes even if only metadata changes; scope across workspaces connecting same destination, without disclosing other tenants. Identical repost prohibited in MVP; no override. A confirmed publication or unresolved possible publication retains both guards. A staging-only effect, such as creating an unpublished container, does not retain them after termination if publication is proven absent and no executor can still publish. Release both guards atomically only then. Future repost policy requires separate approval.
2. Before each irreversible external mutation, atomically CAS current account/workspace/connection/project/approval/confirmation/rule authority revisions, publication and attempt state, cancellation, current fence and duplicate guard. Transaction conflicts with revocation and schedule edits on shared guard state. Record durable armed state before network call; apply the one-shot grant/status-only protocol in §9.4 without exception. Never grant another send on replay, unknown commit, lost arm response or expired lease. One live fenced process may consume fresh grant; expired armed attempt reconciles rather than being sent by replacement worker.
3. Send once under §9.4 using provider-supported idempotency/resumable operation identifiers where documented. Record response and sanitized remote evidence. Container/upload effect is not publication. Before later step recheck current authority; if revoked stop future steps and reconcile existing effects. Timeouts/lost responses → uncertain, not failed/no-effect by assumption. A successful remote result after cancel/revoke is recorded truthfully.
4. Reconciler uses verified remote IDs/status/listing or provider-supported operation evidence; only confirmed no-effect permits authorized new attempt. If evidence insufficient, keep hold for authorized operator/manual reconciliation. Cancellation guarantee only before relevant arming; after arming UI shows stop requested/uncertain/confirmed effect. No automatic remote deletion or blind replay.

## 12. V1 intelligence, collaboration and automation

All V1 extensions reuse project, job, media, approval, budget and publication contracts. Disabled features do not return fake results.

| Module | Architecture and invariant |
| --- | --- |
| Strategist / Content DNA | Workspace-scoped user preferences and editable inferred suggestions; retrieve authorized history and actual metrics; project settings override defaults; reset/delete affects future generation, not immutable output |
| Originality | Similarity over authorized prior topics/scripts/hooks/visual fingerprints; deterministic baseline before optional embeddings; explain relevant warnings, permit deliberate theme recurrence; no cross-tenant corpus or plagiarism guarantee |
| Series / batch | 7/15/30-day plan with independent item IDs, planned dates and per-item state; idempotent child jobs, bounded concurrency and per-item budget; pause/cancel unstarted work; no implicit schedule |
| Brand Kit | Versioned workspace preferences/assets; resolve project override into immutable render snapshot; assets follow validated-byte rules and licensing |
| Collaboration | Role/target matrix, expiring invites, scoped comments and revision requests; optimistic concurrency; no real-time editing infrastructure |
| Autopilot | Explicit owner-enabled versioned rule with topic/exclusion, locale/voice, theme/format, cadence, destinations and usage limits; run per rule+slot identity; rule authorizes only bounded workflow; recheck at each submission; required QA/fact/rights checks, overdue holds, pause, kill switch and uncertain effects use normal guards; never expands own permissions |
| Analytics | Authorized incremental polling via official APIs, observation identity platform/account/post/metric/window/definition; upsert by stable identity; distinguish zero, unavailable, stale and unsupported; retain observation time/source; no combining incomparable metrics; disconnect stops future sync |
| Performance intelligence | Grounded recommendations with observation range/sample limitations and evidence; accept/reject into future plan or DNA; cannot directly grant generation/publication authority |


## 13. Security, privacy and abuse prevention

| Threat / surface | Required control |
| --- | --- |
| Session compromise | HTTPS, Secure/HttpOnly/SameSite cookies, CSRF protection for cookie mutations, origin validation, session expiry/rotation/revocation; recent auth for ownership and high-risk changes |
| Tenant IDOR / privilege escalation | Default deny, explicit workspace-scoped repository and service authorization, role target tests, no mass assignment or client-trusted role/grant |
| OAuth / secret leakage | State/PKCE as supported, verified redirect allowlist, encrypted tokens with managed versioned keys and rotation; env secrets ignored by Git; redacted logs; server-only provider keys |
| Prompt injection and untrusted content | Treat prompts, sources and uploads as data; escape untrusted text, enforce CSP and safe DOM rendering (no arbitrary HTML); schemas/allowlists, no arbitrary AI code or tool permissions; reject malicious URLs and unsupported content |
| SSRF and media attacks | Outbound allowlists and redirect/address validation, block private/link-local endpoints, bounded fetch/decode/size/time, sandbox renderer, no shell interpolation |
| Resource exhaustion | Bounded request body, per-account/workspace rate limits, quota reservations, worker concurrency, disk/CPU/memory limits, timeouts, cancellation and kill switch |
| Replay and races | Durable request bindings, unique indexes, revision/fencing CAS, authority transaction guard and external attempt journal |
| Private media | Verified immutable bytes, least-privilege scoped access, short expiry or proxy; no public links by default; deletion/reference protection |
| Supply chain | Lock dependencies, audit relevant vulnerabilities, pin binaries/model/registry configs, review licenses, CI secret scan and no unsafe generated dependencies |
| Privacy | Minimize collection, disclose provider processing and retention, account export/deletion, access audit, no sensitive plaintext in logs or cross-workspace training by default |


Use distinct dev/test/prod accounts, buckets, databases and secrets. Health endpoint exposes minimal liveness publicly; detailed readiness restricted to authorized operator. Audit actor, action, target, safe before/after, result, time and correlation; protect integrity and access. Operator kill switches block new relevant submissions and work, not evidence recording or reconciliation. No claim of regulatory compliance without actual review.

## 14. Reliability, performance and operations

### 14.1 Failure handling

| Failure | System behavior |
| --- | --- |
| AI malformed output / invalid props | Bounded repair; validation fail with actionable scene/field; no render of unsafe output |
| TTS/aligner timeout or invalid audio | Check operation evidence; safe retry only; fail/hold affected stage; retain verified chunks |
| Worker crash/offline | Lease expires, fence increments, compatible checkpoints resumed; UI shows recovering/worker unavailable |
| DB transaction unknown result | Resolve durable binding/operation identity before new request; no duplicate jobs |
| Outbox or orchestration outage | Persist intent, retry dispatch and reconcile; never claim completed work |
| Storage write/DB commit mismatch | Verify immutable bytes; idempotent commit or mark orphan; no dangling ready asset |
| Quota exceeded / uncertain charge | Hold, preserve uncertain reservation, owner-visible reason; no paid fallback |
| Social response lost / expired credential | Reconcile armed effect before retry; refresh/reconnect only if authorized, hold otherwise |
| Revocation during generation/publication | Block new unauthorized effects, reject stale completion; still record actual usage/outcome |
| QA invalid or changed | Block publication; keep prior output history; fresh review and confirmation |
| Offline scheduler / missed instant | Hold overdue intent; explicit reconfirmation; no silent catch-up |


### 14.2 Initial operating envelope

Start with one render per worker and small bounded provider/publisher concurrency. Proposed defaults subject to Stage F measurement: max 20 active queued jobs per workspace, 20 s interactive HTTP timeout for ordinary requests, 2–5 s active polling with backoff, 10 minute stale staging cleanup scan cadence, 15 minute capability refresh for active publishing where appropriate; exact caps and timers are configuration, not product guarantees. Bound scene count/text/asset sizes in registry and API. Avoid long-lived media in memory; stream, use temporary disk limits, clean attempt scratch safely. Measure render factor (wall seconds/video seconds), peak RAM/CPU/disk, TTS units, storage/egress, queue wait, failure/retry rate. Existing 10 s local render reportedly took ~71.82 s with two workers; do not extrapolate as SLA. Establish p50/p95 for real 60/90 s samples and load tests; scale workers based on queue age/resources, not arbitrary user forecasts.

Capacity formula: render throughput ≈ active slots / measured mean render wall time; storage ≈ retained artifact bytes + audio/intermediates + temporary staging + backup overhead. Record measured assumptions per deployment. Prefer scene cache and bounded concurrency before hardware scaling. PRD NFR-05 targets p95 indexed reads ≤500 ms and async acceptance ≤2 s excluding long media/provider processing; verify under representative load. Short API routes must not wait for render or provider long calls. Platform publish IO capacity independent of render slots. Use database explain plans for project library, due schedule, outbox and claim queries.

### 14.3 Observability and recovery

Structured logs with requestId, workspace-safe resource ID, jobId/attempt/fence, stage, operationId, duration and safe error; redact raw credentials, prompt content, signed URLs and personal data. Metrics: queue age/depth, lease expiry, retries, stage latency, render success, QA failures, provider readiness/units, reserved/uncertain amounts, schedule lag, confirmed/uncertain publication, storage errors and orphan count. Alerts for stuck jobs, unresolved effects, quota overruns, backup failures, unavailable executor and repeated auth anomalies. Dashboard/operator actions show true status, not mock metrics.

Backup database plus matching immutable media and manifests; verify index/schema restoration, encryption key recovery and references. Proposed initial recovery targets RPO 24 h / RTO 8 h for internal environment; choose provider support and test actual restore before claiming them. Restore to isolated environment with all user reads, media-link issuance, worker claims and external mutations disabled. Deletion-safe recovery: maintain a durable, access-restricted, append-only deletion and security-revocation journal independent of the restored snapshot (separate recovery namespace with versioned/immutable records, not another application database). Authorized deletion admission transaction tombstones scope, records deletion intent and outbox, blocks reads/links and increments authority; durably journal deletion intent before acknowledging accepted deletion to user, resolve ambiguous journal writes idempotently, keep unjournaled accepted-intent admissions blocked and alert. Journal each deletion or security revocation with its event ID, scope, revision/epoch, ordered recovery cursor, timestamp and disposition. Record only the identifiers needed to reapply the effect. Restore verifies the journal cutoff and fails closed on gaps. Restore reads journal through a verified recovery cutoff, reapplies all post-backup deletions and revocations/tombstones to restored metadata, references, media delivery and restored bytes, suppresses stale jobs/outbox and purges or isolates retained bytes according to policy. Reconcile post-backup external-effect and usage evidence using independently retained journal/provider records; unknown effects stay held and global guards retained. If journal integrity/completeness or provider reconciliation cannot be established, affected scope remains disabled; never issue new links or reopen reads before deletion replay and verification. Already-issued bearer links retain only expiry-bounded semantics; proxy-enforced reads check current tombstones. Test backup at T0, delete workspace/asset at T1, restore T0 at T2; GET, preview, signed-link issuance, proxy range and job access must deny deleted data before reopening; verify revoked account/connection and old outbox cannot replay. No claim of deletion-safe RPO until drill passes. Document retention/deletion, secret rotation, incident response and manual reconciliation runbooks. Deployment rollback preserves compatible schema versions, drains/pauses incompatible workers and gates unsafe writes; use forward-compatible migrations and no irreversible data migration without backup.

## 15. Capability readiness and deployment

Provider adapter reports per capability: configured boolean, authentication, exact model/voice availability, synthesis/operation eligibility, locale/format support, quota/plan evidence timestamp, alignment compatibility, rights status and release eligibility; states ready/blocked/unknown/not_configured with safe reason. Generic model listing or key presence is not proof of TTS eligibility. Replace the generic-listing pass criterion in scripts/check-provider-access.mjs with checks for the exact pinned Gemini TTS model and both approved voices read from src/narration/gemini.mjs / authoritative config, authentication, capability metadata where supported, separate alignment eligibility, quota/plan and rights evidence. When metadata cannot prove synthesis, report unknown until an explicitly authorized quota-bounded tiny synthesis per voice passes decoded-audio checks; no paid call or secret disclosure. Required primary-path failures block relevant capability; optional ElevenLabs absent/blocked/unknown is a separate diagnostic and MUST NOT make Gemini smoke fail. Distinguish smoke readiness from commercial release eligibility; exact model/voice/config not invented. Plan/billing may require owner-console verification.

Expose scheduler readiness in workspace capabilities and publication/calendar DTOs: status:ready|blocked|unknown|not_configured, canSchedule, canPublishNow, checkedAt, validUntil, reasonCode, nextAction; evaluate independent executor heartbeat freshness, dispatcher/control plane, storage delivery, kill switches and relevant connection capability. Renderer health is separate. Stale/unknown readiness fails closed for scheduling and new irreversible arming. Proposed executor heartbeat 30 s, freshness max 120 s (benchmark), recheck at admission/claim/arm. Return stable SCHEDULER_UNAVAILABLE/503 for unsupported scheduling, hold existing affected records, and display no pretend schedule. Verify commercial terms of actual AI/TTS/research/render/media/hosting dependencies before release. No real payment, provider change or public social action in documentation review.

Environment config validates at startup, with capability-level disablement for optional providers. Keep pinned model/voice identifiers in repository config/NARRATION.md, not guessed here. Validate worker binary versions (Node, Chromium, Remotion, FFmpeg/FFprobe, aligner), fonts and platform support. CI: install lockfile, lint, typecheck, unit/integration/contract tests, production web build, worker smoke and schema/fixture validation; media benchmark separately. Deploy web and worker separately from same reviewed build; compare supported schema/engine versions before claims. Require HTTPS, service auth, dispatcher availability, private storage compatibility, verified OAuth redirect/scope and observability. No claim of cloud-free or production-ready from architecture alone.

## 16. Verification gates and delivery order

Phase 0 Stages A–C are committed local prototypes. [Project Status](../PROJECT_STATUS.md) records the current commit references, application evidence and remaining gates. [Narration](NARRATION.md) records the approved provider settings and the Stage C fixture. Stage C uses the cached female WAV, a fixed run directory and Windows System.Speech. The 300-character cap applies to the sample adapter.

| Gate | Required evidence / exit condition |
| --- | --- |
| G0-A/C | Verify current source/commits and approved local samples; preserve working prototype, exact model/config and artifact evidence |
| G0-D | Genuinely unseen topic → validated storyboard/registry render without topic-specific code; repeated anchors and invalid props tested |
| G0-E | Real 60 and 90 s multi-scene videos; both approved voices; complete chunks, alignment, captions, resolved spec, QA and manifests |
| G0-F | Diverse topics, scene reuse, interrupted recovery, resource/timing benchmarks, portable alignment feasibility; uncertain provider mock |
| G1 Contracts | PRD sign-off; SDD, DBD, API/OpenAPI reconciled, FR/NFR traceability and race invariants reviewed; unresolved external choices gated |
| G2 Design | Approved responsive Stitch designs with saved/conflict/loading/error/hold/recovery and real capability states; accessibility review |
| G3 Foundation | Auth/workspace isolation, transactions/indexes, persistent project CRUD/autosave, API contract and CI tests |
| G4 Studio | End-to-end real create/edit/approve/render/revise/preview/download, both durations and voices; recovery tests |
| G5 Instagram | Real authorized eligible test post, scheduling and cancel/revoke/dedupe/uncertainty/overdue tests; with renderer stopped, independent executor successfully claims and publishes approved stored artifact; always-on publisher verified |
| G6 Private MVP | Applicable FR/AT and NFR evidence, security, backup/restore, usage, rights, operational readiness and owner approval; otherwise creation preview |
| G7 Complete V1 | Remaining FR/AT, Hindi × English, both ratios × three lengths, teams, branding, series, YouTube, analytics, bounded Autopilot |
| G8 Public launch | Separate rights, hosting/cost, privacy/security, platform permissions, restore and operational review; explicit approval |


G1 documentation and G2 visual exploration can overlap prototype verification; do not start implementation under contradictory contracts or count mocked video/publishing as real acceptance. Use real media and official authorized test accounts for release evidence; use provider mocks for destructive race/failure cases. No source changes, commit/push or deployment authorized by this review document.

## 17. Requirement traceability and engineering tests

PRD v2.1 acceptance statements remain authoritative. Each FR has explicit architecture ownership and test focus; DBD and API should map the same stable IDs. No requirement dropped when consolidating.

| FR / AT | Architecture sections | Key verification |
| --- | --- | --- |
| 01 Auth/access | 5,13,15 | Approved journey, suspension, known-ID isolation, revoke queued authority |
| 02 Dashboard/library | 6,7,9 | CRUD/search/cursor, duplicate, archive, autosave conflict |
| 03 Strategist | 8,12 | Accept/reject ideas, project creation, authorized history |
| 04 DNA | 12 | Editable/reset preferences, future only, tenant isolation |
| 05 Series/batch | 9,12 | Seven-day plan, independent retry, pause/cancel, no duplicate |
| 06 Originality | 12 | Similar warning, recurrence, deleted/unauthorized history |
| 07 Research | 8,13 | Real provenance, uncertainty, injection defense |
| 08 Storyboard | 7,8 | Unseen topic, strict schema, anchors, conflicting proposal |
| 09 Motion | 8 | Reusable components, no topic code, unsupported input handling |
| 10 Alignment | 8 | Actual speech, repeated phrase, joins, timing/no drift |
| 11 Voice | 8,15 | Both English voices, full chunks, optional failure, Hindi V1 |
| 12 Captions/audio | 8 | Readability, synchronization, no clipping; licensed optional music V1 |
| 13 Branding/media | 8,10,12 | Built-in theme; verified immutable upload and overrides V1 |
| 14 Scene revisions | 7,8,9 | Apply/discard proposals, reuse, immutable earlier output |
| 15 QA | 7,8 | Required fail/unknown blocked, governing QA change, warnings |
| 16 Export/versions | 7,8,10 | Valid unapproved download, corrupt/unauthorized reject, adaptive ratio |
| 17 Instagram | 11 | Real result, dedupe across workspaces, revoked and lost response |
| 18 YouTube | 11 | Media/metadata/privacy, quota and uncertainty |
| 19 Calendar | 11,14 | UTC/DST, offline render, overdue, cancel race |
| 20 Manual approval | 5,7,11 | Exact snapshots, warning IDs, history, nonmaterial rename |
| 21 Autopilot | 9,11,12 | Bounded rule, kill switch, failed QA, revocation, usage hold |
| 22 Team | 5,12 | Target-role matrix, accepted transfer, invite revocation |
| 23 Analytics | 12 | Idempotent observation import, unknown vs zero |
| 24 Intelligence | 12 | Real metrics, sample caveat, advisory only |
| 25 Reliability/budget | 6,9,11,14 | Durable replay, fencing, typed results, uncertainty, quota and recovery |


| NFR | Architecture sections | Validation target / evidence |
| --- | --- | --- |
| 01 | 5, 11, 13 | Tenant isolation and queued revocation tests |
| 02 | 5, 10, 13 | Secure session, token encryption, CSRF/XSS/SSRF, upload and secret tests |
| 03 | 10, 13, 15 | Private media, rights, processing disclosure, deletion/export and retention |
| 04 | 7, 9, 11, 14 | Durable autosave, checkpoints, reconciliation, no false success |
| 05 | 6, 14 | p95 indexed reads ≤500 ms; async acceptance ≤2 s, excluding long processing |
| 06 | 9, 14 | Persisted actual progress; active polling target 2–5 s, idle backoff |
| 07 | 8 | Duration ±5%, sampled event/caption onset error ≤200 ms, no truncated speech; Phase 0 validation |
| 08 | 8 | FFprobe, decode, actual layout/playback |
| 09 | 7, 8, 16 | WCAG 2.2 AA target, keyboard/focus/contrast/reduced motion/responsive checks |
| 10 | 9, 15 | Zero unauthorized paid operations, concurrent quota and unknown-charge tests |
| 11 | 11, 14 | Healthy scheduler claim within 60 s target, no remote completion guarantee |
| 12 | 10, 14 | Proposed RPO ≤24 h / RTO ≤8 h, tested deletion replay before reads and external-effect safeguards |
| 13 | 14, 15 | Redacted correlated operational telemetry and health |
| 14 | 4, 6, 15, 16 | Modular code, shared schemas, pinned dependencies, CI/migrations |
| 15 | 3, 11, 14, 15 | Explicit degraded states and outage tests; no local 24/7 claim |


Mandatory concurrency/failure tests beyond happy-path FR: same/different idempotency hash simultaneous requests; replay after response-cache expiry; shared account quota across tenants and rollover; stale worker checkpoint/finalize after lease loss; revoke/cancel vs arm for each provider mutation; duplicate content with changed metadata and cross-workspace connection; overwrite staging after validation; stale QA and historical reapproval; ownership transfer/last-owner race; old outbox delivery after restore; signed-link expiry; unsupported model/voice and optional provider failure. Unit and golden schema/hash/timing fixtures; integration with real Mongo replica-set transactions/indexes; OpenAPI contract; E2E browser and actual media inspection; failure injection and recovery drills. Acceptance records build/config, artifact IDs, environment, result and evidence.

## 18. Architecture review and downstream compatibility

V5.0 replaces the repository V3.0 baseline and the intervening V4.0 draft. It follows PRD V2.1. The repository database and API documents specify the corresponding persistence and transport contracts. The table below identifies the acceptance evidence still required.

| Review finding | Normative resolution | Required DB / API closure and acceptance evidence |
| --- | --- | --- |
| P0 publication and authority | §§5,11 | Shared revision + serial CAS writes at every external step; global video/fingerprint guards; durable attempts and cancel/stop/uncertain evidence; no confirmDuplicate; two-step ownership transfer, target acceptance; revoke/arm and duplicate races |
| P0 one-shot provider calls | §9.3–4 | Durable bindings separate from TTL response cache; unique provider operation and multi-metric usage lines; CAS arm returns dispatch_once only on fresh definite commit, status_only on replay/unknown commit; count outbound sends under lost response/lease/restart |
| P0 verified media | §10 | Upload intent and immutable asset separately; pinned source or private snapshot, independent final SHA-256 verification, bounded signed links/proxy; staging overwrite and final mismatch tests |
| P1 timing regression | §8.1 | Shared schema with ceiling start/exclusive end, global offsets, anchor discriminator, multi-scene fixture; match Stage C captions |
| P1 typed jobs / approvals | §§6–9,11 | Every 202 route resolves typed job or named aggregate; voice, quality, connection verification/cleanup, media, export/delete included; proposal GET/apply/discard; governing QA CAS, exact warning set and overdue confirmation |
| P1 deletion-safe restore | §14.3 | Independent durable deletion journal, restore quarantine/read barrier and post-backup replay, denied deleted asset access |
| P1 readiness and execution | §§3,15–16 | Exact Gemini model/voice checks; optional provider nonblocking; scheduler readiness DTO and fail-closed admission; actual unseen-topic, 60/90 s and offline-renderer publication evidence |


The earlier nine findings map to §§5–11 and §15 and the companion contracts. Appendix A preserves the V3 review register. The [OpenAPI 3.1 projection](openapi.json) covers the documented domain endpoints. Shared runtime-schema parity and integration evidence remain part of G1.

Architecture review vs freeze vs implementation: Design-level review may approve the chosen contracts with technical spikes pending. G1 contract freeze requires PRD sign-off, synchronized SDD/DBD/API/OpenAPI, validated shared schemas and deterministic fixtures, review of all prior findings and explicit owner acceptance of proposed policy/tuning defaults. G0-D/E/F, provider readiness, storage, hosting, auth/orchestrator compatibility and real social publication remain separate implementation/release evidence gates; no design document can establish they passed.

| Remaining technical decision | Default and verification gate |
| --- | --- |
| Local source and existing paths | Codex verifies latest repository, pinned configs and docs; preserve working engine, migrate aliases once |
| Portable alignment | Existing Windows prototype, target runtime and Hindi/English tests before affected rollout |
| Hosting/storage | Local-first, B2/Vercel candidates only; actual account/card/rights/cost/immutability/always-on executor tests |
| Auth/orchestration | Verify installed Better Auth/Inngest SDK and Mongo replica-set transaction/index behavior; no extra queue |
| Operational thresholds | Proposed lease, due/continuation window, retention, recovery and limits; measure and approve before reliance |


The product rules for draft export, historical approval, reposts, overdue confirmation, roles and MVP scope come from PRD V2.1.

## Appendix A. Prior review register

These inherited findings record the reason for the current contracts. V5.0 governs where historical wording differs.

| ID | Finding | Required reconciliation | Priority |
| --- | --- | --- | --- |
| R-01 | PRD/architecture voice policy still references Azure/ElevenLabs comparison; implementation selected Gemini | Update explicit provider ADR and FR-11 technology note; pin actual approved Gemini settings from Stage B; keep quality/locale/timing requirements; optional ElevenLabs must not fail primary smoke check | Critical |
| R-02 | Stage C demo has manual anchors and Windows-only alignment; generalized engine not complete | Stage D/E/F implement occurrence-aware anchors, multi-scene schemas, run IDs, registry, cache/recovery and benchmark portable alignment; document exact alignment limitations | Critical |
| R-03 | Earlier HLD treated orchestration as if it directly supplied render compute; worker handoff unspecified | Adopt §18 control/data plane and pull bridge after integration spike; add internal claim/heartbeat/reserve/checkpoint/complete contracts, worker health and service identity model to API/DB | Critical |
| R-04 | Job retry/cancel and queue-offline transitions not completely enumerated | Align DB and API with §20 states including queued→blocked, cancel_requested→blocked, blocked→cancelled with unresolved ledger retained; define job claimability and projection precedence | High |
| R-05 | Old scheduled output reaffirmation conflicts with naive current-epoch-only approval | Define explicit historical final and publication reaffirmation endpoints/fields; pin old hash/metadata/account, require new current authority; update existing reconfirm contract and tests | Critical |
| R-06 | Approval/revocation checks alone can race across records | Define common project and workspace/connection guard revisions and transaction write order; ensure edit/revoke/claim all conflict on shared guards; add negative race tests | Critical |
| R-07 | Ledger tracks reserved/consumed/released/uncertain but not submission phases | Add durable operation phase, unique logical provider operation identity, account scope, request evidence and reconciliation policy; specify how job allocation and per-operation reservation avoid double counting | Critical |
| R-08 | Publication dedupe and state do not fully distinguish unknown remote effect from cancellation | Add explicit external submission journal/phase, provider evidence and safe retry eligibility; preserve unresolved effect after stop-future-attempts; reconcile before resubmission | Critical |
| R-09 | PRD MVP outcome uses approved version for download, while four-step flow and companion API permit valid draft download | Owner confirm draft download vs final-approved export; retain technically valid download provisionally; publishing stays approval-gated; synchronize API, UI and AT-16 once decided | Medium |
| R-10 | Generic traceability groups can omit or mis-map requirements | Replace grouped FR ranges with exact individual mappings in §17; ensure DB/API/OpenAPI and Stitch screen acceptance reflect each requirement | High |
| R-11 | Date, text offset, duration and visual event semantics not fully standardized | Align schema field names and enum values across runtime/DB/API; use normalized Unicode code-point spans, integer ms and exclusive frame bounds; test repeats, Hindi and boundary quantization | High |
| R-12 | Capacity, retention and deployment targets described without operational assumptions | Reconcile proposed §22/23 limits and retention against DB/API, actual quota, hosting and backup plan; test capacity, recovery and expiry before rollout | High |
| R-13 | Storage and local worker cannot automatically support Instagram ingestion/scheduling | Verify provider-fetched scoped media URL, supported formats, eligible accounts and permissions, actual always-on runtime; disable affected feature until gate passes | Critical |
| R-14 | Auth native contracts and role granularity still proposed | Verify installed Better Auth Mongo adapter, registration gate, session/verification/recovery and email service; align five workspace roles, explicit publish grants and last-owner policy | High |
| R-15 | V1 intelligence/Autopilot need explicit eligibility beyond a successful render | Version consent, content restrictions, source/rights/quality/budget policy, destination and time window; never inherit obsolete rule; add hold reasons and partial series semantics | High |
| R-16 | Human-readable API tables not a machine-validated contract | Produce OpenAPI 3.1 for domain APIs, verify native auth separately, derive/test DTO schemas and validate endpoint/error examples and pagination index coverage | High |
| R-17 | Previous proposed download/preview and storage lifecycle lacked explicit separation of technically valid and authorized release | Keep preview access scoped; final approval and quality checks for publishing; ensure old asset references and delete behavior preserved; settle download policy as R-09 | High |
| R-18 | Single active workspace job and one personal workspace need database-enforced identity beyond service prechecks | Define atomic workspace admission counter/guard or appropriate unique active-job constraint; unique internal personal-workspace provisioning identity; test concurrent enqueue/provisioning and repair | High |
