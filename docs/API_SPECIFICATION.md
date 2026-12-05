# OpenFlow — API Specification

**Version:** 2.0 (aligned with SDD V5.0 and PRD V2.1) | **Base:** `/api/v1` | **Companions:** [System Design](SYSTEM_DESIGN.md), [Database Design](DATABASE_DESIGN.md), [OpenAPI 3.1](openapi.json)

## 1. Scope and conventions

These routes specify future behavior for PRD V2.1 and SDD V5.0. Better Auth owns native `/api/auth/*` contracts. JSON is UTF-8 over HTTPS. Encode timestamps as UTC ISO 8601, requested media lengths in seconds, measured durations in milliseconds, and resolved frame ranges with exclusive ends. Reject unknown fields, unsafe content, raw paths and client-authored state. IDs and examples are illustrative. No claim of deployed endpoints.

### 1.1 Authentication and authorization

Secure HttpOnly session cookie (Secure in HTTPS, SameSite=Lax unless justified); browser sends same-origin requests. No API keys in client, no token in URL. Mutating requests require trusted Origin and CSRF protection per framework. CORS deny by default, allow explicit trusted origins only. All `/workspaces/{wid}` routes check active account, active membership and scoped resource ownership server-side. 404 for missing/foreign resources, 403 for known in-workspace denied action. All workspace roles in SYSTEM_DESIGN apply: owner/admin/editor create; owner/admin/reviewer approve; owner or explicit publish grant (not viewer) publish; only the workspace owner may authorize expenses or transfer or delete the workspace. Project deletion requires the owner or an admin and remains gated until M04’s recovery safeguards are verified. Operator routes require separate platform role. Worker endpoints/internal queue events use scoped service identity, replay protection, no user impersonation. Session expiry yields 401; disabled/unapproved access yields 403. Recheck at queued execution.

### 1.2 Response format

Success `200/201/202`: `{ "success": true, "data": ... }`. 201 includes `Location` when resource created. 202 means durable acceptance only, returns jobId and status, never claims completion. 204 has no body. Binary transfer via authorized signed URL or local development stream, not JSON-encoded base64. OAuth redirect uses 302/303 and sanitized result code; auth library native responses exempt from domain envelope. `X-Request-Id` on all responses, generated/validated server-side. Use `Cache-Control: private, no-store` on auth, media URLs and sensitive JSON.

```json
{"success":true,"data":{"id":"<project-id>","title":"Compound interest","status":"draft","revision":1,"contentEpoch":1,"createdAt":"2026-11-30T10:00:00Z","updatedAt":"2026-11-30T10:00:00Z"}}
```

```json
{"success":false,"error":{"code":"REVISION_CONFLICT","message":"The draft changed. Reload or merge your edits.","requestId":"<request-id>","details":{"currentRevision":7},"retryable":false}}
```

Validation error details: `{ "fields": [{ "path": "settings.durationSec", "code": "INVALID_ENUM", "message": "Choose 60 or 90 seconds." }] }`; no raw stack, token, provider response, cross-tenant IDs. `retryable` means safe retry after condition resolves, not permission to blindly retry uncertain external effects. Clients handle by code, not message text.

### 1.3 Pagination, filtering and sorting

All list endpoints use `limit` default 20, range 1–100, optional opaque `cursor`. Default descending `createdAt,id` unless specified. Projects default `updatedAt desc,id desc`, calendar `scheduledAt asc,id asc`, conversation messages `seq asc`. Cursor signed or integrity-protected, contains version, scope, filter/sort hash and last tuple; reject tampering/mismatch `400 INVALID_CURSOR`. Query by indexed keyset + tie breaker, fetch limit+1. No arbitrary offset or field sort. Changes during browsing may move items; client deduplicates IDs; not snapshot consistency. Filtering enum allowlist; query `q` literal trimmed max 100, prefix/indexed search depending DB; no user regex. Date filters `from` inclusive, `to` exclusive; calendar/analytics max 93-day interval proposed. No total count by default; summary endpoints compute bounded aggregates. Return list envelope:

```json
{"success":true,"data":[{"id":"<project-id>","title":"Compound interest","status":"draft","revision":1}],"pagination":{"limit":20,"nextCursor":"<opaque-cursor>","hasMore":true}}
```

### 1.4 Concurrency and idempotency

Mutable resources expose a revision and may return its ETag. Actions marked R require If-Match or the explicitly documented expected revision; missing is 428, stale is 409 REVISION_CONFLICT. I requires Idempotency-Key. Reauthorize every replay. Bind server-derived scope, actor, operation and key hash to the canonical request hash and durable resource. Same hash returns the same resource identity and current safe status with replay indication; different hash yields 409 IDEMPOTENCY_KEY_REUSED. A pending async replay returns the existing 202 status URL; a pending synchronous replay may return REQUEST_IN_PROGRESS. Response expiry does not erase the durable binding. After purge, a retained binding yields IDEMPOTENCY_KEY_EXPIRED through the dedupe window. Revalidate authorization on reads; do not replay signed URLs, verification tokens or dispatch grants from cached responses.

### 1.5 Status and error registry

