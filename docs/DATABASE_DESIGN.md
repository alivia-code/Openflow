# OpenFlow — Database Design Document

**Version:** 2.0 (aligned with SDD V5.0 and PRD V2.1) | **Database:** MongoDB Atlas | **Companion:** API_SPECIFICATION.md

## 1. Scope and source of truth

Persistence contract for SDD V5.0 and PRD V2.1. Validate replica-set transactions and indexes before rollout. MongoDB stores durable metadata; private object storage holds media. Local filesystem is a development adapter.

## 2. Modeling standards

- ObjectId `_id` internally, serialized as string `id` in API; auth adapter may use its own string IDs. All `userId` fields use the actual Better Auth user ID type. All other entity references below are ObjectId unless explicitly stated. Stable scene/element/event IDs are strings (UUID or generated opaque ID) and preserved across revisions.
- Every workspace-owned document has `workspaceId:ObjectId` required; every query/update includes it. Project-owned documents also include `projectId:ObjectId`. All referenced resources must belong to same workspace/project as appropriate. MongoDB has no foreign-key enforcement: validate references in services, transactionally when invariant spans documents. Never trust client-supplied ownership.
- Common mutable fields `createdAt:Date`, `updatedAt:Date`, `schemaVersion:int=1`; `revision:int=1` where CAS indicated; timestamps UTC. Immutable records only gain explicitly designated lifecycle fields; content snapshot and hash never overwritten. Use strict Zod inputs and Mongo `$jsonSchema` validation where compatible with auth adapter, enums/ranges/indexes; service enforces transitions, relations, conditional rules, roles. No unknown fields/mass assignment.
- Optional means omitted unless expressly nullable; API normalizes absence appropriately. Date values BSON UTC, API ISO 8601. No floating-point money: any approved cost in integer minor units + ISO currency, provider units by unit type (tokens/chars/requests/bytes). Store provider raw identifiers as strings, bounded length. Durations integer ms, frames integer, end exclusive. Bounded embedded arrays; store larger history separately. Proposed document max 1 MiB for storyboard/render metadata; reject oversized input well below MongoDB limit; large traces in private assets.
- Common indexes: `_id` unique native; add workspace prefix to access/list indexes. Index notation `{workspaceId:1, updatedAt:-1, _id:-1}` means compound order. Unique constraints not nullable unless partial filter. Partial indexes for active objects where explicitly listed. Avoid duplicate indexes; use explain plans after representative test data. No wildcard indexing by default. Pagination cursor binds workspace/filter/order and `(sortValue,_id)`; stable tie-breaker, no skip for large lists. All list queries default limit 20 max 100; API validates cursor.
- Deletion: immediate access revocation via tombstone/status then durable purge; user-visible archive reversible, deletion distinct. TTL on expiry records only; TTL is asynchronous, always enforce expiresAt in reads. No TTL on referenced media/version metadata. No hard delete cascading from client request.

## 3. Relationships (logical ERD)

```mermaid
erDiagram
  USER ||--o{ MEMBERSHIP : joins
  WORKSPACE ||--o{ MEMBERSHIP : grants
  WORKSPACE ||--o{ PROJECT : owns
  WORKSPACE ||--o{ BRAND_KIT : defines
  WORKSPACE ||--o{ SOCIAL_CONNECTION : connects
  PROJECT ||--|| STORYBOARD_DRAFT : edits
  PROJECT ||--o{ STORYBOARD_VERSION : snapshots
  STORYBOARD_VERSION ||--o{ GENERATION_JOB : inputs
  GENERATION_JOB ||--o{ JOB_ATTEMPT : executes
  GENERATION_JOB ||--o| VIDEO_VERSION : produces
  STORYBOARD_VERSION ||--o{ SCENE_ARTIFACT : derives
  VIDEO_VERSION ||--o{ QUALITY_REPORT : evaluates
  VIDEO_VERSION ||--o{ APPROVAL : reviews
  VIDEO_VERSION ||--o{ PUBLISH_RECORD : pins
  SOCIAL_CONNECTION ||--o{ PUBLISH_RECORD : targets
  PUBLISH_RECORD ||--o{ ANALYTICS_SNAPSHOT : measures
  WORKSPACE ||--o{ CONTENT_SERIES : plans
  CONTENT_SERIES ||--o{ CONTENT_IDEA : contains
  CONTENT_IDEA o|--o| PROJECT : becomes
  WORKSPACE ||--o{ MEDIA_ASSET : owns
  MEDIA_ASSET ||--o{ ASSET_REFERENCE : referenced_by
  WORKSPACE ||--o{ USAGE_LEDGER : consumes
```

