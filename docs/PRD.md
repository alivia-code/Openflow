# OpenFlow — Product Requirements Document

**Version:** 2.1 | **Date:** 30 November 2026 | **Status:** Final review candidate
**Product:** AI motion-graphics and content creation studio
**Scope:** Private MVP followed by complete V1
**Owner approval:** Four requested review amendments adopted; final document sign-off and repository reconciliation pending.

## 1. Product overview

OpenFlow helps creators turn an idea into a researched, narrated, animated video, then review, export and publish it. It is designed for people who want professional motion graphics without learning animation software or manually synchronizing visuals with speech.

The product combines five activities: **Plan → Create → Refine → Publish → Grow**. Its distinguishing capability is meaningful, narration-driven animation rather than unrelated footage or static slides. The experience should feel like an approachable creative editing studio, not a generic AI chatbot or a complicated professional timeline editor.

### Audience and goals

| Audience | Need |
|---|---|
| Educational and faceless creators | Produce clear, consistent short-form explainers |
| Teachers and educators | Explain concepts with accurate sources, diagrams and captions |
| Brands and small businesses | Produce on-brand promotional and educational content |
| Social media teams | Plan, review, schedule and improve content collaboratively |
| Platform operators | Manage access, reliability and usage safely |

Success is measured by idea-to-preview time, successful real renders for unseen topics, revision effort, animation and narration quality, confirmed publication success, safe recovery, and actual content performance when analytics are available. Establish measured baselines during internal testing; do not promise virality, invented engagement improvements or untested service levels.

## 2. Release scope

The MVP is a **private, approved-user release**, not a public SaaS launch. It must support the complete creation and Instagram publication workflow. If external publishing or scheduling is unavailable, the product can be released internally as a creation preview, but must not be described as the completed publishing MVP.

| Capability | Private MVP | Complete V1 adds |
|---|---|---|
| Access | Approved accounts, personal workspace | Team workspaces; public registration only after launch approval |
| Video length | 60 or 90 seconds | 30 seconds |
| Language and voices | Indian English, approved male and female voices | Hindi, validated male and female options |
| Aspect ratio | 9:16, 1080 × 1920 | 16:9, 1920 × 1080 |
| Video format | MP4, H.264 video, AAC audio, 30 FPS | Same |
| Visual style | Built-in editorial theme, reusable core graphics | Expanded motion library and brand customization |
| Captions and audio | Readable synchronized captions and narration; music not required | Caption styling and optional licensed background music |
| Content intelligence | Basic brainstorming and research | Content DNA, full strategist, originality, advanced research |
| Production | Individual videos, scene editing, versions | Content series and batch production |
| Media | Built-in verified assets and generated media | User uploads, logos, fonts and reusable Brand Kit |
| Publication | Instagram, manual approval, scheduling | YouTube, team review and opt-in Autopilot |
| Insights | Real project/job/post status and usage | Social analytics and performance recommendations |
| Interface | Responsive English-language web application | Same; video content supports English and Hindi |

No paid service or billing feature is authorized by this PRD. Deferred scope is listed in §9.

## 3. Core experience

The mandatory creation journey remains **Idea → Review Storyboard → Generate Video → Publish**. Save work throughout; users may leave and return without losing a draft or creating duplicate jobs. Optional settings must not overwhelm the primary task.

1. **Idea:** Enter a topic, brief or brainstorm with AI. Choose a supported duration, language, narrator (with preview), aspect ratio and theme. Audience/tone are optional; saved preferences supply defaults. Confirm storyboard generation.
2. **Review Storyboard:** Review ordered scenes containing narration, visual preview, on-screen text, animation intent, estimated duration and relevant sources. Edit, reorder, add/remove scenes or ask AI for a targeted revision. Approve the exact storyboard. No mandatory separate script screen.
3. **Generate Video:** Start asynchronous generation and see real stage progress, issues and available cancellation/retry actions. Preview the resulting video and request revisions. A conceptual storyboard preview is not a completed render.
4. **Publish:** Preview or download a technically valid version. Review the quality report, approve the final video and confirm destination, metadata and intended publication time. Publish now or schedule, subject to the rules in §5.

V1 series flow: plan topics → select items → batch generate → review or validate under an authorized rule → schedule → analyze. Team flow: invite → accept → create → review → publish with appropriate authority. Autopilot is optional and follows FR-21.

## 4. Functional requirements

Each stable FR identifier retains its original product capability. The acceptance statement defines observable behavior; implementation contracts and detailed test fixtures belong in the companion engineering documents.

### FR-01 — Authentication and access | MVP; collaboration in V1