| HTTP | Code | Client behavior |
|---|---|---|
| 400 | INVALID_REQUEST, INVALID_CURSOR, INVALID_TIMEZONE, AMBIGUOUS_LOCAL_TIME | Fix request; no retry unchanged |
| 401 | UNAUTHENTICATED | Sign in again |
| 403 | ACCESS_PENDING, ACCESS_DISABLED, FORBIDDEN, FEATURE_NOT_AVAILABLE | Explain access/phase restriction |
| 404 | NOT_FOUND | Resource missing or not visible; no tenant leak |
| 409 | REVISION_CONFLICT, INVALID_STATE, IDEMPOTENCY_KEY_REUSED, IDEMPOTENCY_KEY_EXPIRED, REQUEST_IN_PROGRESS, ACTIVE_JOB_EXISTS, DUPLICATE_PUBLICATION, QA_ACK_REQUIRED, QA_REPORT_STALE, OVERDUE_CONFIRMATION_REQUIRED | Reload current state or use existing job |
| 409 | APPROVAL_REQUIRED, APPROVAL_STALE, QUALITY_HOLD, CONNECTION_REQUIRED, OUTCOME_UNCERTAIN, ASSET_IN_USE | Resolve specific hold; no blind retry |
| 413 | PAYLOAD_TOO_LARGE | Reduce upload/body |
| 415 | UNSUPPORTED_MEDIA_TYPE | Choose supported file |
| 422 | VALIDATION_FAILED, UNSUPPORTED_COMPONENT, UNRESOLVED_ANCHOR, UNSUPPORTED_FORMAT, SOURCE_UNVERIFIED | Edit input/scene; show issues |
| 428 | PRECONDITION_REQUIRED | Fetch current revision |
| 429 | RATE_LIMITED, QUOTA_EXCEEDED, CONCURRENCY_LIMIT | Back off; honor Retry-After if known |
| 503 | PROVIDER_UNAVAILABLE, WORKER_UNAVAILABLE, SCHEDULER_UNAVAILABLE, BILLING_UNVERIFIED, BUDGET_HOLD, STORAGE_UNAVAILABLE, SYSTEM_PAUSED | Report hold, retry only after resolution |
| 500 | INTERNAL_ERROR | Show request ID; do not expose internals |

Domain job reason codes additionally ALIGNMENT_FAILED, RENDER_FAILED, MEDIA_VALIDATION_FAILED, PROVIDER_CHARGE_UNCERTAIN, RIGHTS_UNVERIFIED, PUBLISH_OUTCOME_UNCERTAIN, CONNECTION_EXPIRED, POLICY_HOLD. Async accepted jobs expose these through GET status, not retroactive HTTP error. Rate limit by IP/account for auth, user/workspace and global provider for generation; initial limits configured and measured, no fabricated quotas. Return `Retry-After` seconds or HTTP date when known. Feature gated endpoints return 403 FEATURE_NOT_AVAILABLE, not fake success.

## 2. Shared DTO contracts

| DTO | Required fields (optional marked ?) |
|---|---|
| ProjectSummary | id,title,status,revision,contentEpoch,updatedAt,createdAt,thumbnailAssetId?,activeGenerationJobId?,latestVideoVersionId? |
| ProjectDetail | ProjectSummary + brief,settings,currentStoryboardVersionId?,draftRevision,archivedAt? |
| Settings | locale(en-IN MVP, hi-IN V1),voiceKey(server allowlist),durationSec(60/90 MVP;30 V1),aspectRatio(9:16 MVP;16:9 V1),themeKey,audience?,tone?,brandKitId? |
| StoryboardDraft | projectId,revision,baseVersionId?,content,validationState,issues[] |
| StoryboardVersion | id,projectId,versionNo,parentVersionId?,contentEpoch,contentHash,content,createdAt |
| StoryboardContent | schemaVersion,title,locale,durationSec,aspectRatio,themeKey,voice snapshot,scenes[] as DB §5 |
| Scene | sceneId,narration,estimatedDurationMs,component,componentVersion,props,elements[],events[],assetIds[],claims[]; component-specific schemas |
| Job | id, kind, projectId?, status (queued/claimable/running/recovering/held/succeeded/failed/cancelled), cancelRequested, stage?, progressPct:number/null, completedScenes?, totalScenes?, attempt, result? (SDD §9.2 discriminated union; succeeded only), reasonCode?, safeMessage?, statusUrl, timestamps, revision, allowedActions |
| VideoVersion | id,projectId,versionNo,storyboardVersionId,renderSpecId,videoAssetId,thumbnailAssetId?,captionAssetId?,durationMs,width,height,fps,videoCodec,audioCodec,outputHash,governingQualityReportId,governingQualityHash,qaRevision,status,createdAt |
| Approval | id,targetType,targetId,targetHash,contentEpoch,decision,actorId,createdAt, governingQualityReportId/hash and qaRevision for final approval, acknowledgedWarningIds, publication fingerprint and final approval ref for publication confirmation |
| Asset | id,kind,mimeType,byteSize,status,width?,height?,durationMs?,license rights summary,createdAt; never storageKey |
| Connection | id,platform,displayName,accountType?,status,scopes,expiresAt?,lastVerifiedAt?; never tokens |
| PublishRecord | id, projectId, videoVersionId, connectionId, platform, metadata, scheduledAt, timezone, status (draft/scheduled/ready/publishing/published/failed/held/uncertain/cancelled), submissionPhase?, stopRequested, canCancelGuaranteed, remoteOutcome, reasonCode?, remoteUrl?, publishedAt?, revision, schedulerReadiness |
| QualityReport | id,hash,policyVersion,status,checks[{findingId,code,severity,result,required,message,sceneId?}],metrics,createdAt |
| Page<T> | success,data:T[],pagination:{limit,nextCursor:string\|null,hasMore:boolean} |