Embedded scenes belong to immutable storyboard version; stable scene IDs are not standalone cross-tenant IDs. Approval may target storyboard version or video + publication fingerprint. Relationships represented as IDs rather than duplicating mutable content. Version snapshots include historical settings even if current preference/brand changes.

## 4. Collection specifications

Notation: fields listed required unless `?`; defaults after `=`; `enum(...)` restricted; `ref` validates target ownership. Common fields from §2 apply without repetition. MVP foundation collections created when feature implemented; V1 collections not required to be populated now. Index definitions below are explicit proposed keys.

### 4.1 Identity and workspace (MVP foundation)

| Collection | Fields and constraints | Indexes |
|---|---|---|
| `user` (Better Auth) | Adapter-managed `id`, name, email, emailVerified, image?, createdAt, updatedAt; normalize email with library policy; no manual auth schema modifications | Library-managed unique email; confirm generated schema |
| `session` (Better Auth) | Adapter-managed token, userId, expiresAt, timestamps, optional IP/userAgent under privacy rules; opaque tokens never in API payload | Library token uniqueness, userId lookup, expiry cleanup per adapter |
| `account` (Better Auth) | Adapter-managed userId/providerId/accountId, password hash for credentials, OAuth credential fields if needed; never return secrets; minimize OAuth scope | Unique provider/account pair per library contract, userId |
| `verification` (Better Auth) | Adapter-managed identifier/value/expiry for verification/reset; one-time use; store safely per framework | Library lookup/expiry; TTL only if supported |
| `userAccess` | userId:string unique, status:enum(pending,approved,denied,disabled)=pending, platformRole:enum(user,operator)=user, decidedBy?:string, decidedAt?:Date, reasonCode?:string, revision:int; account approval separate from workspace | unique(userId), (status,createdAt,_id) |
| `workspaces` | name:string 1–100, slug:string 1–80, ownerUserId:string, status:enum(active,archived,deleting,deleted)=active, timezone:IANA string, defaults:object (language,voiceKey,durationSec,aspectRatio,themeKey,audience?,tone?), limits:object (maxActiveJobs,daily caps), budgetPolicyId:ref, revision:int, deletedAt?:Date | unique(slug), (ownerUserId,status), (status,updatedAt) |
| `memberships` | workspaceId, userId, role:owner/admin/editor/reviewer/viewer, status:active/revoked, canPublish=false, joinedAt, revokedAt?, revision. Viewer downgrade clears grant. | unique(workspaceId,userId); partial unique(workspaceId) for active owner; (userId,status,workspaceId), (workspaceId,role,status) |
| `memberInvitations` (V1) | workspaceId, emailNormalized, role (not owner), canPublish=false, tokenDigest, status:enum(pending,accepted,revoked,expired), expiresAt, invitedBy, acceptedBy?, acceptedAt?, revision | unique(tokenDigest), partial unique(workspaceId,emailNormalized) where status=pending; (workspaceId,status,createdAt), TTL(expiresAt) only if audit record separately retained |
| `userPreferences` | userId:string, timezone, notificationFlags, uiPreferences, revision; workspace video defaults separate | unique(userId) |

Use the Better Auth adapter schema for framework collections. Provision a personal workspace under a unique per-user key. V1 owner alone grants publishing or assigns admin; admins manage lower roles only. Transfer requires an expiring request made with recent authentication and accepted by the active target with recent authentication. One transaction consumes the request, demotes old owner and clears their grant, promotes target, updates owner pointer/authority and audits. Verify transfer ordering against real Mongo index behavior.

### 4.2 Creation and content (MVP)