Provide approved/invited account provisioning, email/password login, verification, secure logout, session management, account recovery and private workspace access. Google sign-in is optional after integration validation. Suspended or unapproved users cannot use protected features. Public signup remains disabled until launch approval. Platform operators manage account approval, suspension and operational health without automatic access to private content. Users can manage profile, preferences and account deletion/export.

**AT-01:** An approved user completes the account journey; expired, suspended and unauthorized accounts are denied, including when a protected resource ID is known. Revoked authority cannot start new queued external actions.

### FR-02 — Dashboard and project library | MVP

Provide a clear workspace with Create Video, recent projects, drafts, active jobs, ready videos, upcoming publications, connection health and meaningful usage. Projects support search, filters, sorting, pagination, opening, duplication, archive, restore where retained and deletion. Autosave displays saved, saving, failed and conflict states. A duplicate starts an independent draft without inherited approvals or scheduled posts. Distinguish creation, generation and publication status. Show only available features and actual data.

Workspace owners and admins can delete projects once the [deletion safeguards](SYSTEM_DESIGN.md#143-observability-and-recovery) are verified. Workspace deletion remains owner-only.

**AT-02:** Create and reopen a saved project, find it using search/filter, duplicate it without approvals, archive/restore it, and resolve concurrent edits without silently losing work.

### FR-03 — AI Content Strategist | Basic MVP; full V1

Brainstorm conversationally, suggest topics, hooks, angles and audience-appropriate ideas, with relevant research. Save, revise, reject or accept suggestions and convert an accepted idea into a project. V1 uses creator history, preferences and actual available analytics for personalized strategy. AI recommendations are advisory and do not authorize generation or publication.

**AT-03:** Accept a suggested idea and create its storyboard without retyping; rejected ideas stay unapproved. V1 recommendations reflect available history and identify missing information.

### FR-04 — Content DNA | V1

Maintain editable workspace-specific preferences: niche, audience, objectives, language, voice, tone, visual style, branding, duration, ratio, frequency, past topics, accepted/rejected ideas and performance insights. Distinguish user-set preferences from inferred suggestions; let users inspect, correct, reset or delete them. Project choices override defaults. Changes affect future creations, not immutable versions.

**AT-04:** Modify/reset preferences and verify future recommendations change while existing videos remain unchanged and other workspaces remain inaccessible.

### FR-05 — AI Content Series and batch generation | V1

Create 7-, 15- or 30-day plans with themes, topics, hooks, descriptions, durations, intended dates and production status. Edit individual items, reorder, select items for batch generation and track each result. Planning dates do not constitute confirmed schedules. Pause/resume/cancel and retry failed items without duplicating successful items; normal approval and quota rules apply.

**AT-05:** Build a seven-day series, replace an idea, generate selected items, recover a failed item independently, and pause or cancel unstarted work.

### FR-06 — Originality Engine | V1

Detect similar topics, scripts, hooks or excessive visual repetition using authorized workspace history. Explain warnings and suggest alternatives. Allow deliberate recurring themes or authorized overrides. Do not promise comprehensive plagiarism detection or reveal another workspace's content.

**AT-06:** A similar prior topic produces an actionable warning; intentional recurrence can be confirmed; deleted or unauthorized history is not exposed.

### FR-07 — Research and fact-checking | Basic MVP; full V1

Find relevant sources, retain links and evidence for factual claims, identify unsupported or conflicting information, and suggest corrections. Distinguish facts, opinions and uncertainty. Treat retrieved and uploaded content as untrusted data. Never fabricate citations, quotations or metrics. Critical unresolved factual concerns block automated publication; research does not guarantee truth.

**AT-07:** A factual storyboard contains retrieved evidence or explicit uncertainty; contradictory or fabricated references are flagged and untrusted instructions cannot override application controls.

### FR-08 — Unified storyboard | MVP

Provide an editable, structured storyboard with topic, narration settings, format and ordered scenes. Each scene includes visual components, narration, on-screen text, animation intentions, estimated timing, assets and relevant references. Validate supported components, parameters and speech anchors before approval. Maintain draft revisions and immutable approved snapshots. Store stale AI edits as reviewable proposals that users can apply or discard rather than overwrite newer work.

**AT-08:** An unseen topic produces a valid editable storyboard without custom topic code; invalid components or anchors are rejected or repaired; concurrent edits preserve the latest draft and the proposed revision.

### FR-09 — Motion-graphics engine | MVP core; expanded V1

Generate original motion graphics from reusable, validated components, not arbitrary AI-written executable code. Core families: kinetic typography, numerical counters, charts, diagrams, timelines, process steps, shape/icon sequences, comparisons, connectors, highlights, relevant assets and transitions. Match visuals to the narration's meaning, with one main idea per scene. V1 expansion candidates include bento layouts, card cascades, masks, morphing, animated backgrounds, device showcases, spotlight effects, exploded views and editorial collage. Jitter is inspiration, not a required paid integration or permission to copy templates.

**AT-09:** An unseen multi-scene brief renders with relevant meaningful motion and no topic-specific source changes; unsupported components produce a valid fallback or an actionable error.

### FR-10 — Narration-driven animation | MVP

Synchronize captions and visual events to actual decoded narration using a separate speech-alignment stage. Repeated phrases must resolve to the intended occurrence; estimated storyboard timings cannot substitute for measured speech timing. Recalculate affected timing after narration or voice edits and recompute scene offsets when reordering. Unresolved critical timing errors block affected output. The SDD defines canonical anchors, milliseconds, frame rounding and tolerances.

**AT-10:** Repeated phrases, captions and key chart/diagram events align with actual multi-scene speech; invalid anchors fail predictably and no cumulative drift or missing speech is hidden.

### FR-11 — Voice selection and narration | English MVP; Hindi V1

Gemini TTS is the approved primary provider; preserve the pinned Indian English male/female configurations in the repository. ElevenLabs is optional and separately verified; Azure is no longer active policy. Provide voice previews and consistent narration for each version. Support full scripts through safe chunking without truncation or repeated words; speed changes are optional where verified. Hindi requires intelligible pronunciation and tested alignment. Readiness must distinguish exact model/voice eligibility, synthesis, credentials, quotas, alignment and commercial rights; a generic model listing is insufficient. Missing optional ElevenLabs must not block Gemini. Never switch to a paid provider automatically.

**AT-11:** Both approved English voices preview and narrate complete videos; changing voice updates audio and timing; optional-provider failure does not break the primary path; Hindi passes corresponding V1 tests.

### FR-12 — Captions, music and audio | MVP; optional enhancements in V1

MVP requires automatically generated, readable, synchronized captions, appropriate wrapping, safe areas, contrast and consistent clear narration without clipping. No caption customization, music or audio mixing controls are required for MVP. V1 adds caption styling/visibility controls and optional properly licensed background music, with speech remaining intelligible. Hindi captions require tested Devanagari shaping, wrapping and fonts.

**AT-12:** MVP video contains readable synchronized captions, complete speech and no clipping/overlap without music. If V1 music or caption controls are offered, verify settings, rights and intelligibility; test Hindi captions.

### FR-13 — Branding and media assets | Built-in theme MVP; full V1

MVP requires one polished built-in editorial theme and verified built-in/generated assets; no custom logos, font uploads, asset library, or brand customization is required. V1 adds reusable Brand Kit (logos, colors, licensed fonts, caption/voice and intro/outro preferences), media library and project overrides. Any enabled upload must be validated before use; final media must be the exact verified immutable bytes. Keep private media access bounded by signed-link expiry or use an authorization proxy where immediate enforcement is needed. Protect referenced assets during deletion.

**AT-13:** MVP renders consistently with the built-in theme. V1 branding/overrides appear in actual output; corrupt uploads and unauthorized access fail; modifying a staging upload cannot change verified media.

### FR-14 — Conversational and scene editing | MVP

Allow manual scene edits, reordering and natural-language requests for narration, visual, timing, caption or supported setting changes. Show affected scenes and preserve compatible unchanged assets, although the final video may need a new render. Keep previous generated versions intact. Conflicting AI revisions must be reviewable and applicable only with current draft checks. No unrestricted timeline editing.

**AT-14:** Revise one scene, inspect and apply changes, demonstrate unchanged asset reuse and conflict handling, and preserve the previous MP4. Approval changes follow §5.2.

### FR-15 — Quality reviewer | Technical MVP; expanded V1

Inspect actual output for missing/corrupt audio or media, format, duration, timing, clipping, overlap, safe areas, visual relevance, rights and platform compatibility. Add qualitative checks for facts, repetition and branding where applicable. Show actionable scene/time-specific issues. Required checks that fail or remain unknown block publication; only noncritical warnings may be acknowledged. Each video has one governing quality report selected for current review; changed governing evidence invalidates stale approval.

**AT-15:** Inject invalid media, missing audio, clipping and unresolved timing; required failures block publication. Changing the governing report prevents approval using stale evidence; warning acknowledgements match the exact report.

### FR-16 — Preview, export and version history | MVP; landscape V1

Play and download actual technically valid MP4 output, including pre-publication drafts, for authorized users. Display requested and actual duration, version and quality state. Corrupt output is not a ready export. Generated versions and their rendering inputs are immutable; compare versions or start a new draft from an older version. Landscape layouts adapt rather than crop/stretch. Publication follows FR-20 and §5.

**AT-16:** Download and play a technically valid unapproved draft; reject unauthorized access and invalid artifacts; a new edit preserves old bytes; V1 horizontal output adapts correctly.

### FR-17 — Instagram | MVP

Connect eligible Instagram professional accounts using official Meta OAuth/APIs. Show connected identity, capability and credential status; support Reels publication, captions, hashtags, scheduling, confirmed status and disconnect. Use exact approved video and confirmed metadata. Only a confirmed remote post is published. Prevent duplicate posts to the same destination, including across workspaces. Revocation, cancellation and uncertain results follow §5.3. Disconnect stops future operations, not existing remote posts.

**AT-17:** Publish to an eligible test account; verify remote result, expired credentials, duplicate blocking, revocation and cancellation races, and lost-response recovery without a duplicate post or tenant disclosure.

### FR-18 — YouTube | V1

Connect authorized channels through official YouTube Data/Analytics APIs. Support compatible vertical/landscape uploads, title, description, privacy, scheduling and available metrics. Show platform constraints and quotas. Apply the same exact-version approval, deduplication and recovery policies as Instagram. Shorts classification and unsupported features are not guaranteed.

**AT-18:** Publish to a test channel with correct media and supported metadata/privacy; handle missing capability, quota exhaustion and uncertain responses safely.

### FR-19 — Calendar and scheduling | Instagram MVP; expanded V1

Display planned ideas separately from scheduled posts, with draft, generating, review, held, publishing, published, failed and cancelled status. Schedule/reschedule/cancel using explicit destination and timezone; preserve an exact instant and intended timezone, including daylight-saving cases. Independent publishing execution is required even if the rendering machine is offline. When unavailable, explain that reliable scheduling cannot be offered. Pending schedules obey §5, including explicit confirmation for overdue items.

**AT-19:** Schedule, reschedule and cancel; verify timezone handling, offline renderer with available publisher, unavailable scheduler, overdue reconfirmation and correct in-flight cancellation status.

### FR-20 — Manual approval | MVP

Manual approval is the default. Approve the exact storyboard before manual generation, and the exact final video with its governing quality report and required warning acknowledgements before publication. An authorized publisher separately confirms destination, material metadata and publication intent. Preserve approval history; apply the invalidation matrix in §5.2. Historical versions require fresh review and explicit publisher confirmation. A solo workspace owner may perform both roles.

**AT-20:** Reject an unapproved, stale or critical-QA version; verify exact warnings, destination-only reconfirmation, rename neutrality, historical approval and no automatic replacement of a scheduled version.

### FR-21 — Autopilot | V1

Disabled by default. Owner explicitly configures allowed/excluded topics, audience, language/voice, theme, format, frequency, destinations and workload/usage limits. A bounded active rule authorizes research, planning, generation and publishing only within those limits. Critical quality/factual/rights issues, unavailable providers, revoked permissions, quota exhaustion and overdue holds require human attention. Display rules, run history, upcoming actions and reasons for holds. Pause/disable and platform kill switches stop future authorized submissions, not already irreversible external effects. Automation cannot expand its own permissions or spending.

**AT-21:** An eligible run completes within its rule; invalid topics, missing rights, failed QA, revoked rules and exhausted quotas hold safely; disabling prevents new submissions.

### FR-22 — Team collaboration | V1

Provide invitations, shared projects, Content DNA, brand assets, comments, revision requests, reviews and activity history. Use role and grant rules in §5.4. Invitations require acceptance and current inviter authority. Ownership transfer requires explicit acceptance; concurrent editing must preserve changes without requiring real-time co-editing.

**AT-22:** Test role/action/target restrictions, invite expiry, cross-workspace access, self-promotion prevention, accepted ownership transfer and revoked queued publishing authority.

### FR-23 — Social analytics | V1

Import supported views, reach, likes, comments, shares, saves, watch time, retention, engagement and follower/subscriber growth from authorized accounts. Filter and compare by time, platform, video, format, topic or series. Display source, metric definition and freshness. Distinguish zero from unavailable/stale data; do not silently combine unlike metrics. Avoid duplicate observations and stop future sync after disconnect.

**AT-23:** Real imported metrics match the post, account and observation period; repeated sync does not double count; unsupported metrics show unavailable.

### FR-24 — Performance intelligence | V1

Use actual authorized metrics to recommend topics, hooks, duration, frequency and future plans. Explain evidence, observation period and sample limitations; distinguish correlation from causation. Users may accept, reject or refine suggestions and optionally update Content DNA. Recommendations do not guarantee engagement or grant new publishing authority.

**AT-24:** Recommendations reference real available data, qualify insufficient evidence and convert accepted advice into planning input rather than an unauthorized publication.

### FR-25 — Reliability, versions and budget | MVP foundation; expanded V1

Persist jobs, actual progress, typed results, attempts, checkpoints, cancellation/retry, versions and usage. Users can return after closing the browser. Recover interrupted work from verified compatible artifacts and prevent duplicate generation, provider calls and publication. Distinguish quota reservations from authorization to send an external request; uncertain consumption remains reserved until reconciled. Show blocked reasons and remaining usage evidence without claiming an estimated allowance is guaranteed. Enforce concurrency, quota and no-paid-fallback policy. The SDD/DBD/API define durable idempotency, worker fencing, provider operation and usage identifiers, typed job mappings and recovery transitions.

**AT-25:** Restart interrupted work, return correct job-specific results, reject stale worker updates, deduplicate concurrent and late replay requests, safely handle uncertain charges and quota exhaustion, and make no unauthorized paid calls.

## 5. Product policies and business rules

These rules apply consistently to all features. They incorporate the requested Codex review decisions and replace the provisional policies in V2.0 §12.3. The four requested policies (draft export, historical approval, identical repost blocking and overdue confirmation) are adopted as requirements on the owner’s instruction to apply the review. Other retained policies are unchanged; final document sign-off remains pending.

### 5.1 Review and release policies

| Policy | Decision |
|---|---|
| Draft export | Authorized users may download technically valid unapproved videos; download is not approval. |
| Historical video | A current authorized reviewer freshly approves the explicitly selected older video using its governing QA; the publisher separately confirms the old version, destination and metadata. |
| Identical repost | Block in MVP; no override flag. An intentional repost feature would need a separate approved future requirement. |
| Overdue publication | Never catch up silently. Choose Publish now, a new future time, or cancel. |
| Private media | Short-lived signed access; revoke new issuance immediately, existing links expire naturally. Use an authorization proxy when strict revocation of subsequent requests is needed. Already downloaded bytes cannot be recalled. |
| Workspace ownership | Exactly one active owner; transfer only after target acceptance and current authority validation. |
| Public sharing | Not required for MVP or V1; separate scope approval needed. |
| Music and branding | No music, custom captions or logo uploads required in MVP; V1 enhancements follow FR-12/13. |

### 5.2 Approval invalidation

Approval concerns three distinct decisions: **storyboard approval** (creative inputs for generation), **final-video approval** (exact rendered version and governing QA), and **publication confirmation** (exact approved version, destination, material metadata and execution intent). Keep history; invalidate current eligibility, not historical evidence. Apply the following matrix to the affected draft/video/post, not unrelated projects or independently approved publications.

| Change | Storyboard approval | Final-video approval / current eligibility | Publication confirmation / pending schedule |
|---|---|---|---|
| Narration, visual content, scene order, voice, duration, ratio, theme, rendered caption or audio settings | New approval required | Affected current video must be regenerated and freshly approved; older version remains immutable | Hold affected pending publication; reconfirm exact eligible version; no silent swap |
| Material factual correction, source or rights change affecting the approved content | Reapprove affected storyboard | Reassess governing QA/rights; fresh approval if evidence or content changes | Hold until required checks and confirmation pass |
| Changed governing QA report identity or hash on the same video | Unchanged unless creative input changes | Fresh approval of current report and warnings | Hold and reconfirm |
| Social destination, caption/title/description, hashtags, privacy or other material platform metadata only | Unchanged | Unchanged if still valid for the intended platform; recheck compatibility/rights and new QA if required | Fresh confirmation required for changed destination/metadata; revalidate dedupe and authorization |
| Publication time/timezone change affecting the intended instant | Unchanged | Unchanged | Explicit reschedule confirmation; revalidate at execution |
| Project rename, folder/label, internal notes, browsing preferences or other non-rendered organizational change | Unchanged | Unchanged | No hold; if a field is explicitly used as rendered or published text, classify that effective change under the appropriate row above |
| Account/grant/connection/rule revocation | Preserve creative approval history; block unauthorized action | Preserve history; enforce current reviewer/actor eligibility as applicable | Block new unauthorized submission; reconcile any armed attempt |

Future held schedules may resume only with explicit reconfirmation; overdue ones follow §5.1. A new draft or completed job never silently replaces an approved asset. Historical reaffirmation cannot bypass quality, rights, authority or deduplication. Final approval must acknowledge exact noncritical warning IDs of the governing report; critical or unknown required checks cannot be overridden. The SDD/DBD/API own version and guard implementation details.

### 5.3 Publication and external effects

Before each irreversible external mutation, recheck current account, membership/grant, project/version approval, connection and applicable automation-rule authority. Revocations and submissions must conflict on shared authorization state. Cancellation is guaranteed only before the durable submission boundary; afterward show stop requested, uncertain outcome or confirmed effect as appropriate. Stop future steps where possible and reconcile a lost response before retry. Do not label an uploaded container as a published post, promise removal of remote posts, or retry blindly. Use persistent destination/content deduplication, attempt history and durable request identity even after response-cache expiry. Provider quota reservation alone never grants permission to submit twice. Internal accounting tracks free units as well as any explicitly authorized monetary spend; unknown consumption remains held until reconciled.

### 5.4 Roles and ownership

MVP has a personal workspace owner and separate platform operations; team roles are V1. Default deny. Approving and publishing are distinct capabilities; solo owner can do both. No user can self-promote or delegate authority beyond their permissions.

| Action | Owner | Admin | Editor | Reviewer | Viewer |
|---|---|---|---|---|---|
| View | Yes | Yes | Yes | Yes | Yes |
| Create/edit/generate | Yes | Yes | Yes | No | No |
| Comment/request revision | Yes | Yes | Yes | Yes | No |
| Approve storyboard/video | Yes | Yes | No | Yes | No |
| Publish/schedule | Yes | With grant | With grant | With grant | No |
| Manage connections/settings | Yes | Yes | No | No | No |
| Invite/change lower roles | Yes | Restricted | No | No | No |
| Assign admins or publishing grants | Yes | No | No | No | No |
| Transfer ownership/approve expense/delete workspace | Yes | No | No | No | No |

Admin may manage editor/reviewer/viewer only, not owner or peer admin, and cannot grant publishing. Viewer downgrade clears any publishing grant; revocation blocks new queued actions. Invitations cannot assign owner and must revalidate inviter authority on acceptance. Ownership transfer requires recent authentication, expiring request, active target acceptance and atomic reassignment; former owner becomes admin without publishing grant. Owner cannot leave or demote themselves without successful transfer or authorized workspace deletion. Operators have separate least-privilege access; exceptional support access must be scoped and audited.

## 6. Visual design and screens

### 6.1 Design identity

**Sage Cinema** is the selected application aesthetic: professional editing studio, humanized, minimal, subtly playful and unisex. Prefer real video previews, purposeful layout and motion, readable typography, restrained corners, consistent icons and clear focus. Avoid generic AI mascots, sparkle overload, glassmorphism, excessive gradients, fake testimonials and metrics. Geist or DM Sans are font candidates; final type, contrast and semantic state tokens are approved in Stitch.

| Token | Hex |
|---|---|
| Studio canvas | `#1C1F1D` |
| Editor panels | `#292E2A` |
| Primary sage accent | `#A9BCA3` |
| Creative peach accent | `#E6C5AE` |
| Paper / light text | `#F2F1EB` |
| Muted neutral | `#818981` |

Video styling is independent of the dark application shell: the default editorial theme uses off-white backgrounds, readable dark text, restrained colors, vector illustrations, short text and caption-safe areas. Adapt for the intended ratio and social overlay constraints. Use licensed fonts and verify Devanagari rendering before Hindi release.

### 6.2 Screen inventory

| Screens | Release | Primary use |
|---|---|---|
| Landing, login, invite/access, verification/recovery | MVP | Understand product and gain approved access |
| Onboarding, settings | MVP | Workspace identity, saved voice/format defaults and timezone |
| Overview, My Videos | MVP | Create, find, manage and resume projects |
| Idea, basic brainstorming | MVP | Enter brief and preferences |
| Storyboard editor | MVP | Review scenes, edit narration/visual intent, manage conflicts, approve |
| Generation progress | MVP | Observe real progress, cancel, retry or recover |
| Preview, review and publish | MVP | Play versions, download, QA, approve and confirm publication |
| Calendar, integrations | MVP | Instagram connection, schedules, holds and outcomes |
| Operator console | MVP | Access approval, quotas, health and redacted diagnostics, pause/reconcile |
| AI Strategist, Content DNA, originality | V1 | Personalized strategy and history |
| Content Series, batch management | V1 | Plan and produce multiple videos |
| Brand Kit, Media Library | V1 | Customize identity and manage verified assets |
| Team, approvals/activity | V1 | Invite, manage authority, comment and review |
| Analytics, Autopilot | V1 | Measure content and manage bounded automation |

Every released screen needs responsive desktop/mobile layouts and applicable empty, loading, error, disabled, permission, conflict and confirmation states. Avoid controls that suggest unavailable functionality. An editing-studio appearance does not imply a full manual timeline editor.

### 6.3 Design approval gate

Codex uses Google Stitch MCP in a dedicated OpenFlow design project, if connected; owner reviews and approves previews and variants in batches. **MVP frontend implementation requires approved MVP screens, reusable design tokens and consistent MVP engineering contracts. It does not require all V1 screens to be approved first.** Each V1 feature requires its own approved designs and corresponding contracts before implementation. Begin with landing and dashboard identity, then the core creation journey and other MVP screens. Record approved designs in [DESIGN.md](DESIGN.md). Preview appearance is not proof of working backend or actual animation. Do not modify other projects.

## 7. Technical baseline and non-functional requirements

The technical choices below establish compatibility with the existing prototype; detailed algorithms, database schemas, indexes, transactions, request/response examples and OpenAPI are specified in the SDD, DBD and API specification, not duplicated here.

| Area | Baseline |
|---|---|
| Web | Next.js, React, TypeScript, Node.js, Tailwind CSS, shadcn/ui |
| Identity and persistence | Better Auth, MongoDB Atlas, Zod validation |
| Application interfaces | Versioned REST APIs (auth library contract for identity), documented OpenAPI; stable pagination, validation, error codes, idempotency and concurrency handling |
| AI | Gemini for structured storyboards and intelligence; Tavily/research and Gemini embeddings candidates subject to verification |
| Narration / timing | Gemini TTS primary; ElevenLabs optional; separate alignment adapter (Windows System.Speech currently prototype only) |
| Visual / media | Remotion, React, SVG, CSS, Lucide, FFmpeg/FFprobe; rights-verified media, Pexels candidate |
| Workflows | Inngest orchestration; independent renderer initially local; independently available publication executor |
| Storage / hosting | Private object storage adapter, Backblaze B2 candidate; Vercel candidate for web; verify eligibility, card requirements, licensing and cost before adoption |
| Design / development | Stitch, Git/GitHub; CI lint, typecheck, tests and build |

The web app coordinates durable work; video rendering must not block web requests. Store editable creative storyboards separately from immutable resolved render specifications, media and QA. Maintain stable scene identities, measured speech timing, versioned component registry and shared validated contracts. The SDD freezes the canonical schema and execution protocol; DBD and API must use the same semantics, including typed jobs, proposal retrieval/apply/discard, governing QA, provider readiness and scheduler availability. Database transactions do not extend to external provider calls. No arbitrary executable code from AI. Exact model/voice identifiers come from verified repository configuration, not guesses or obsolete Azure policy.

### Non-functional requirements

Targets below are proposed internal validation goals, not measured SLAs. Calibrate against Phase 0 and approved infrastructure; record changes rather than silently relaxing them.

| ID | Requirement | Evidence |
|---|---|---|
| NFR-01 | Enforce workspace isolation, resource authorization and queued revocation | Negative permission and race tests |
| NFR-02 | Secure sessions, server-only secrets, encrypted social tokens, input validation, CSRF/XSS/SSRF protection, rate limits and safe uploads | Security tests and secret redaction |
| NFR-03 | Private-by-default data, rights verification, AI processing disclosure, export/deletion and retention | Privacy/rights review and deletion tests |
| NFR-04 | Durable autosave/jobs, checkpoints and no false success or duplicate side effects | Restart, interruption and reconciliation tests |
| NFR-05 | Responsive dashboard; target p95 indexed reads ≤500 ms and async acceptance ≤2 s excluding long provider/media processing | Representative load tests |
| NFR-06 | Actual persisted progress; no fabricated percentage; active updates target 2–5s with idle backoff | Refresh/offline/recovery tests |
| NFR-07 | Target duration ±5% and sampled key-event/caption onset error ≤200 ms, subject to Phase 0 and destination limits; no truncated speech | Annotated multi-scene audio/frame fixtures |
| NFR-08 | Correct codec, streams, dimensions, FPS and decodable media; visible layout checks | FFprobe, decode and actual playback |
| NFR-09 | Target WCAG 2.2 AA, keyboard, focus, contrast, reduced motion and responsive layout | Automated/manual accessibility review |
| NFR-10 | Zero unauthorized paid operations; bounded workload and accurate quota accounting | Concurrent reserve/replay/unknown-charge tests |
| NFR-11 | Healthy scheduler target due-intent claim within 60s; no guaranteed remote completion | Offline renderer, scheduler outage and lateness tests |
| NFR-12 | Proposed RPO ≤24h and RTO ≤8h, subject to infrastructure; preserve deletion and external effect safeguards on restore | Backup/restore drill |
| NFR-13 | Redacted logs, correlation IDs, worker/provider/queue/usage/render/publication health | Operator checks and failure evidence |
| NFR-14 | Maintainable modular code, shared schemas, pinned dependencies and documented changes | CI, contract and migration tests |
| NFR-15 | Explicit availability and degraded states; local deployment is not 24/7 | Worker/scheduler/provider outage tests |

### Budget and deployment

Development spending target is ₹0 in API/cloud charges, excluding existing hardware, internet and electricity. Prefer eligible free and card-free services. No paid API, subscription, infrastructure, fallback or live paid test without explicit owner approval. Pause when allowances are exhausted; quota reservations are bookkeeping, not payment. Commercial rights, social permissions, storage delivery and hosting eligibility are separate verification gates; free access is not a guarantee of commercial or continuous operation. Local development is supported; reliable scheduled publishing requires an available independent executor. Public rollout needs approved hosting, privacy/security, rights, monitoring and tested recovery.

## 8. Delivery, testing and acceptance

### 8.1 Implementation baseline and milestones

Phase 0 Stages A–C are committed local prototypes. Stage C verified an 11.008-second narrated artifact with approved cached speech and Windows transcript alignment. Preserve the approved audio and render fixtures. [Project Status](../PROJECT_STATUS.md) records newer application implementation, evidence and remaining gates.

| Milestone | Exit criteria |
|---|---|
| Phase 0 D | Validated unseen-topic storyboard, reusable components and actual render without topic-specific code; occurrence-aware anchor fixtures |
| Phase 0 E | Full 60/90-second multi-scene videos, complete audio chunks, captions, resolved spec, quality report and artifact manifest |
| Phase 0 F | Diverse topics, scene reuse, interruption recovery, measured resources, timing tolerances and compatible alignment runtime feasibility |
| Documentation | Freeze PRD; reconcile SDD, DBD, API/OpenAPI and requirement traceability; update obsolete preliminary/provider references |
| Design | Approved MVP Stitch designs and states, then per-feature V1 design approval |
| Application | Secure dashboard, persistent projects, studio, media, job execution, reviews and Instagram publication/scheduling |
| Complete V1 | Remaining formats, intelligence, branding, collaboration, YouTube, analytics and Autopilot; release-specific tests |
| Public rollout | Separate launch approval after security, rights, social permissions, hosting/cost, operational and restore checks |

Documentation and visual exploration can progress while Phase 0 is verified. Do not claim a general-purpose renderer or expose a completed generation feature before D–F pass. Test actual output rather than replacing it with a mock.

### 8.2 Definition of done

MVP acceptance is the successful end-to-end flow in §3, using real persisted data, both English voices, both MVP durations, unseen topics, scene revisions and actual eligible Instagram publication/scheduling. Test private access, stale edits, quality checks, approved-versus-unapproved export, approval invalidation, cancellation/revocation, duplicate requests, quota exhaustion, interrupted workers and uncertain remote effects. If Instagram or reliable scheduling is blocked, label the deliverable creation preview. Complete V1 requires all applicable FR/AT and NFR checks, including English/Hindi × both ratios × three durations with appropriate voice fixtures. Use unit, integration, API contract, E2E, media, visual, concurrency, security, failure and recovery tests. Record real evidence, build/environment and artifact identity; no acceptance test is considered passed just because documented.

### 8.3 Document authority and change control

This PRD defines product scope, behavior, policies and acceptance. SDD defines architecture and execution; DBD defines fields, relationships, indexes and transactions; API/OpenAPI defines transport contracts; approved Stitch/DESIGN.md defines presentation. Maintain FR-01–25 traceability across those documents and tests. Resolve Codex P0/P1 engineering findings in their owning specifications before relevant contract freeze; no companion may silently add or remove features. Changes to scope, cost, or product policy require recorded owner approval. Do not commit/push or change source as part of PRD revision.

**Source and review note:** V2.1 is the current repository PRD. It preserves FR-01–25, AT-01–25 and NFR-01–15. SDD V5.0 and the database/API companions describe the engineering contracts. Product sign-off and implementation evidence follow the gates in §8.

## 9. Explicit non-goals

No cinematic generative video, AI avatars, voice cloning, paid image generation, billing/subscriptions/customer credits, videos over 90 seconds, TikTok, advanced manual timeline/layer editor, real-time collaborative editing, custom model training or mandatory GPU infrastructure. No default public media sharing or intentional duplicate-post bypass. No automatic paid fallback, unapproved vendor migration, microservices/Kubernetes or additional database/queue infrastructure without a justified separate decision. Advanced motion is original reusable component development, not a clone of Jitter or a required subscription.

---

End of OpenFlow PRD V2.1.