Public DTOs omit internal lease/fence, raw provider IDs when unnecessary, token ciphertext, secret config, internal object keys and debug traces. All responses return `data` as specified below; list rows use Page<T>. Server generates IDs, timestamps, state and hashes. Body schemas list allowed keys; lengths constrained by DB design. No arbitrary filter/sort. For each endpoint common 400/401/403/404/429/500 apply as appropriate; tables enumerate extra important behavior and status. `I`/`R` refer to §1.4. All paths below prefixed `/api/v1` except Better Auth native. `W` = `/workspaces/{wid}`, `P` = `/workspaces/{wid}/projects/{pid}`; expand literally in implementation.

## 3. Identity and workspace APIs

Better Auth native routes (verify exact installed library schema; illustrative standard route names only, not a replacement contract):

| Method/path | Request | Response / rule |
|---|---|---|
| POST `/api/auth/sign-in/email` | email,password,rememberMe? | Native auth response + session cookie; rate limit; domain access gate separately checks approved status |
| POST `/api/auth/sign-up/email` | name,email,password | Native auth response; internal allowlist/invite only MVP; public registration disabled |
| POST `/api/auth/sign-in/social` | provider=google,callbackURL allowlisted | Native OAuth flow; validate state and redirect |
| GET `/api/auth/get-session` | cookie | Native session or null; not sufficient for domain access |
| POST `/api/auth/sign-out` | cookie | Native success; revoke session |
| Password reset/email verification | framework-defined token and email requests | One-time expiry, generic response to prevent account enumeration; email delivery must be verified |

Domain routes:

| Method/path | Request | Success data / extra rules |
|---|---|---|
| GET `/me` | none | 200 {id,name,email,accessStatus,platformRole,preferences,workspaces:[summary]} ; pending accounts receive only own access status |
| PATCH `/me/preferences` R | timezone,notificationFlags?,uiPreferences? | 200 preferences + revision |
| POST `/me/export` I | confirmation | 202 export Job and status URL; verified current account, own data only. |
| POST `/me/delete` I | confirmation, reauth proof | 202 delete Job after durable deletion journal; may include one-time purpose-bound status receipt for use after revocation; 409 owner transfer required where applicable. |
| GET `/me/operation-receipts/{id}` | purpose-bound bearer proof in Authorization header | 200 minimal export/deletion status; enforce expiry and scope; no project/workspace access. |
| GET `/workspaces` | cursor,limit | 200 Page<WorkspaceSummary> active memberships only |
| POST `/workspaces` I | name,timezone | 201 WorkspaceSummary; V1 multiple workspaces gated; MVP provision personal workspace on approval |
| GET `W` | none | 200 {id,name,timezone,defaults,limits,role,canPublish,revision} |
| PATCH `W` R | name?,timezone?,defaults? | 200 workspace; owner/admin; no role/budget fields |
| POST `W/ownership-transfers` I,R | targetUserId | 201 transfer request and expiry; owner, recent auth, active target. Notify target through a protected acceptance flow. |
| POST `W/ownership-transfers/{id}/accept` I,R | oneTimeToken | 200 workspace; active intended target, recent auth and pending unexpired unchanged authority-bound request; consume atomically. |
| POST `W/ownership-transfers/{id}/cancel` I,R | {} | 200 transfer status; owner may cancel pending transfer. |
| DELETE `W` I,R | confirmation | 202 delete Job and purpose-bound status receipt after durable journal; owner only, recent auth; stop pending publication |
| GET `W/members` | cursor,limit,role? | 200 Page<Member>; V1 |
| POST `W/invitations` I | email,role,canPublish? | 201 invitation summary; owner assigns admin/grants, admin invites lower roles without grant; recheck inviter and verified recipient on acceptance; V1. |
| POST `/invitations/accept` I | token | 200 membership; token digest, expiry, email match and active account; V1 |
| DELETE `W/invitations/{id}` R | none | 204 revoke; V1 |
| PATCH `W/members/{uid}` R | role?,canPublish? | 200 membership; owner alone grants publish/assigns admin, admin edits only lower roles, no self-role/grant or owner edits. Viewer downgrade clears grant. |
| DELETE `W/members/{uid}` R | none | 204 revoke; owner can revoke non-owners, admin only lower roles. Role changes and revocations update shared arming authority guards. |

Account approval is platform operation, not self-assigned. Use generic login/reset error to reduce enumeration. `POST /me/delete` may require current password or fresh OAuth authentication; do not send password in domain payload.

## 4. Dashboard and projects (MVP)

| Method/path | Request | Success data / rules |
|---|---|---|
| GET `W/dashboard` | none | 200 {counts:{draft,processing,ready,scheduled,published},recentProjects:ProjectSummary[],activeJobs:Job[],upcomingPosts:PublishRecord[],connections:Connection[],usage:summary}; bounded lists (max 10 each) |
| GET `W/projects` | cursor,limit,status?,q?,sort=updatedAt_desc/createdAt_desc/title_asc | 200 Page<ProjectSummary>; exclude deleted; archived only explicit filter |
| POST `W/projects` I | title,brief,settings? | 201 ProjectDetail; merge validated workspace defaults; editor+ |
| GET `P` | none | 200 ProjectDetail |
| PATCH `P` R | title?,brief?,settings? | 200 ProjectDetail; material edit bumps epoch, stale approvals/holds posts; no arbitrary status |
| POST `P/duplicate` I | title? | 201 new ProjectDetail; copy editable content/preferences; no approvals, posts or remote IDs; reuse permitted assets via scoped refs |
| POST `P/archive` R | {} | 200 ProjectDetail; block pending jobs/posts or request cancel; 409 active external submission |
| POST `P/restore` R | {} | 200 ProjectDetail; archived only; no implicit publication |
| DELETE `P` I,R | confirmation | 202 delete Job for the workspace owner or an admin after independent journal durability. Revoke access immediately and purge after reconciliation. Until M04 verifies the journal, restore replay and purge path, return 403 FEATURE_NOT_AVAILABLE without mutation. |