| Collection | Fields and constraints | Indexes |
|---|---|---|
| `projects` | workspaceId, title:string 1–150, brief:string 1–10000, createdBy:string, status:enum(draft,storyboard_ready,generating,review_required,approved,failed,cancelled,blocked,archived), settings:{locale,voiceKey,durationSec,aspectRatio,themeKey,audience?,tone?,brandKitId?}, currentStoryboardVersionId?, latestVideoVersionId?, activeGenerationJobId?, seriesIdeaId?, draftRevision:int, contentEpoch:int=1, revision:int, archivedAt?, deletedAt?, purgeAfter? | (workspaceId,deletedAt,updatedAt:-1,_id:-1), (workspaceId,status,updatedAt:-1,_id:-1), (workspaceId,createdBy,createdAt:-1), search index on title/brief if supported; otherwise normalized title prefix index, no arbitrary regex |
| `storyboardDrafts` | workspaceId, projectId, baseVersionId?, revision:int, content:Storyboard payload (§5), lastEditedBy:string, validationState:enum(valid,invalid,unchecked), issues:bounded array | unique(workspaceId,projectId) |
| `storyboardVersions` | workspaceId, projectId, versionNo:int>=1, parentVersionId?, sourceDraftRevision:int, contentEpoch:int, content:validated Storyboard payload, contentHash:sha256, authorId:string, origin:enum(ai,manual,revision), createdAt; immutable | unique(workspaceId,projectId,versionNo), (workspaceId,projectId,createdAt:-1,_id:-1), (workspaceId,projectId,contentHash) |
| `researchSources` | workspaceId, projectId, canonicalUrl:https, title, publisher?, retrievedAt, sourceDigest, excerpt? bounded, retrievalStatus:enum(retrieved,failed), evidenceAssetId?, sourceType:enum(web,user), provider?, attribution | (workspaceId,projectId,createdAt:-1), unique(workspaceId,projectId,sourceDigest) |
| `conversations` | workspaceId, projectId?, kind:enum(brainstorm,revision,strategy), title, createdBy, status:enum(active,archived), lastMessageAt | (workspaceId,lastMessageAt:-1,_id:-1), (workspaceId,projectId,kind) |
| `conversationMessages` | workspaceId, conversationId, seq:int, role:enum(user,assistant,system_summary), content:string bounded, sourceIds:array ref, requestId?, relatedJobId?, createdAt; append-only | unique(workspaceId,conversationId,seq), (workspaceId,conversationId,createdAt,_id) |
| `contentIdeas` | workspaceId, title, hook?, brief, audience?, sourceConversationId?, seriesId?, ordinal?, plannedDate?:YYYY-MM-DD, settings?, status:enum(suggested,accepted,rejected,planned,approved,queued,producing,ready,scheduled,published,failed,cancelled), projectId?, revision | (workspaceId,status,updatedAt:-1,_id:-1), partial unique(workspaceId,seriesId,ordinal) when seriesId exists, partial unique(workspaceId,projectId) when projectId exists |
| `brandKits` | workspaceId, name, colors:validated hex values, fontKeys:allowlist, logoAssetId?, introAssetId?, outroAssetId?, captionStyle:typed object, musicAssetId?, voiceKey?, revision, isDefault:bool=false | (workspaceId,name), partial unique(workspaceId,isDefault) when isDefault=true |

Settings enforce feature gates: MVP locale `en-IN`, duration 60/90, ratio `9:16`, approved voice keys and allowed theme; V1 `hi-IN`, 30, `16:9` only after implementation/quality gates. Draft may be incomplete; validated immutable version cannot. Storyboard version creation increments project version counter or atomically allocates sequence; never `count()+1` outside transaction. Search treats input as literal, capped and indexed.

### 4.3 Generation, rendering and artifacts (MVP)

| Collection | Fields and constraints | Indexes |
|---|---|---|
| `generationJobs` | workspaceId?, server-derived scopeKey for account/workspace, projectId?, kind (SDD §9.2), jobKey, inputHash, actor/rule authority refs, contentEpoch?, status:queued/claimable/running/recovering/held/succeeded/failed/cancelled, cancelRequested, stage, progress, reasonCode?, typed result only on succeeded, attempts/fence, lease owner and expiry, reservation refs, timestamps, revision. Publication/batch/automation are separate durable resources. | unique(scopeKey,jobKey), (scopeKey,status,updatedAt,_id), (workspaceId,projectId,createdAt,_id), (status,leaseExpiresAt); atomic workspace slot when capped |
| `jobAttempts` | workspaceId, jobId, attemptNo:int, fence:int, workerId, startedAt, endedAt?, status:enum(running,succeeded,failed,held,cancelled,abandoned), stageStates:bounded map stage→{status,startedAt?,endedAt?,artifactIds?,inputHash?,errorCode?}, errorCode?, metrics:{wallMs?,peakRamBytes?,renderFrames?}, revision | unique(workspaceId,jobId,attemptNo), (workspaceId,jobId,startedAt:-1) |
| `sceneArtifacts` | workspaceId, projectId, sceneId:string, sourceStoryboardVersionId, kind:enum(narration,timing,visual), cacheKey:sha256, inputHash, dependencies:bounded references, assetId, engineVersion, provider?, model?, voiceSettingsHash?, locale?, durationMs?, confidence?, status:enum(ready,invalid,deleted), createdAt | partial unique(workspaceId,kind,cacheKey) where status=ready, (workspaceId,projectId,sceneId,createdAt:-1) |
| `renderSpecs` | workspaceId, projectId, storyboardVersionId, jobId, specHash, engineVersion, registryVersion, schemaVersion, width,height,fps,durationInFrames, scenes:resolved payload (§5), assetIds, createdAt; immutable | unique(workspaceId,jobId,specHash), (workspaceId,projectId,createdAt:-1) |
| `videoVersions` | workspaceId, projectId, versionNo:int, storyboardVersionId, renderSpecId, jobId, parentVersionId?, contentEpoch, videoAssetId, manifestId, thumbnailAssetId?, captionAssetId?, durationMs, width,height,fps,videoCodec,audioCodec, outputHash, status:enum(review_required,approved,rejected,archived), createdBy, createdAt; immutable binary/config; status is projection | unique(workspaceId,projectId,versionNo), unique(workspaceId,jobId), (workspaceId,projectId,createdAt:-1,_id:-1) |
| `qualityReports` | workspaceId, projectId, jobId, videoVersionId?, immutable report hash/policyVersion, bounded checks with stable finding IDs, severity/result, metrics, timestamps. Required failure/unknown blocks eligibility. | (workspaceId,jobId,createdAt), (workspaceId,videoVersionId,createdAt) |
| `mediaAssets` | workspaceId, projectId?, kind, immutable backend/key/version, SHA-256, verified byteSize, MIME/decoded metadata, verifiedAt, validationVersion, status, rights evidence, revision. Only verified ready assets may be served. | unique(backend,storageKey), (workspaceId,kind,status,createdAt,_id), (workspaceId,sha256,kind), (status,expiresAt) |
| `assetReferences` | workspaceId, assetId, ownerType:enum(storyboard,scene_artifact,render_spec,video,brand,post,job,source), ownerId, purpose:string; one per exact reference | unique(workspaceId,assetId,ownerType,ownerId,purpose), (workspaceId,ownerType,ownerId) |