Example create:

```http
POST /api/v1/workspaces/<wid>/projects
Idempotency-Key: <uuid>
Content-Type: application/json
```
```json
{"title":"How compound interest works","brief":"Explain to beginners with a simple savings example.","settings":{"locale":"en-IN","voiceKey":"gemini_indian_english_female","durationSec":60,"aspectRatio":"9:16","themeKey":"editorial"}}
```
```json
{"success":true,"data":{"id":"<pid>","title":"How compound interest works","brief":"Explain to beginners with a simple savings example.","status":"draft","revision":1,"draftRevision":1,"contentEpoch":1,"settings":{"locale":"en-IN","voiceKey":"gemini_indian_english_female","durationSec":60,"aspectRatio":"9:16","themeKey":"editorial"},"createdAt":"2026-11-30T10:00:00Z","updatedAt":"2026-11-30T10:00:00Z"}}
```

## 5. Idea, research and storyboard APIs (MVP core)

| Method/path | Request | Success data / rules |
|---|---|---|
| POST `W/conversations` I | kind=brainstorm/revision/strategy,projectId?,title? | 201 {id,kind,title,status,lastMessageAt}; strategy full V1 |
| GET `W/conversations` | cursor,limit,kind?,projectId? | 200 Page<ConversationSummary> |
| GET `W/conversations/{id}/messages` | cursor,limit | 200 Page<{id,seq,role,content,sourceIds,createdAt}> |
| POST `W/conversations/{id}/messages` I | content,expectedProjectRevision? | 202 Job of brainstorm/revision; store user message once; assistant appended on success; no arbitrary instruction execution |
| GET `W/ideas` | cursor,limit,status?,seriesId? | 200 Page<ContentIdea> |
| POST `W/ideas` I | title,brief,hook?,audience? | 201 ContentIdea |
| PATCH `W/ideas/{id}` R | title?,brief?,hook?,decision?=accept/reject | 200 ContentIdea; no arbitrary production status |
| POST `W/ideas/{id}/create-project` I | settings? | 201 ProjectDetail; unique linked project; accepted idea only |
| GET `P/sources` | cursor,limit | 200 Page<{id,url,title,publisher?,retrievedAt,retrievalStatus}> |
| POST `P/storyboard/generate` I,R | researchEnabled=true,briefOverride? | 202 storyboard Job; validated project settings, quota and provider eligibility; no generation of video yet |
| GET `P/storyboard/draft` | none | 200 StoryboardDraft; 404 before initial draft unless empty draft provisioned |
| PATCH `P/storyboard/draft` R | content:StoryboardContent (full bounded draft replacement) | 200 StoryboardDraft; validate shape; incomplete creative fields may yield issues; reject executable/unsafe input; revision/epoch CAS |
| POST `P/storyboard/validate` | draftRevision | 200 {valid,issues:[{code,path,sceneId?,severity,message}]}; 409 stale; deterministic, no paid calls |
| POST `P/storyboard/versions` I | draftRevision | 201 StoryboardVersion; valid draft only; creates immutable snapshot; no approval implied |
| GET `P/storyboard/versions` | cursor,limit | 200 Page<StoryboardVersion summary> |
| GET `P/storyboard/versions/{id}` | none | 200 StoryboardVersion |
| POST `P/storyboard/versions/{id}/restore` I,R | {} | 200 StoryboardDraft; copy into new editable draft, increment epoch, no inherited approval |
| POST `P/storyboard/revise` I | draftRevision,instruction,sceneIds? | 202 revision Job. Persist proposal on stale draft; never overwrite newer edits. |
| GET `P/revision-proposals` | cursor,limit | 200 Page<RevisionProposalSummary>. |
| GET `P/revision-proposals/{rid}` | none | 200 RevisionProposal including immutable base revision/hash, validated patch, affected scenes, expiry and state. |
| POST `P/revision-proposals/{rid}/apply` I,R | expectedDraftRevision | 200 proposal and updated draft; CAS both records; stale bases require reviewed rebase; 409 returns current revision and retained proposal ID. |
| POST `P/revision-proposals/{rid}/discard` I,R | {} | 200 discarded proposal; draft stays intact. |
| POST `P/storyboard/scenes/{sid}/regenerate` I | draftRevision,instruction?,fields:[narration,visual,events] subset | 202 revision Job; preserve stable IDs and unaffected scenes; validate result |
| POST `P/storyboard/versions/{id}/approve` I | expectedContentEpoch,decision=approved/rejected,reason? | 201 Approval; reviewer+; exact hash and epoch, valid snapshot; no critical issues |
| POST `P/storyboard/versions/{id}/revoke-approval` I | expectedContentEpoch,reason? | 201 revoked Approval; prevents new generation; running job may finish historical result only |

Example validation result:

```json
{"success":true,"data":{"valid":false,"issues":[{"code":"UNRESOLVED_ANCHOR","path":"scenes.0.events.0.anchor","sceneId":"s1","severity":"error","message":"Specify which occurrence of the repeated phrase to reveal."}]}}
```

Example approval:
```json
{"expectedContentEpoch":4,"decision":"approved"}
```
```json
{"success":true,"data":{"id":"<approval-id>","targetType":"storyboard","targetId":"<storyboard-version-id>","targetHash":"<sha256>","contentEpoch":4,"decision":"approved","actorId":"<user-id>","createdAt":"2026-11-30T10:15:00Z"}}
```

Storyboard succeeded results contain storyboardVersionId and draftRevision when applied, or proposalId when a newer draft prevents application. Research sources are retrieved evidence or explicitly unverified user sources. Validation issues distinguish blocking from advisory; repeat generation requires fresh explicit intent.

## 6. Voice, generation and job APIs (MVP)

| Method/path | Request | Success data / rules |
|---|---|---|
| GET `W/voices` | locale? | 200 [{key,label,locale,gender,provider,available,previewAssetId?,unavailableReason?}]; exact approved server config, no guessed IDs; optional ElevenLabs not mandatory |
| POST `W/voices/preview` I | voiceKey,locale,sampleText? | 200 verified cached audio reference or 202 voice_preview Job; verify readiness and budget on cache miss. |
| POST `P/generate` I | storyboardVersionId,expectedContentEpoch | 202 video Job; exact approval, valid registry and quota; config from snapshot, no client override; 409 active job |
| GET `W/jobs` | cursor,limit,status?,type?,projectId? | 200 Page<Job> |
| GET `W/jobs/{jid}` | none | 200 Job; poll with backoff, optional `Retry-After` |
| GET `W/jobs/{jid}/attempts` | cursor,limit | 200 Page<{attemptNo,status,stageStates,startedAt,endedAt?,safe error summary}> |
| POST `W/jobs/{jid}/cancel` I,R | {} | 202 same status URL when cancellation is requested; 200 terminal state when safe. Track uncertain external effects independently. |
| POST `W/jobs/{jid}/retry` I,R | {} | 202 Job; allowed on a definite safe failure or held job after resolution and reauthorization; reuse valid artifacts; uncertain charges/publish require reconciliation first |
| GET `P/videos` | cursor,limit | 200 Page<VideoVersion> |
| GET `P/videos/{vid}` | none | 200 VideoVersion |
| GET `P/videos/{vid}/quality` | none | 200 QualityReport |
| POST `P/videos/{vid}/revise` I | expectedContentEpoch,instruction,sceneIds? | 202 revision Job; new draft/version; must reapprove storyboard before generate; preserve old output |
| POST `P/videos/{vid}/approve` I | expectedContentEpoch,expectedVideoHash,expectedQaRevision,qualityReportId,qualityReportHash,acknowledgedWarningIds[],decision,reason?,reaffirmHistoricalVersion? | 201 immutable Approval. Match governing report and exact noncritical warning set for approval; reject required failure/unknown or stale evidence. |
| POST `P/videos/{vid}/quality-rechecks` I,R | expectedQaRevision,expectedVideoHash | 202 quality_recheck Job; only current revision may replace governing report and hold affected publication; report on stale completion remains historical evidence. |
| POST `P/videos/{vid}/revoke-approval` I | expectedContentEpoch,reason? | 201 Approval; hold pending posts |
| GET `P/videos/{vid}/download` | none | 200 {url,expiresAt,filename,mimeType}; technically valid output, workspace access; no final publication approval needed |

Generation request and response:
```json
{"storyboardVersionId":"<sb-id>","expectedContentEpoch":4}
```
```json
{"success":true,"data":{"id":"<job-id>","kind":"video","projectId":"<pid>","status":"queued","cancelRequested":false,"progressPct":0,"attempt":0,"statusUrl":"/api/v1/workspaces/<wid>/jobs/<job-id>","revision":1,"allowedActions":["cancel"],"queuedAt":"2026-11-30T10:20:00Z","updatedAt":"2026-11-30T10:20:00Z"}}
```

Polling held example:
```json
{"success":true,"data":{"id":"<job-id>","kind":"video","projectId":"<pid>","status":"held","cancelRequested":false,"stage":"narration","progressPct":20,"attempt":1,"statusUrl":"/api/v1/workspaces/<wid>/jobs/<job-id>","reasonCode":"PROVIDER_CHARGE_UNCERTAIN","safeMessage":"The provider outcome is uncertain. Reconciliation is required before retry.","revision":5,"allowedActions":["cancel"],"queuedAt":"2026-11-30T10:20:00Z","updatedAt":"2026-11-30T10:21:00Z"}}
```

A succeeded Job returns the result for its kind in SDD §9.2. Every 202 identifies exactly one durable resource with statusUrl. This includes voice previews, QA rechecks, connection verify/disconnect, media validation and export/deletion. Publication and batch use their own status resources. Poll with backoff and stop on terminal state. Retry retains the logical ID; uncertain external effects must reconcile first.

The local render adapter reports prepared scenes after narration and alignment complete. `progressPct` remains null while overall progress is indeterminate and is 100 after a validated render commits. `WORKER_INTERRUPTED` identifies expired-lease recovery or its exhausted retry limit. Studio generation uses approved cached narration. New synthesis remains gated pending one-shot provider dispatch and reconciliation verification. Existing project-deletion intents block render admission and retry. Project-deletion admission remains gated.

## 7. Media and branding APIs