Workspace cache keys include all material inputs and schema/provider versions. Verify checksums and preserve verified artifacts on failed attempts. Job success requires the result defined for its kind in SDD §9.2; only video jobs require final MP4, manifest and QA. Cache hits do not authorize access.

### 4.4 Review and distribution (Instagram MVP, YouTube V1)

| Collection | Fields and constraints | Indexes |
|---|---|---|
| `approvals` | workspaceId, projectId, targetType, targetId/hash, contentEpoch, decision, actor/rule and authority evidence, createdAt, supersedesId?. Final approval adds governing report ID/hash/revision and exact warning IDs. Publication confirmation adds destination, canonical metadata hash and exact final approval reference. Append-only. | (workspaceId,projectId,targetType,targetId,createdAt,_id) |
| `comments` (V1) | workspaceId, projectId, targetType, targetId, sceneId?, authorId, body:string 1–5000, status:enum(open,resolved,deleted), resolvedBy?, resolvedAt?, revision | (workspaceId,projectId,createdAt:-1,_id:-1), (workspaceId,targetId,status) |
| `socialConnections` | workspaceId, platform:enum(instagram,youtube), externalAccountId, displayName, accountType?, status:enum(pending,connected,expired,revoked,error), scopes:string[], tokenCiphertext?, refreshCiphertext?, keyId?, expiresAt?, lastVerifiedAt?, connectedBy, revision | partial unique(workspaceId,platform,externalAccountId) where status=connected; (workspaceId,platform,status); (status,expiresAt) |
| `oauthTransactions` | workspaceId, userId, provider, stateDigest, encryptedVerifier?, redirectKey, expiresAt, consumedAt?, createdAt | unique(stateDigest), TTL(expiresAt), (workspaceId,userId,provider) |
| `publishRecords` | workspaceId, projectId, publicationIntentId, immutable videoVersionId/hash, connectionId, platform/canonicalDestination, finalApprovalId, publicationConfirmationId, governing QA and confirmation revisions, metadata/hash, scheduledAt UTC, IANA timezone, actor/rule, status:draft/scheduled/ready/publishing/published/failed/held/uncertain/cancelled, stopRequested, remote evidence and revision. | unique(workspaceId,publicationIntentId), (workspaceId,scheduledAt,_id), (status,scheduledAt), partial unique(platform,canonicalDestination,remotePostId) when present |
| `publishAttempts` | workspaceId, publishRecordId, attemptNo, step, operationId, phase:prepared/armed/confirmed_effect/confirmed_no_effect/uncertain/void, requestHash, authority revisions, executor/invocation, fence, timestamps and sanitized evidence. | unique(operationId), unique(workspaceId,publishRecordId,attemptNo,step), (phase,updatedAt) |
| `analyticsSnapshots` (V1) | workspaceId,publishRecordId,platform,externalPostId,periodStart,periodEnd,fetchedAt,source,metrics:map allowlisted metric→number\|null, unavailableReasons?,schemaVersion | unique(workspaceId,publishRecordId,periodStart,periodEnd,fetchedAt), (workspaceId,periodStart:-1,_id:-1), (workspaceId,publishRecordId,fetchedAt:-1) |
| `performanceInsights` (V1) | workspaceId, periodStart,periodEnd,snapshotIds:bounded refs, summary, recommendations:typed array, sampleSize, limitations, model, createdAt | (workspaceId,createdAt:-1,_id:-1) |

Reserve both global destination/video hash and destination/fingerprint guards at admission. Confirmed publication or uncertainty retains both; release only after termination with proven no publication and no executor able to publish. MVP has no duplicate override. Reconfirmation of an unchanged intent preserves both guards; material metadata/destination change requires a new confirmation and intent after safe termination of the prior intent. Analytics uses null for unavailable values.

### 4.5 Intelligence, series and automation (V1)

| Collection | Fields and constraints | Indexes |
|---|---|---|
| `creatorProfiles` | workspaceId, niche?, audience?, goals:string[], locales:string[], voiceKey?, tone?, themeKey?, defaultDurationSec?, defaultRatio?, frequency?, acceptedPreferenceTags:string[], excludedTopics:string[], revision; user can inspect/reset | unique(workspaceId) |
| `contentSeries` | workspaceId,name,objective,niche,audience,periodDays:enum(7,15,30),startDate:local date,timezone,frequency,settings,destinationConnectionIds, status:enum(draft,planned,active,paused,completed,cancelled), createdBy, revision | (workspaceId,status,updatedAt:-1,_id:-1) |
| `contentEmbeddings` | workspaceId, projectId?, ideaId?, sourceHash, model, dimensions:int, vector:number[] exact dimension, sourceType:enum(topic,script,hook), createdAt | unique(workspaceId,sourceType,sourceHash,model), (workspaceId,createdAt:-1); vector index subject to plan availability and workspace prefilter; bounded scoped fallback |
| `automationRules` | workspaceId,name,enabled:bool=false, activeVersionId?, revision | (workspaceId,enabled,updatedAt:-1) |
| `automationRuleVersions` | workspaceId,ruleId,versionNo,allowedTopics,excludedTopics,audience,settings,frequency,timeWindow,timezone,destinationIds,maxJobsPerDay,maxPostsPerDay,budgetPolicyId,approvalMode:enum(manual,autopilot), consentBy,consentAt,policyHash,createdAt; immutable | unique(workspaceId,ruleId,versionNo) |
| `batchItems` | workspaceId,seriesId,batchId,ideaId,childJobId?,status:enum(pending,queued,running,succeeded,failed,blocked,cancelled),reasonCode?,revision | unique(workspaceId,parentJobId,ideaId), (workspaceId,parentJobId,status) |
| `batches` | workspaceId, seriesId, selected item IDs, actor, state, revision and child outcome summary. Separate from jobs. | (workspaceId,seriesId,createdAt,_id), unique(workspaceId,batchKey) |

DNA history derives from actual ideas/projects/analytics, not opaque global memory. Reset clears editable profile and applicable derived embeddings/preferences; existing projects retained unless deleted. Similarity overrides stored in activity log and project metadata. Series plan creation never spends synthesis allowance. Automation rules consent version immutable; revoke or disable blocks future execution.

### 4.6 Operational control (MVP foundation)