| Method/path | Request | Success data / rules |
|---|---|---|
| GET `W/assets` | cursor,limit,kind?,projectId? | 200 Page<Asset>; generated and uploaded visible by permission |
| POST `W/assets/uploads` I | filename,mimeType,byteSize,sha256?,kind,projectId?,license declaration | 201 {uploadIntentId,uploadUrl,method,requiredHeaders,expiresAt}; V1 only; unique quarantined key. |
| POST `W/upload-intents/{id}/finalize` I | sha256? | 202 media_validation Job; pin source version or validate a trusted snapshot, then hash final stored bytes before publishing a ready asset. |
| GET `W/upload-intents/{id}` | none | 200 {id,state,expiresAt,assetId?,verifiedSha256?,reasonCode?}. |
| GET `W/assets/{id}` | none | 200 Asset metadata |
| GET `W/assets/{id}/access` | purpose=preview/download | 200 {mode:signed/proxy,url,expiresAt?,mimeType}; validate ready state and scope, no raw storage key. |
| DELETE `W/assets/{id}` I,R | none | 202 delete Job after durable journal; 409 ASSET_IN_USE protects referenced saved versions |
| GET `W/brand-kits` | cursor,limit | 200 Page<BrandKit> |
| POST `W/brand-kits` I | name,colors,fontKeys,captionStyle?,logoAssetId?,musicAssetId?,isDefault? | 201 BrandKit; advanced kit V1, basic accent/font MVP |
| PATCH `W/brand-kits/{id}` R | allowlisted fields above | 200 BrandKit; old versions retain snapshot; no implicit rerender |
| DELETE `W/brand-kits/{id}` R | none | 204 if no active reference or archive policy; 409 otherwise |

Allow only configured upload limits and types. Validate the actual bytes in quarantine, promote a pinned version or trusted snapshot, and verify final-object SHA-256 and byte length. Signed direct reads have bounded expiry and no shared caching; revocation stops new issuance, while issued bearer links expire naturally. Proxy access reauthorizes each request, including ranges. Provider ingestion receives scoped access solely to the verified artifact. Errors include MEDIA_NOT_READY, UPLOAD_EXPIRED, MEDIA_VALIDATION_FAILED and MEDIA_HASH_MISMATCH.

## 8. Social connections, approvals, publishing and calendar

| Method/path | Request | Success data / rules |
|---|---|---|
| GET `W/connections` | platform? | 200 Connection[] |
| POST `W/connections/oauth/start` I | platform,redirectKey | 200 {authorizationUrl,expiresAt}; owner/admin; server state + PKCE where supported; Instagram MVP, YouTube V1 |
| GET `/integrations/{platform}/callback` | code,state or error | 303 allowlisted dashboard route with safe result code; one-use state tied to user/workspace; verify account eligibility; never expose tokens |
| POST `W/connections/{id}/verify` I | {} | 200 current verified evidence or 202 connection_verify Job with status URL. |
| DELETE `W/connections/{id}` I,R | none | Revoke locally and bump authority guard before returning. 200 revoked Connection when no remote cleanup; 202 connection_disconnect Job when cleanup is admitted. Preserve published history and unresolved external evidence. |
| POST `P/videos/{vid}/publication-confirmations` I | expectedContentEpoch,finalApprovalId,connectionId,metadata,reaffirmHistoricalVersion? | 201 exact publication confirmation; publishing authority, active eligible connection and governing final approval required. |
| POST `P/posts` I | videoVersionId,connectionId,publicationConfirmationId,expectedContentEpoch,metadata,mode=now/schedule,scheduledAt?,timezone | 202 PublishRecord and its status URL. Validate exact confirmation, readiness and immutable bytes. Reserve global dedupe guards; 409 DUPLICATE_PUBLICATION without exposing another tenant. |
| GET `W/posts` | cursor,limit,status?,platform?,projectId?,from?,to? | 200 Page<PublishRecord> |
| GET `W/posts/{id}` | none | 200 PublishRecord |
| PATCH `W/posts/{id}/schedule` R | scheduledAt,timezone | 200 PublishRecord; pending only, new time valid; approval fingerprint includes content/destination/metadata, not scheduled time unless automation policy requires |
| POST `W/posts/{id}/cancel` I,R | {} | 200/202 {record,cancelOutcome:guaranteed/stop_requested/already_published}; armed or uncertain retains evidence and guards. |
| POST `W/posts/{id}/reconfirm` I,R | publicationConfirmationId,expectedContentEpoch,action:confirm_future/reschedule/publish_now,scheduledAt?,timezone? | 200/202 same pinned intent and status URL. Overdue requires publish_now or a new future time; retain dedupe and attempt history. Uncertain effects block re-arming. |
| POST `W/posts/{id}/retry` I,R | {} | 202 PublishRecord; only definite failure or resolved hold; unknown remote outcome reconciliation required |
| GET `W/calendar` | from,to,timezone,limit,cursor,status?,platform? | 200 Page<CalendarItem {id,kind,projectId,title,status,scheduledAt?,plannedDate?,platform?,postId?}>; independent production/publish states |

Instagram metadata `{caption:string,hashtags?:string[]}`; validate provider-specific max lengths and eligibility against actual API before submission. YouTube metadata V1 `{title,description?,privacy:public/unlisted/private,tags?}`. Strict discriminated schema by platform; not arbitrary external params. `scheduledAt` UTC ISO with explicit offset accepted and normalized; timezone IANA for UI; reject ambiguous/nonexistent local inputs when resolving local time. Mode now sets server time; schedule requires future time within configured policy. API does not promise platform native scheduling; orchestration schedules actual call. Always-on runtime gate. Calendar includes planned series dates (V1) and relevant production dates; unscheduled items shown separately in UI rather than fabricated calendar dates.

Example publish request:
```json
{"videoVersionId":"<vid>","connectionId":"<connection-id>","publicationConfirmationId":"<approval-id>","expectedContentEpoch":4,"metadata":{"caption":"How compound interest works","hashtags":["finance","education"]},"mode":"schedule","scheduledAt":"2026-12-01T13:30:00Z","timezone":"Asia/Kolkata"}
```
```json
{"success":true,"data":{"id":"<post-id>","projectId":"<pid>","videoVersionId":"<vid>","connectionId":"<connection-id>","platform":"instagram","metadata":{"caption":"How compound interest works","hashtags":["finance","education"]},"scheduledAt":"2026-12-01T13:30:00Z","timezone":"Asia/Kolkata","status":"scheduled","revision":1}}
```