| Collection | Fields and constraints | Indexes |
|---|---|---|
| `budgetPolicies` | workspaceId, allowPaid=false, ownerApprovedSpendMinor=0,currency=INR, caps:map(provider,model,unitType→daily/monthly limits), maxActiveJobs, timezone=UTC for quota window unless provider reset differs, revision, approvedBy?, approvedAt? | unique(workspaceId) |
| `usageCounters` | workspace/provider-account scope, quotaDimension (shared across models when provider limits are shared), period/reset, reserved, actual, limit, revision. | unique(scopeType,scopeId,quotaDimension,periodKey) |
| `providerOperations` / `providerAttempts` | Provider-account logical operation and physical attempt, immutable request hash, assignable quota references, fence/executor/invocation, phase, timestamps, sanitized evidence. No persisted dispatch grant. | unique(providerAccountId,operationId); unique(providerAccountId,operationId,attemptNo); (phase,updatedAt) |
| `usageLines` | Deterministic settlement line, charged units and evidence reference. | unique(providerAccountId,operationId,lineKey) |
| `budgetReservations` | Job allocation and child reservations per bucket with unassigned, assigned, consumed and unresolved quantities. | unique(bucketId,reservationKey); (providerAccountId,status,updatedAt) |
| `requestBindings` | Server-derived scopeKey, actor, operation, clientKeyHash, requestHash and durable result identity/disposition. Keep minimal tombstone through dedupe window. | unique(scopeKey,actorId,operation,clientKeyHash), explicit retention |
| `responseCache` | Optional safe body. Exclude signed URLs, credentials, transfer tokens and dispatch grants. | unique(bindingId), TTL(expiresAt) |
| `outboxEvents` | workspaceId,eventId:string, type, aggregateId, payload:small typed IDs only, status:enum(pending,dispatching,sent,dead), attemptCount,nextAttemptAt,leaseExpiresAt?,fence:int, sentAt?,expiresAt? | unique(eventId), (status,nextAttemptAt), (status,leaseExpiresAt), TTL(expiresAt) only assigned after safe sent retention |
| `activityLogs` | workspaceId?,actorType,actorId?,action,targetType,targetId?,requestId?,metadata:redacted bounded,createdAt, retentionUntil? | (workspaceId,createdAt:-1,_id:-1), (targetType,targetId,createdAt:-1); retention via explicit policy or TTL on retentionUntil |
| `notifications` | workspaceId,userId,type,title,body:safe summary,resourceType?,resourceId?,dedupeKey,readAt?,createdAt | unique(workspaceId,userId,dedupeKey), (workspaceId,userId,readAt,createdAt:-1,_id:-1) |
| `deletionJobs` | workspaceId,targetType,targetId,requestedBy,status:enum(queued,running,blocked,completed,failed),notBefore,checkpoint?,reasonCode?,revision | (status,notBefore), unique(workspaceId,targetType,targetId) |
| `systemControls` | key:string unique, generationPaused:bool=false,publishingPaused:bool=false,reason?,revision,updatedBy | unique(key) |

Reserve applicable workspace and account buckets atomically. Child reservations consume the existing allocation. Unknown usage remains assigned through rollover until reconciled from evidence. Settle actual verified usage once per usage line and block new work on overrun. No raw secrets or private content in audit records.

**Additional V5 records**

| Record | Required fields and key |
| --- | --- |
| Authority guard | Unique (scopeType,scopeKey), authorityRevision, submissionSerial, active/paused state. |
| Ownership transfer | Workspace, owner, target, expected authority revision, token digest, recent-auth evidence, expiry/status. Unique digest; acceptance CAS. |
| Revision proposal | Workspace/project, job, base draft revision/hash, immutable patch, findings, status/revision, expiry. Apply CASes both proposal and current draft. |
| Video review control | Unique (workspaceId,videoVersionId), governing QA ID/hash, qaRevision, eligibility and shared guard. Stale QA rechecks remain evidence. |
| Upload intent | Workspace/uploader, unique quarantine key, limits, expiry, state/revision and promoted asset. Pin source or snapshot; hash final bytes before ready. |
| Destination guard | Unique (platform,canonicalDestination,guardKind,digest). Keep owning intent internal. |
| Recovery journal and receipt | Independent durable journal keyed by event ID, ordered recovery cursor, scope/revision and disposition. Preserve deletion and security revocation evidence across restores. Acknowledge accepted deletion only after journal durability. Store purpose-bound receipt digest/expiry for caller status. |
| Readiness evidence and workers | Scope, checkedAt/validUntil, capability state/reason, worker instance and lease/heartbeat. No credentials. |

## 5. Nested contracts and examples

Storyboard content:

```json
{"schemaVersion":1,"title":"How savings grow","locale":"en-IN","durationSec":60,"aspectRatio":"9:16","themeKey":"editorial","voice":{"key":"gemini_indian_english_female","settingsHash":"<sha256>"},"scenes":[{"sceneId":"s1","narration":"Savings grow as interest accumulates.","estimatedDurationMs":4000,"component":"ChartScene","componentVersion":1,"props":{"values":[1000,1100,1210]},"elements":[{"id":"growth","type":"chart"}],"events":[{"id":"e1","targetId":"growth","action":"reveal","anchor":{"kind":"phrase","phrase":"interest","occurrence":1},"durationMs":600}],"assetIds":[],"claims":[{"id":"c1","text":"Savings grow as interest accumulates","sourceIds":[],"status":"unverified"}]}]}
```

Illustrative fragment, not complete 60-second storyboard. Registry schema validates specific props; scene count and narration length bounded after D–F benchmarks. Source IDs verified against retrieved or user-supplied evidence. Event anchors require exactly one anchor type (phrase+occurrence or text span with normalization policy); target must exist. Claims status enum supported/conflicting/unverified; critical unverified holds Autopilot. Stable IDs unique within scene/version. No arbitrary code or raw HTML. Resolved render scene:

```json
{"sceneId":"s1","startFrame":0,"endFrameExclusive":120,"audioAssetId":"<asset-id>","timingAssetId":"<asset-id>","events":[{"eventId":"e1","targetId":"growth","startFrame":48,"endFrameExclusive":66}],"captions":[{"text":"Savings grow","startFrame":0,"endFrameExclusive":30}]}
```

Frames are half-open. Resolve sample-backed boundaries once from exact global sample offsets using ceiling; otherwise use canonical milliseconds and ceiling. Persist sample rate/count and resolved frames, never independently round scene lengths. Validate anchors, actual alignment, registry actions and immutable assets.

Example job (API IDs shown as placeholders):

```json
{"id":"<job-id>","workspaceId":"<workspace-id>","projectId":"<project-id>","kind":"video","inputRefIds":{"storyboardVersionId":"<version-id>"},"status":"queued","progressPct":0,"attempts":0,"cancelRequested":false,"fence":0,"revision":1,"contentEpoch":4,"queuedAt":"2026-11-30T10:00:00Z"}
```

## 6. State transition matrix

| Entity | Transitions and guards |
| --- | --- |
| Project | Derived from current epoch, draft, job and approval. Restore leaves publication authority revoked. |
| Job | queued → claimable → running → succeeded/failed/held/cancelled/recovering; recovering → claimable/held/failed. Queued or claimable work can become held or cancelled. Safe retry failed → claimable; held resumes only after resolution and reauthorization. Cancellation is a flag until safe terminalization. |
| Attempt | running → succeeded/failed/held/cancelled/abandoned under current lease/fence. Late external evidence follows the separate evidence path. |
| Upload / asset | Intent → validating → promoted/failed/expired. Ready after verified immutable promotion. Deleting blocks new references; delete only after the reference-safe claim. |
| Approval / QA | Immutable reports and decisions. Control record selects one governing QA. A changed report or material creative epoch invalidates affected eligibility. |
| Publication | draft → scheduled/ready → publishing → published/failed/held/uncertain. Cancel safely before arming; after arming record stop requested and actual outcome. Explicit reconfirmation or safe retry before requeue. |
| External step | prepared → armed/void; armed → confirmed_effect/confirmed_no_effect/uncertain; evidence required to resolve uncertainty. |
| Series / access | Pause/disable stops future actions and preserves actual results and unresolved effects. |

## 7. Transaction boundaries and concurrency

Mongo transactions short, bounded retries for transient transaction labels; no network, TTS, render, upload or OAuth API inside. Use majority durability where supported and test read/write concerns. On uncertain commit, query idempotency record before retrying. Single-document atomic update for basic draft/settings/read flags. CAS filter includes workspaceId, `_id`, `revision`/expected state; update increments revision. Return 409 `REVISION_CONFLICT` with `error.details.currentRevision` per the [API Specification](API_SPECIFICATION.md#14-concurrency-and-idempotency). Autosave debounce 500–1000ms proposed, client retains unsaved text on conflict. No long DB locks.

| Operation | Atomic DB changes | External work / compensation |
|---|---|---|
| Workspace provisioning | access decision, workspace, owner membership, budget policy | auth account may preexist; idempotent repair |
| Draft material edit | draft CAS, project epoch/revision, hold affected scheduled records, audit/outbox | do not rewrite old outputs; large hold fanout via epoch guard + reconciliation |
| Snapshot/approval | allocate version, validated snapshot, project pointer or approval + audit | no provider calls |
| Enqueue generation | check active account/membership/approval/epoch, reserve policy units, create job/idempotency/outbox, set active pointer | dispatch after commit; outbox retries |
| Claim job | CAS queued/expired lease, increment fence, create attempt | worker heartbeats; stale fence rejected |
| Commit stage | validate fence, write artifact metadata/reference/checkpoint, usage reconciliation | upload to staged object first; orphan cleanup if DB commit fails |
| Finalize render | verify fence, create quality/report/version/reference, update current pointer only if epoch current, settle job and reservation, notification/outbox | uploaded objects immutable; reconcile orphan on failure |
| Cancel/retry | CAS state, cancel flag/new attempt eligibility, usage reservation release only unused, outbox | cooperative stop; uncertain charge remains held |
| Schedule/confirm/claim publication | Validate exact approval, QA, authority, readiness and timing; reserve global guards at admission | Claim grants lease only |
| Arm external step | CAS applicable authority revisions/serials, fence, cancel, prepared attempt, and quota/dedupe guard | Fresh definitely committed invocation gets one send; retries and ambiguous commits get status only |
| Revoke connection | mark revoked, clear token reference, block future execution, audit/outbox | provider revoke best effort; no automatic remote post deletion |
| Owner transfer | workspace owner pointer + memberships + audit | reject last owner removal |
| Delete project/workspace | For a project, authorize a workspace owner or admin. For the workspace itself, authorize only its owner. Tombstone, revoke access, block or cancel jobs and posts, and create a purge job. Acknowledge after independent journal durability. | Wait for active external calls, reconcile held effects, remove unreferenced assets and retain minimal audit. Verify restore replay and purge before enabling project deletion. |

Arming and competing creative, QA, account/security, membership, connection, rule, kill-switch and cancellation changes conditionally write matching guards. Arming increments submission serial; authority changes increment authority revision. Fix write order and reevaluate authorization on retry. Unknown commit never reissues a grant. A scoped evidence path retains late outcomes without allowing stale workers to finalize.

## 8. Index and query plan checks

Typical queries: project list `(workspaceId, deletedAt, updatedAt desc, _id desc)`; filtered status list include deletedAt or use active partial index after explain; job history `(workspaceId,projectId,createdAt desc,_id desc)`; due post worker `(status,scheduledAt)`; unread notifications `(workspaceId,userId,readAt,createdAt desc)`; asset reference cleanup `(workspaceId,assetId,...)`; ledger reconciliation `(status,updatedAt)`; lease reclaim `(status,leaseExpiresAt)`. Add `deletedAt:null` convention consistently (absent or null match) and never include deleted records in user list. Index projections should avoid heavy scene/asset payload when listing. Explain `IXSCAN` and bounded examined docs for primary lists; monitor slow queries and storage overhead. TTL single field only. Unique indexes built after duplicate preflight; never silently drop conflicts. Test partial index predicates supported by target version; use dedicated active-slot unique record if partial predicate unavailable. Mongo search/vector availability not assumed; prefix search and bounded similarity fallback acceptable until verified.

## 9. Retention, deletion and migration

Proposed internal defaults, subject to owner/privacy/legal review: auth tokens as library expiry; OAuth state 10 min; idempotency responses 24h (persistent job/post keys retained); temporary/quarantined files 24h or up to 7 days for failed recovery, extend while referenced; deleted project recovery 30 days if policy allows; permanent purge after window; sent outbox 7 days; ordinary redacted logs 30 days; audit 90 days; analytics 12 months or user deletion; saved project/video versions until user deletion. These are design defaults, not existing settings. TTL only for disposable records with no required references. Ensure immediate user access revoke, block new signed URLs and proxy reads; existing direct links expire within their TTL, eventual object deletion, backups expire under documented policy. User deletion in team workspace cannot delete others' assets; transfer ownership first, redact actor identifiers where appropriate. Delete/export requests asynchronous; verify identity and scope; never include secrets or unrelated tenant data. Public preview links optional and deferred; private signed downloads default.

Migration scripts version-controlled, idempotent, dry-run and backed up, run explicitly not on every request. Track schemaVersion and migration journal (`schemaMigrations` unique name/version, appliedAt, checksum, state). Expand → backfill → validate → switch reads → contract; no destructive schema drop until rollback window passed. Immutable historical versions read through compatibility adapter or create derived new version, never mutate old hashes. Verify indexes/constraints after migration. Separate dev/test/prod databases and credentials. Encrypted backups/export only with approved plan; restoration drill checks counts, tenant isolation, version pointers, media checksums and pending job reconciliation. Restore in isolation. Verify the independently retained deletion/revocation journal through the recovery cutoff, reapply tombstones before opening reads, issuing links or claiming jobs, and reconcile provider effects and usage. Fail closed for any scope with incomplete evidence.

## 10. Database acceptance tests and open decisions

Test cross-workspace reads/writes and asset IDs, duplicate membership/invite/job/post keys, concurrent autosave/approval/edit/schedule, last owner removal, transaction rollback and ambiguous commit, quota contention across workspaces, lease expiry/stale completion, invalid state transitions, immutable snapshot hashes, repeated anchors, cache isolation, archive/delete/purge reference checks, token expiry, pagination ties and filters, interrupted outbox delivery, provider uncertainty, backup restore. Use disposable database/fixtures; no production secrets.

Outstanding: actual Better Auth schema/version, selected Atlas plan and transaction/vector/search support, exact engine schemas and model/voice settings, retention approval, storage eligibility and licensing. Final field caps and thresholds calibrated from Phase 0. Companion API uses these entities and error codes; reconcile local PRD changes before implementation.