Creative material edits and governing QA changes hold only affected pending posts. Historical approval requires exact old version, fresh governing QA review and separately authorized publisher confirmation. Changing material metadata or destination requires a fresh confirmation and intent after safe termination of the prior one. Non-rendered renames do not hold publication. Claim does not authorize send: each mutation follows SDD §9.4 and §11. Stale scheduler evidence fails closed with 503 SCHEDULER_UNAVAILABLE; overdue uses OVERDUE_CONFIRMATION_REQUIRED. Verify webhook raw-body signatures and replay keys if enabled; keep provider credentials and response bodies out of client responses.

## 9. V1 intelligence, collaboration and automation contracts

All require feature gate and same auth, validation, pagination, I/R semantics. Implement only after MVP accepted.

| Method/path | Request | Success data / rules |
|---|---|---|
| GET `W/content-dna` | none | 200 CreatorProfile {niche,audience,goals,locales,voiceKey,tone,themeKey,frequency,excludedTopics,revision} |
| PATCH `W/content-dna` R | subset editable fields | 200 CreatorProfile; affects future defaults only |
| POST `W/content-dna/reset` I,R | confirmation | 200 reset profile; atomically revoke use of old scoped data; any physical cleanup runs internally |
| POST `W/originality/check` I | topic,script?,excludeProjectId? | 202 originality Job; result links reportId with scoped matches, alternatives and limitations |
| POST `P/originality/override` I | warningId,reason | 200 {accepted:true}; audit intentional recurrence; no bypass critical rights/policy hold |
| GET `W/series` | cursor,limit,status? | 200 Page<Series> |
| POST `W/series` I | name,objective,niche,audience,periodDays=7/15/30,startDate,timezone,frequency,settings,destinationConnectionIds? | 201 Series draft; planning not synthesis consent |
| GET `W/series/{sid}` | none | 200 Series {id,name,status,periodDays,startDate,timezone,settings,revision,summaryCounts} |
| PATCH `W/series/{sid}` R | allowed metadata/settings | 200 Series; existing projects/posts not silently changed |
| POST `W/series/{sid}/plan` I,R | instruction? | 202 series_plan Job; result links seriesVersionId and planned items |
| GET `W/series/{sid}/items` | cursor,limit,status? | 200 Page<ContentIdea> |
| PATCH `W/series/{sid}/items/{iid}` R | title?,brief?,hook?,plannedDate?,settings? | 200 ContentIdea; preserve linked history; material changes hold corresponding approvals |
| POST `W/series/{sid}/batch-generate` I | itemIds[],expectedSeriesRevision | 202 batch aggregate and status URL; explicit selection, child jobs independently tracked, partial results, no implicit publishing. |
| GET `W/series/{sid}/batches/{bid}` | none | 200 batch and child outcomes. |
| POST `W/series/{sid}/pause` R | {} | 200 Series; stop future dispatch |
| POST `W/series/{sid}/resume` R | {} | 200 Series; recheck budget and approvals |
| POST `W/series/{sid}/cancel` I,R | {} | 200 Series with cancellation requested; stop new dispatch and report batch/child outcomes through their existing status URLs |
| GET `P/comments` | cursor,limit,targetId?,status? | 200 Page<Comment> |
| POST `P/comments` I | targetType,targetId,sceneId?,body | 201 Comment; editor/reviewer/owner/admin |
| PATCH `P/comments/{cid}` R | body? or resolve:boolean | 200 Comment; author edit; authorized reviewer resolve |
| DELETE `P/comments/{cid}` R | none | 204 soft delete; authorized |
| GET `W/automation-rules` | cursor,limit | 200 Page<RuleSummary> |
| POST `W/automation-rules` I | name,policy | 201 disabled rule; policy includes topics, exclusions, locale, voice, format, duration, frequency, timeWindow, timezone, destinations, maxJobs/maxPosts, budgetPolicyId |
| PATCH `W/automation-rules/{id}` R | name?,policy? | 200 rule with new immutable policy version; disable prior authority until consent |
| POST `W/automation-rules/{id}/enable` I,R | policyVersionId,explicitConsent:true | 200 rule; owner authorization, provider/quality gates and budget; no paid fallback |
| POST `W/automation-rules/{id}/disable` R | {} | 200 disabled rule; block future work; reconcile in-flight |
| GET `W/automation-rules/{id}/runs` | cursor,limit | 200 Page<AutomationRun>; distinct durable aggregate with child job/publication references and holds. |
| GET `W/analytics` | from,to,platform?,projectId?,seriesId?,groupBy=post/day/platform | 200 {metrics,series,source,lastSyncedAt,unavailableReasons,sampleSize}; null unsupported |
| POST `W/analytics/sync` I | connectionId,from?,to? | 202 analytics_sync Job; result contains syncRunId, importedCount and unavailableMetrics |
| GET `W/analytics/insights` | cursor,limit | 200 Page<Insight {summary,recommendations,sampleSize,limitations,createdAt}> |
| POST `W/analytics/insights` I | from,to,platform? | 202 performance_recommendation Job; result links recommendationSetId based on real snapshot IDs |

V1 series child jobs expose progress and per-item reason; retry selected failed items only. Policy versions immutable; automation permission distinct from manual approvals, system generated approval record references active consent. Rule disabled/changed, critical factual/technical/rights/policy issues, permission or quota hold route to manual review. No silent topic substitution or fabricated analytics.

## 10. Notifications, usage and administration

| Method/path | Request | Success data / rules |
|---|---|---|
| GET `W/notifications` | cursor,limit,unread? | 200 Page<Notification {id,type,title,body,resourceId?,readAt?,createdAt}> |
| POST `W/notifications/{id}/read` | {} | 200 Notification; own recipient only, idempotent |
| POST `W/notifications/read-all` | before? | 200 {updatedCount}; scoped user and cutoff |
| GET `W/usage` | from?,to?,provider? | 200 {counters:[{provider,unitType,reserved,actual,limit,periodKey}],holds,paidAllowed:false}; no raw secrets/global tenant data |
| GET `W/activity` | cursor,limit,action?,targetId? | 200 Page<redacted Activity>; owner/admin, V1 team history |
| GET `/admin/access-requests` | cursor,limit,status? | 200 Page<AccessSummary>; operator only |
| POST `/admin/access-requests/{uid}/decision` I,R | decision=approved/denied/disabled,reason? | 200 UserAccess; revoke sessions on disabled; audit |
| GET `/admin/jobs` | cursor,limit,status?,type? | 200 Page<redacted Job>; no private content by default |
| GET `/admin/usage` | from?,to?,provider? | 200 aggregate provider usage and holds, no secrets |
| PATCH `/admin/workspaces/{wid}/limits` R | maxActiveJobs?,dailyCaps? | 200 limit summary; may only lower/allocate within owner/global budget; never enable paid usage |
| POST `/admin/usage/{ledgerId}/reconcile` I,R | evidenceRef,confirmedOutcome,actualUnits? | 200 redacted ledger; verified evidence and audit; not arbitrary credit reset |
| PATCH `/admin/system-controls` R | generationPaused?,publishingPaused?,reason | 200 controls; operator audit; recheck before dispatch |
| GET `/health` | none | 200 {status:"ok"} in the success envelope, or 503 with the minimal public liveness body {status:"unavailable"} |
| GET `/admin/readiness` | none | 200 redacted DB, worker, storage, exact primary model/voice evidence, optional provider diagnostics and scheduler readiness. Optional provider absence does not fail primary readiness. |
| GET `W/capabilities` | connectionId? | 200 {scheduler:{status,canSchedule,canPublishNow,checkedAt,validUntil,reasonCode?,nextAction?},rendering,voiceAvailability}. |

Owner expense approval policy is out of ordinary API in MVP: no paid enablement route. Any future explicit cost authorization requires approved design, reauthentication, audit and hard cap. Notifications email only after provider verified; in-app source of truth. Public user registration only after launch gate.

## 11. Internal job and provider event contracts

Use typed, authenticated Inngest events with durable IDs only; Mongo remains authoritative for claims and transitions. Worker namespace is `/api/internal/v1/worker` with service authentication, narrow capability scope and replay protection. Register/claim/heartbeat/checkpoint/complete/fail use attempt/fence and server lease time. Scoped media access binds exact verified bytes. Provider operation uses separate prepare, arm, status and evidence commands bound to request hash, operation, attempt, executor, invocation and fence. Only the first definitely committed arm response can carry `dispatch_once`. Any replay, ambiguous commit or replacement worker sees `status_only` without a grant. Never cache or persist the grant. Late evidence cannot finalize a stale job. Apply identical arming semantics to the publishing executor. See SDD §9.4 and §11.

**202 result routing.** Job admissions use the SDD §9.2 catalog. Legacy `outputRefIds` is replaced by the discriminated `result` in Job DTOs. Workspace and account deletion/export remain accessible only through the explicitly scoped job or receipt. A 202 publication or batch returns its own aggregate resource URL. Administrative cleanup that needs asynchronous exposure must map to a documented job kind and result before release.

## 12. Contract tests, documentation and traceability

The [OpenAPI 3.1 document](openapi.json) projects the domain route tables. It documents path and query parameters, session and receipt authentication, Origin, idempotency and revision requirements, response codes and release scope where specified. Untyped parts of the Markdown contract are identified in the projection and require explicit schemas before contract freeze. Framework-owned Better Auth routes and prose-only internal worker operations remain in §§3 and 11. Keep Swagger UI local or authorized and free of production credentials. Verify runtime and consumer parity, including DTO validation, API envelopes, cursor scope, authorization, CSRF, stale revisions, idempotency, job and publication races, quota, media validation and provider uncertainty. Validate Better Auth native routes against the installed version.

| PRD requirements | Endpoint families | Stitch surfaces |
|---|---|---|
| FR-01–02 | me/auth/workspaces/dashboard/projects | Login, onboarding, overview, library |
| FR-03–07 | conversations/ideas/DNA/series/originality/sources | Idea, strategist, DNA, series, source warnings |
| FR-08–10 | storyboard/draft/versions/validate/approve/generate | Storyboard cards, generation |
| FR-11–13 | voices/assets/brand-kits | Voice selection, captions, brand/media |
| FR-14–16 | revise/jobs/videos/quality/download | Revision, progress, preview/export |
| FR-17–20 | connections/posts/calendar/approvals | Integration, publish, calendar, approval |
| FR-21–22 | automation-rules/members/invitations/comments | Autopilot, team, review |
| FR-23–24 | analytics/sync/insights | Analytics, recommendations |
| FR-25 | revision headers, idempotency, jobs/usage/admin | Recovery, conflict, quota and error states |

## 13. Open decisions before contract freeze

The domain contracts describe intended behavior. [Project Status](../PROJECT_STATUS.md#local-studio) records the locally verified subset, including access, projects, storyboards, and the local render and review path. Remaining gates include runtime/OpenAPI parity, release verification of auth and worker integration, provider and storage eligibility, rights, and real social publishing and scheduling.
