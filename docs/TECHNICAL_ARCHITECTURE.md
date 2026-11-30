# \# OPENFLOW

# \## Preliminary Technical System Architecture — V0.2

# 

# | Document information | Details |

# |---|---|

# | Product | OpenFlow |

# | Related specification | PRD V1.2 |

# | Architecture version | V0.2 |

# | Status | Historical Phase 0 reference. Current contracts are [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) V5.0 and [PRD.md](PRD.md) V2.1. |

# | Current milestone | Phase 0 — Technical Proof of Concept |

# | Architecture approach | Modular monolith |

# | Development strategy | Free-first, quality-focused |

# | Initial expenditure target | ₹0 |

# | Budget authorization | Explicit approval before spending |

# 

# \---

# 

# \# 1. Executive Overview

# 

# OpenFlow is an AI-powered content production platform designed to transform user ideas into professional educational motion-graphics videos.

# 

# The system combines AI intelligence, structured storyboards, programmatic animation, natural narration, synchronized captions and automated video rendering.

# 

# Unlike generative cinematic video platforms, OpenFlow will not depend on expensive AI-generated footage for its primary video production workflow.

# 

# Instead:

# 

# \- Gemini determines what the video explains.

# \- The storyboard defines what each scene communicates.

# \- The narration provider generates the spoken explanation.

# \- The synchronization engine determines when visual events occur.

# \- Remotion produces animated visual compositions.

# \- FFmpeg handles media processing and validation.

# \- OpenFlow coordinates these components into one production workflow.

# 

# The complete platform will eventually support content planning, collaboration, social media publishing, automation and analytics.

# 

# The initial engineering objective is to validate the core video production engine before building the surrounding SaaS application.

# 

# \# 2. Architecture Objectives

# 

# The technical architecture must support:

# 

# \- High-quality educational video generation.

# \- Reusable and configurable animation components.

# \- AI-generated structured production instructions.

# \- Accurate narration and animation synchronization.

# \- Indian English male and female narration.

# \- Future English and Hindi language support.

# \- Scene-level editing and regeneration.

# \- Predictable video layouts.

# \- Recoverable production workflows.

# \- Replaceable external service integrations.

# \- Minimal initial infrastructure requirements.

# \- Protection against unauthorized expenses.

# 

# The architecture must remain simple enough for phased development while supporting the complete agreed PRD.

# 

# \# 3. System Blueprint

# 

# OpenFlow is organized into six logical layers.

# 

# \## Layer 1 — Presentation

# 

# The user-facing Next.js application.

# 

# Responsibilities:

# 

# \- Authentication interface.

# \- Creator dashboard.

# \- Video creation workspace.

# \- Storyboard review.

# \- Video preview and editing.

# \- Content Series.

# \- Content calendar.

# \- Analytics and settings.

# 

# \## Layer 2 — Application

# 

# The server-side application and authorization layer.

# 

# Responsibilities:

# 

# \- Validate requests.

# \- Manage users and workspaces.

# \- Enforce permissions.

# \- Manage projects and versions.

# \- Coordinate production requests.

# \- Handle publishing approvals.

# 

# Technologies: Next.js, Node.js, TypeScript, Better Auth and Zod.

# 

# \## Layer 3 — Content Intelligence

# 

# The AI planning and research layer.

# 

# Responsibilities:

# 

# \- Brainstorming.

# \- Research.

# \- Scriptwriting.

# \- Storyboard generation.

# \- Conversational editing.

# \- Content DNA.

# \- Originality detection.

# \- Content Series planning.

# \- Performance intelligence.

# 

# Technologies: Gemini, Gemini Embeddings and Tavily.

# 

# \## Layer 4 — Video Production Engine

# 

# The core technical system responsible for producing completed videos.

# 

# Responsibilities:

# 

# \- Narration generation.

# \- Visual asset preparation.

# \- Speech timing normalization.

# \- Animation synchronization.

# \- Caption generation.

# \- Scene composition.

# \- Rendering.

# \- Media encoding.

# \- Quality validation.

# 

# Technologies: Azure Speech or ElevenLabs, Remotion, SVG, Lucide, Pexels and FFmpeg.

# 

# \## Layer 5 — Data and Workflow Management

# 

# Responsible for application persistence, media storage and durable workflow execution.

# 

# Technologies:

# 

# \- MongoDB Atlas for structured application data.

# \- Backblaze B2 for persistent media.

# \- Local filesystem for temporary production artifacts.

# \- Inngest for orchestration, retries and scheduling.

# 

# \## Layer 6 — Distribution and Intelligence

# 

# Responsible for publishing generated videos and collecting performance information.

# 

# Technologies:

# 

# \- Official Instagram APIs.

# \- YouTube Data and Analytics APIs.

# \- Gemini for performance recommendations.

# 

# Phase 0 implements the minimum required portions of Layers 3 and 4 using local workflow execution and local storage.

# 

# \# 4. High-Level Architecture Diagram

# 

# ```mermaid

# flowchart TD

# &#x20;   USER\[Creator] --> UI\[Next.js Creator Studio]

# &#x20;   UI --> API\[Application API]

# 

# &#x20;   AUTH\[Better Auth] --> API

# &#x20;   API --> DB\[(MongoDB Atlas)]

# &#x20;   API --> JOB\[Inngest Workflow Orchestrator]

# 

# &#x20;   subgraph ENGINE\[Core Video Production Engine]

# &#x20;       AI\[Gemini Intelligence]

# &#x20;       RESEARCH\[Tavily Research]

# &#x20;       SB\[Validated Storyboard]

# &#x20;       TTS\[Narration Provider]

# &#x20;       ASSETS\[Visual Asset Manager]

# &#x20;       SYNC\[Synchronization Engine]

# &#x20;       SPEC\[Resolved Render Specification]

# &#x20;       RENDER\[Remotion Renderer]

# &#x20;       MEDIA\[FFmpeg Processing]

# &#x20;       QA\[Quality Validation]

# 

# &#x20;       RESEARCH --> AI

# &#x20;       AI --> SB

# &#x20;       SB --> TTS

# &#x20;       SB --> ASSETS

# &#x20;       TTS --> SYNC

# &#x20;       ASSETS --> SYNC

# &#x20;       SYNC --> SPEC

# &#x20;       SPEC --> RENDER

# &#x20;       RENDER --> MEDIA

# &#x20;       MEDIA --> QA

# &#x20;   end

# 

# &#x20;   JOB --> AI

# &#x20;   JOB --> RESEARCH

# &#x20;   QA --> STORAGE\[(Local Storage / Backblaze B2)]

# &#x20;   STORAGE --> PREVIEW\[Video Preview and Approval]

# &#x20;   PREVIEW --> PUBLISH\[Publishing Engine]

# &#x20;   PUBLISH --> IG\[Instagram]

# &#x20;   PUBLISH --> YT\[YouTube]

# &#x20;   IG --> ANALYTICS\[Analytics]

# &#x20;   YT --> ANALYTICS

# &#x20;   ANALYTICS --> AI

# 

# &#x20;   CLI\[Phase 0 Local CLI] --> AI

# ```

# 

# The local command-line entry point allows Phase 0 to test the production engine without implementing the dashboard, authentication or cloud workflow infrastructure.

# 

# \# 5. Technology Stack

# 

# \## 5.1 Phase 0 — Required Technologies

# 

# | Responsibility | Technology |

# |---|---|

# | Runtime | Node.js |

# | Programming language | TypeScript |

# | AI intelligence | Google Gemini Flash |

# | Schema validation | Zod |

# | Narration | Gemini TTS (primary) |

# | Alternative narration | ElevenLabs |

# | Animation | Remotion |

# | Vector illustrations | SVG |

# | Icons | Lucide |

# | Media processing | FFmpeg |

# | Media inspection | FFprobe |

# | Storage | Local filesystem |

# | Version control | Git |

# 

# Tavily and Pexels may be introduced during Phase 0 when relevant to the selected test topics.

# 

# \## 5.2 Application Technologies — Later Phases

# 

# | Responsibility | Technology |

# |---|---|

# | Web application | Next.js |

# | Styling | Tailwind CSS |

# | UI components | shadcn/ui |

# | Authentication | Better Auth |

# | Database | MongoDB Atlas |

# | Persistent media | Backblaze B2 |

# | Workflow orchestration | Inngest |

# | Web hosting | Vercel |

# | Hosted rendering | Vercel Sandbox or approved worker |

# | Research | Tavily |

# | Semantic similarity | Gemini Embeddings |

# | Stock media | Pexels |

# | Social publishing | Official Instagram and YouTube APIs |

# 

# Cloudflare R2, BullMQ, Redis and paid cinematic AI providers are not required.

# 

# All provider availability, package compatibility, free allowances and applicable licenses must be verified during implementation.

# 

# \# 6. Core Video Production Pipeline

# 

# \## 6.1 Pipeline Overview

# 

# The production engine accepts a topic and generation preferences and returns a completed MP4 along with the artifacts necessary for inspection, recovery and future revisions.

# 

# Input:

# 

# \- Educational topic or creative brief.

# \- Target audience.

# \- Narration language.

# \- Selected voice.

# \- Target duration.

# \- Aspect ratio.

# \- Editorial theme.

# 

# Output:

# 

# \- Validated storyboard.

# \- Generated narration.

# \- Speech timing data.

# \- Prepared visual assets.

# \- Resolved render specification.

# \- Completed MP4.

# \- Quality report.

# \- Production manifest.

# 

# \## 6.2 Production Flowchart

# 

# ```mermaid

# flowchart TD

# &#x20;   A\[Enter Topic and Preferences] --> B\[Research and Plan]

# &#x20;   B --> C\[Gemini Generates Storyboard]

# &#x20;   C --> D{Schema Valid?}

# 

# &#x20;   D -->|No| E\[Bounded Correction Attempt]

# &#x20;   E --> C

# &#x20;   D -->|Yes| F\[Review Storyboard]

# &#x20;   F --> G{Approved?}

# &#x20;   G -->|Revise| C

# &#x20;   G -->|Yes| H\[Prepare Production Assets]

# 

# &#x20;   H --> I\[Generate Narration]

# &#x20;   H --> J\[Prepare Visual Assets]

# 

# &#x20;   I --> K\[Normalize Speech Timings]

# &#x20;   K --> L\[Resolve Animation Anchors]

# &#x20;   J --> L

# 

# &#x20;   L --> M\[Build Render Specification]

# &#x20;   M --> N\[Remotion Rendering]

# &#x20;   N --> O\[FFmpeg and Technical Validation]

# 

# &#x20;   O --> P{Quality Checks Pass?}

# &#x20;   P -->|No| Q\[Identify Failure or Request Review]

# &#x20;   P -->|Yes| R\[Save Completed MP4]

# 

# &#x20;   R --> S\[Preview and Review]

# &#x20;   S --> T{Revision Required?}

# &#x20;   T -->|Yes| U\[Update Affected Scenes]

# &#x20;   U --> H

# &#x20;   T -->|No| V\[Approve Final Version]

# 

# &#x20;   V --> W\[Download or Publish]

# ```

# 

# Phase 0 ends at local video review and export.

# 

# The publishing stages are introduced during MVP application development.

# 

# \## 6.3 Pipeline Stage Contracts

# 

# | Stage | Input | Output |

# |---|---|---|

# | Research | Topic and audience | Retrieved references |

# | Storyboard | Brief and references | Structured storyboard |

# | Validation | Storyboard | Validated creative plan |

# | Narration | Scene narration and voice | Audio and speech timing |

# | Asset preparation | Visual instructions | Resolved visual assets |

# | Synchronization | Storyboard and speech timing | Timed animation events and captions |

# | Render preparation | Assets and synchronized events | Render specification |

# | Rendering | Render specification | Rendered MP4 |

# | Quality validation | Video and production metadata | Quality report |

# | Storage | Approved output artifacts | Saved media references |

# 

# Each stage must have clearly identifiable inputs and outputs.

# 

# \# 7. Module Responsibilities

# 

# \## 7.1 AI Orchestration Module

# 

# Gemini acts as the primary intelligence provider.

# 

# Responsibilities:

# 

# \- Understand user instructions.

# \- Generate narration.

# \- Divide content into logical scenes.

# \- Select supported animation components.

# \- Define visual elements.

# \- Associate visual actions with narration anchors.

# \- Suggest on-screen text.

# \- Process conversational revisions.

# 

# Gemini shall generate structured data rather than arbitrary executable code.

# 

# The exact model ID must be verified before implementation.

# 

# \## 7.2 Research Module

# 

# Tavily retrieves relevant educational information.

# 

# Responsibilities:

# 

# \- Search relevant sources.

# \- Retrieve supporting information.

# \- Supply reference material to Gemini.

# \- Associate important factual claims with sources.

# \- Flag unsupported or conflicting information.

# 

# Retrieved web content must be treated as untrusted data.

# 

# References must not be fabricated.

# 

# \## 7.3 Storyboard Module

# 

# The storyboard is the central creative contract between Gemini and the video production engine.

# 

# Responsibilities:

# 

# \- Define storyboard schemas.

# \- Validate scene instructions.

# \- Enforce supported component types.

# \- Validate animation actions.

# \- Maintain stable scene identifiers.

# \- Support revisions and versioning.

# 

# A storyboard describes creative intent, not final frame positions.

# 

# \## 7.4 Narration Module

# 

# Responsibilities:

# 

# \- List available voices.

# \- Generate narration audio.

# \- Retrieve speech timing information.

# \- Measure actual audio duration.

# \- Normalize provider-specific timing formats.

# \- Preserve consistent voice identity.

# 

# Initial candidates are Azure Speech and ElevenLabs.

# 

# \## 7.5 Visual Asset Module

# 

# Responsibilities:

# 

# \- Select and prepare vector illustrations.

# \- Resolve Lucide icons.

# \- Configure diagram components.

# \- Retrieve appropriate stock assets.

# \- Validate external asset references.

# \- Handle missing assets.

# 

# User-uploaded media is introduced during application development.

# 

# \## 7.6 Synchronization Module

# 

# Responsibilities:

# 

# \- Resolve narration anchors.

# \- Calculate animation start times.

# \- Calculate animation durations.

# \- Generate caption segments.

# \- Determine scene duration.

# \- Convert timing into frame positions.

# \- Produce resolved rendering instructions.

# 

# \## 7.7 Rendering Module

# 

# Responsibilities:

# 

# \- Load validated render specifications.

# \- Compose animated scenes.

# \- Apply the editorial design system.

# \- Render through Remotion.

# \- Encode the completed video.

# \- Report rendering progress.

# \- Preserve completed outputs.

# 

# \## 7.8 Quality Validation Module

# 

# Responsibilities:

# 

# \- Inspect generated media.

# \- Detect missing audio or visual assets.

# \- Validate video dimensions and duration.

# \- Check animation boundaries.

# \- Check caption timing.

# \- Identify layout and readability concerns.

# \- Produce a structured quality report.

# 

# \## 7.9 Workflow Module

# 

# Responsibilities:

# 

# \- Execute production stages in order.

# \- Track stage progress.

# \- Preserve successful artifacts.

# \- Retry recoverable failures.

# \- Resume interrupted processing.

# \- Enforce budget restrictions.

# 

# Initially implemented locally.

# 

# Inngest is introduced during application development.

# 

# \# 8. Storyboard and Rendering Data Contracts

# 

# \## 8.1 Why Two Separate Contracts Are Required

# 

# OpenFlow uses two different data structures.

# 

# Storyboard:

# 

# Describes what the video should communicate.

# 

# Render specification:

# 

# Describes exactly how and when the video is rendered.

# 

# This separation is necessary because Gemini cannot reliably know the actual narration duration before speech has been generated.

# 

# \## 8.2 Storyboard Structure

# 

# | Field | Purpose |

# |---|---|

# | schemaVersion | Schema compatibility |

# | projectId | Unique project identifier |

# | title | Video title |

# | topic | Educational subject |

# | language | Narration language |

# | targetDurationSec | Requested video duration |

# | aspectRatio | Output composition |

# | voiceId | Selected narrator |

# | visualTheme | Editorial design configuration |

# | scenes | Ordered creative scene definitions |

# | sources | Supporting references |

# 

# \## 8.3 Scene Structure

# 

# | Field | Purpose |

# |---|---|

# | sceneId | Stable scene identifier |

# | narration | Spoken text |

# | estimatedDurationSec | Initial duration estimate |

# | componentType | Supported animation component |

# | headline | Short optional heading |

# | visualElements | Visual objects and properties |

# | animationEvents | Planned visual actions |

# | layout | Scene composition |

# | assetReferences | Required visual assets |

# | sourceReferences | Supporting factual references |

# 

# \## 8.4 Example Storyboard Scene

# 

# ```json

# {

# &#x20; "sceneId": "scene-01",

# &#x20; "componentType": "DiagramScene",

# &#x20; "headline": "Energy from sunlight",

# &#x20; "narration": "Sunlight reaches the solar panel.",

# &#x20; "estimatedDurationSec": 4,

# &#x20; "visualElements": \[

# &#x20;   {

# &#x20;     "id": "sun",

# &#x20;     "type": "icon",

# &#x20;     "icon": "sun"

# &#x20;   },

# &#x20;   {

# &#x20;     "id": "panel",

# &#x20;     "type": "diagram",

# &#x20;     "diagram": "solar-panel"

# &#x20;   },

# &#x20;   {

# &#x20;     "id": "rays",

# &#x20;     "type": "connector",

# &#x20;     "from": "sun",

# &#x20;     "to": "panel"

# &#x20;   }

# &#x20; ],

# &#x20; "animationEvents": \[

# &#x20;   {

# &#x20;     "targetId": "rays",

# &#x20;     "action": "reveal",

# &#x20;     "anchor": {

# &#x20;       "phrase": "Sunlight reaches",

# &#x20;       "occurrence": 1

# &#x20;     },

# &#x20;     "durationMs": 800

# &#x20;   }

# &#x20; ]

# }

# ```

# 

# This is an illustrative schema fragment, not the finalized production contract.

# 

# \## 8.5 Render Specification

# 

# The synchronization engine converts the storyboard into a resolved render specification.

# 

# The render specification includes:

# 

# \- Actual narration duration.

# \- Resolved audio file references.

# \- Scene start and end frames.

# \- Resolved animation start and end frames.

# \- Caption timing.

# \- Prepared asset references.

# \- Resolution and frame rate.

# \- Visual design tokens.

# \- Rendering configuration.

# 

# Example of a resolved animation event:

# 

# ```json

# {

# &#x20; "targetId": "rays",

# &#x20; "action": "reveal",

# &#x20; "startFrame": 12,

# &#x20; "durationFrames": 24

# }

# ```

# 

# These sample values illustrate timing conversion at 30 FPS. Actual frame positions are calculated from narration timestamps.

# 

# \## 8.6 Validation Rules

# 

# \- Scene IDs must be unique.

# \- Every scene must contain valid narration.

# \- Component types must exist in the animation registry.

# \- Visual object references must resolve.

# \- Animation actions must be supported.

# \- Narration anchors must resolve to actual spoken content.

# \- Scene layouts must satisfy component-specific constraints.

# \- All referenced assets must exist before rendering.

# \- Rendered events must remain within valid scene boundaries.

# \- Arbitrary executable AI-generated code must not be accepted.

# 

# \# 9. Narration and Synchronization Architecture

# 

# \## 9.1 Narration Requirements

# 

# The MVP must support:

# 

# \- Indian English male narration.

# \- Indian English female narration.

# \- Consistent voice identity.

# \- Natural pronunciation.

# \- Clear educational delivery.

# \- Suitable speech timing information.

# 

# Hindi voice support is required for complete V1.

# 

# \## 9.2 Provider Evaluation

# 

# Azure Speech and ElevenLabs will be evaluated using identical narration samples.

# 

# Evaluation criteria:

# 

# \- Naturalness.

# \- Indian English pronunciation.

# \- Hindi pronunciation.

# \- Voice consistency.

# \- Timing accuracy.

# \- Available free allowance.

# \- Payment verification requirements.

# \- Commercial usage rights.

# 

# The final narration provider will be selected after actual testing.

# 

# \## 9.3 Synchronization Flow

# 

# ```mermaid

# flowchart LR

# &#x20;   A\[Scene Narration] --> B\[Text-to-Speech]

# &#x20;   B --> C\[Audio File]

# &#x20;   B --> D\[Speech Timing Data]

# &#x20;   D --> E\[Normalize Timings]

# &#x20;   F\[Storyboard Animation Anchors] --> G\[Anchor Resolver]

# &#x20;   E --> G

# &#x20;   G --> H\[Animation Timeline]

# &#x20;   E --> I\[Caption Timeline]

# &#x20;   C --> J\[Render Specification]

# &#x20;   H --> J

# &#x20;   I --> J

# &#x20;   J --> K\[Remotion]

# ```

# 

# \## 9.4 Synchronization Algorithm

# 

# 1\. Generate narration.

# 2\. Retrieve word or phrase timing information.

# 3\. Normalize timings into milliseconds.

# 4\. Match animation anchors to narration positions.

# 5\. Calculate animation start and end times.

# 6\. Generate caption segments.

# 7\. Calculate actual scene boundaries.

# 8\. Convert timestamps to frame positions.

# 9\. Validate all resolved events.

# 10\. Construct the final render specification.

# 

# Repeated phrases must use stable positions or occurrence identifiers to avoid matching the wrong spoken phrase.

# 

# Unresolved anchors must be corrected or flagged rather than silently assigned arbitrary timestamps.

# 

# \## 9.5 Duration Management

# 

# The storyboard initially contains estimated scene durations.

# 

# Actual video duration is calculated using narration audio, scene transitions and necessary visual timing.

# 

# If narration does not fit the requested duration:

# 

# \- Revise the script.

# \- Adjust supported speech speed within natural limits.

# \- Regenerate affected narration when necessary.

# \- Recalculate dependent animation timings.

# 

# Speech must not be unnaturally stretched merely to satisfy the target duration.

# 

# Acceptable duration and synchronization tolerances will be established during Phase 0.

# 

# \# 10. Animation Engine Architecture

# 

# \## 10.1 Rendering Strategy

# 

# Remotion renders React-based compositions from validated production data.

# 

# Gemini selects and configures existing components.

# 

# It does not generate new executable React code for every video.

# 

# The animation engine is organized into:

# 

# \- Design tokens.

# \- Layout components.

# \- Visual primitives.

# \- Animation primitives.

# \- Scene components.

# \- Caption components.

# \- Final video composition.

# 

# \## 10.2 Animation Component Registry

# 

# | Component | Responsibility |

# |---|---|

# | TypographyScene | Headlines, concepts and statistics |

# | IconSequence | Sequential visual explanations |

# | ProcessFlow | Connected process steps |

# | ComparisonScene | Visual comparison |

# | TimelineScene | Chronological events |

# | ChartScene | Numeric data and trends |

# | DiagramScene | Structured visual relationships |

# | ImageScene | Stock or uploaded media presentation |

# 

# Components must support configurable properties and reusable visual elements.

# 

# Not every conceivable scientific diagram will be available initially. Unsupported requests must produce controlled fallbacks or require review.

# 

# \## 10.3 Animation Actions

# 

# The initial animation vocabulary includes:

# 

# \- Reveal.

# \- Fade.

# \- Slide.

# \- Scale.

# \- Highlight.

# \- Draw arrow.

# \- Draw line.

# \- Move object.

# \- Reveal label.

# \- Animate chart value.

# \- Scene transition.

# 

# All actions must be validated against supported component capabilities.

# 

# \## 10.4 Editorial Visual Design

# 

# Primary visual direction: Minimal editorial motion graphics.

# 

# Design system requirements:

# 

# \- Light neutral backgrounds.

# \- Dark readable typography.

# \- Restrained accent colors.

# \- Consistent icons and vector illustrations.

# \- One primary idea per scene.

# \- Clear visual hierarchy.

# \- Generous spacing.

# \- Short on-screen text.

# \- Separate caption-safe areas.

# \- Purposeful animations.

# \- Clean transitions.

# 

# Typography:

# 

# \- Inter for English.

# \- Noto Sans Devanagari for Hindi.

# 

# One polished editorial theme is required initially.

# 

# Additional visual styles may be considered after the core system produces reliable results.

# 

# \## 10.5 Output Specifications

# 

# MVP:

# 

# \- 1080 × 1920 pixels.

# \- Vertical 9:16.

# \- 60 or 90-second duration.

# \- 30 FPS.

# \- MP4 container.

# \- H.264 video.

# \- AAC audio.

# 

# Complete V1 adds:

# 

# \- Landscape 1920 × 1080.

# \- 30-second videos.

# \- Hindi narration and captions.

# 

# The engine should accommodate aspect-ratio-specific layouts without requiring a new production pipeline.

# 

# \# 11. External Provider Interfaces

# 

# External services should be isolated behind simple TypeScript interfaces.

# 

# \## AI Provider

# 

# Operations:

# 

# \- Generate storyboard.

# \- Revise storyboard.

# \- Generate structured content.

# \- Evaluate content quality.

# 

# \## Narration Provider

# 

# Operations:

# 

# \- List voices.

# \- Generate narration.

# \- Return audio metadata.

# \- Return normalized speech timing.

# 

# \## Research Provider

# 

# Operations:

# 

# \- Search educational topics.

# \- Return retrieved sources.

# 

# \## Storage Provider

# 

# Operations:

# 

# \- Save asset.

# \- Retrieve asset.

# \- Delete asset.

# \- Generate authorized access reference.

# 

# \## Rendering Provider

# 

# Operations:

# 

# \- Validate render configuration.

# \- Start rendering.

# \- Report progress.

# \- Return completed video information.

# 

# The initial renderer executes locally.

# 

# Provider interfaces must remain lightweight. Do not introduce elaborate abstraction frameworks without a demonstrated need.

# 

# \# 12. Data and Storage Architecture

# 

# \## 12.1 Phase 0

# 

# All production artifacts are stored locally.

# 

# A database and cloud storage account are not prerequisites for the initial experiment.

# 

# Each production run maintains an isolated output directory containing:

# 

# \- Original request.

# \- Validated storyboard.

# \- Narration audio.

# \- Speech timing data.

# \- Prepared visual assets.

# \- Render specification.

# \- Completed video.

# \- Quality report.

# \- Run manifest.

# 

# \## 12.2 Complete Application

# 

# | Data | Storage |

# |---|---|

# | User accounts and workspaces | MongoDB Atlas |

# | Creator preferences | MongoDB Atlas |

# | Storyboards and projects | MongoDB Atlas |

# | Generation status | MongoDB Atlas |

# | Approvals and schedules | MongoDB Atlas |

# | Content Series and analytics | MongoDB Atlas |

# | Final MP4 videos | Backblaze B2 |

# | Narration audio | Backblaze B2 |

# | Persistent visual assets | Backblaze B2 |

# | Temporary rendering files | Local filesystem or render worker |

# 

# \## 12.3 Storage Requirements

# 

# \- Private media access.

# \- Temporary signed URLs.

# \- Protected credentials.

# \- Workspace-level authorization.

# \- Storage and bandwidth safeguards.

# \- Removal of unnecessary temporary assets.

# \- Replaceable S3-compatible storage adapter.

# 

# Backblaze B2 account eligibility and signed URL compatibility with Instagram publishing must be verified.

# 

# Do not introduce payment information or paid resources without authorization.

# 

# \# 13. Scene-Level Editing and Regeneration

# 

# When a user revises a scene, OpenFlow should identify which assets and dependencies are affected.

# 

# Example:

# 

# A user requests a narration change in scene three.

# 

# The system should:

# 

# 1\. Create a revised storyboard version.

# 2\. Identify scene three as affected.

# 3\. Regenerate its narration.

# 4\. Retrieve updated speech timings.

# 5\. Recalculate its animation events.

# 6\. Update subsequent scene offsets if required.

# 7\. Preserve unaffected narration and visual assets.

# 8\. Render the revised composition.

# 9\. Save a new video version.

# 

# The entire MP4 may need to be rendered again.

# 

# However, this must not unnecessarily repeat successful external AI operations.

# 

# A completed video version must remain recoverable.

# 

# \# 14. Workflow Orchestration and Failure Recovery

# 

# \## 14.1 Workflow States

# 

# Each production stage may be:

# 

# \- Pending.

# \- Running.

# \- Completed.

# \- Failed.

# \- Blocked.

# \- Cancelled.

# 

# A local manifest tracks production progress during Phase 0.

# 

# Inngest will provide durable workflow execution in later phases.

# 

# \## 14.2 Recovery Flowchart

# 

# ```mermaid

# flowchart TD

# &#x20;   A\[Execute Production Stage] --> B{Successful?}

# 

# &#x20;   B -->|Yes| C\[Persist Artifact]

# &#x20;   C --> D\[Mark Stage Completed]

# &#x20;   D --> E\[Execute Next Stage]

# 

# &#x20;   B -->|No| F\[Classify Failure]

# &#x20;   F --> G{Quota or Budget Issue?}

# 

# &#x20;   G -->|Yes| H\[Block Workflow]

# &#x20;   H --> I\[Report Limitation]

# 

# &#x20;   G -->|No| J{Recoverable Failure?}

# &#x20;   J -->|Yes| K{Retry Limit Available?}

# &#x20;   K -->|Yes| A

# &#x20;   K -->|No| L\[Mark Failed]

# &#x20;   J -->|No| L

# 

# &#x20;   L --> M\[Preserve Completed Artifacts]

# &#x20;   M --> N\[Manual Correction or Resume]

# ```

# 

# \## 14.3 Error Categories

# 

# \- Invalid AI output.

# \- Unsupported storyboard component.

# \- Missing visual asset.

# \- Narration failure.

# \- Missing speech timing information.

# \- Unresolved animation anchor.

# \- Rendering failure.

# \- Invalid output media.

# \- Provider quota exhaustion.

# \- Unauthorized paid operation.

# 

# Retries must be bounded.

# 

# Automatic recovery must not bypass free-tier or budget restrictions.

# 

# \# 15. Quality Validation Architecture

# 

# \## 15.1 Deterministic Validation

# 

# Use application validators and FFprobe to inspect:

# 

# \- Video file existence.

# \- Media decoding.

# \- Resolution.

# \- Frame rate.

# \- Video codec.

# \- Audio track.

# \- Audio duration.

# \- Video duration.

# \- Caption timing.

# \- Scene boundaries.

# \- Required assets.

# \- Animation event boundaries.

# 

# \## 15.2 Visual Quality Review

# 

# Review representative rendered frames and completed videos for:

# 

# \- Visual relevance.

# \- Educational clarity.

# \- Narration naturalness.

# \- Animation synchronization.

# \- Caption readability.

# \- Layout consistency.

# \- Text or object overlap.

# \- Appropriate visual density.

# \- Smooth transitions.

# \- Consistent editorial styling.

# 

# Gemini-assisted visual assessment may supplement these checks.

# 

# Human evaluation remains necessary during prototype validation.

# 

# \## 15.3 Unacceptable Output

# 

# The prototype must not be considered successful if it produces:

# 

# \- Static slides without meaningful animation.

# \- Random stock footage behind narration.

# \- Broken or misleading diagrams.

# \- Unreadable captions.

# \- Incorrectly synchronized visual events.

# \- Excessive text or clutter.

# \- Unnatural narration.

# \- Videos that require manual source-code changes for each topic.

# 

# \# 16. Proposed Repository Structure

# 

# ```text

# OpenFlow/

# │

# ├── docs/

# │   ├── PRD.md

# │   └── TECHNICAL\_ARCHITECTURE.md

# │

# ├── src/

# │   ├── ai/

# │   ├── research/

# │   ├── storyboard/

# │   ├── narration/

# │   ├── assets/

# │   ├── sync/

# │   ├── render/

# │   ├── validation/

# │   ├── storage/

# │   └── pipeline/

# │

# ├── remotion/

# │   ├── components/

# │   ├── scenes/

# │   ├── compositions/

# │   └── themes/

# │

# ├── tests/

# ├── runs/

# │

# ├── AGENTS.md

# ├── .env.example

# ├── .gitignore

# ├── package.json

# └── tsconfig.json

# ```

# 

# Directory structure is proposed and may be adjusted when implementation begins.

# 

# Generated media, private credentials and temporary artifacts must be excluded from Git.

# 

# \# 17. Security and Budget Safeguards

# 

# \- Store secrets in environment variables.

# \- Keep provider credentials out of logs and artifacts.

# \- Validate AI-generated structured data.

# \- Treat retrieved research content as untrusted.

# \- Restrict animation actions to supported components.

# \- Prevent arbitrary AI-generated code execution.

# \- Validate media references and uploads.

# \- Cache successful external API results.

# \- Restrict excessive generation loops.

# \- Track provider usage.

# \- Pause operations when free limits are exhausted.

# \- Prevent automatic paid-provider fallback.

# \- Require explicit approval before spending.

# 

# Free-tier services must not automatically be assumed suitable for confidential customer information or commercial use.

# 

# Licensing and data-handling requirements must be checked before public deployment.

# 

# \# 18. Phase 0 Implementation Plan

# 

# \## Stage A — Environment and Renderer

# 

# Tasks:

# 

# \- Verify Node.js, npm and Git.

# \- Check available RAM and disk space.

# \- Set up TypeScript.

# \- Install Remotion.

# \- Verify FFmpeg and FFprobe.

# \- Build a short editorial test composition.

# \- Render a local MP4.

# 

# Completion condition:

# 

# A valid animated MP4 renders and plays correctly.

# 

# No AI API is required for this stage.

# 

# \## Stage B — Narration Evaluation

# 

# Tasks:

# 

# \- Verify approved free API access.

# \- Generate Indian English male narration.

# \- Generate Indian English female narration.

# \- Compare Gemini TTS and ElevenLabs. The approved Gemini model, voice IDs, and delivery settings are recorded in [NARRATION.md](NARRATION.md).

# \- Retrieve speech timing information.

# \- Normalize narration metadata.

# 

# Completion condition:

# 

# Usable narration and reliable speech timing are available.

# 

# \## Stage C — Synchronization

# 

# Tasks:

# 

# \- Map narration anchors to timestamps.

# \- Generate synchronized captions.

# \- Connect animation events to speech timings.

# \- Render a narrated animated scene.

# 

# Completion condition:

# 

# Visual events and captions correctly follow the narration.

# 

# \## Stage D — AI Storyboard Generation

# 

# Tasks:

# 

# \- Configure Gemini API access.

# \- Implement the storyboard schema.

# \- Implement validation.

# \- Generate structured scenes from a topic.

# \- Connect supported scenes to Remotion.

# 

# Completion condition:

# 

# A previously unseen topic produces a renderable storyboard without scene-specific source-code changes.

# 

# \## Stage E — Complete Production Pipeline

# 

# Tasks:

# 

# \- Connect production modules.

# \- Generate a complete 60-second video.

# \- Save intermediate artifacts.

# \- Validate the completed MP4.

# \- Test a 90-second video.

# 

# Completion condition:

# 

# A complete video is generated from a topic and selected narrator through one production command.

# 

# \## Stage F — Quality and Reliability

# 

# Tasks:

# 

# \- Generate videos on multiple unseen topics.

# \- Compare animation quality.

# \- Test scene-level revisions.

# \- Test provider failures.

# \- Test invalid storyboard output.

# \- Test recovery from interrupted generation.

# \- Measure rendering duration.

# \- Measure CPU, memory and disk usage.

# \- Record API consumption.

# 

# Completion condition:

# 

# The reusable production engine delivers acceptable output within approved spending limits.

# 

# \# 19. Proof-of-Concept Testing

# 

# \## Representative Topics

# 

# | Topic | Capability |

# |---|---|

# | How solar panels generate electricity | Scientific diagrams and process animation |

# | Why the sky appears blue | Concept explanation |

# | How compound interest works | Charts and numeric comparisons |

# | How blood circulates through the body | Sequential biological illustration |

# | Previously unseen educational topic | Engine generalization |

# 

# The final test topic must be selected without preparing a dedicated animation implementation in advance.

# 

# A manually coded demonstration is not sufficient evidence that the AI generation engine works.

# 

# \## Test Dimensions

# 

# \- Storyboard validity.

# \- Narration quality.

# \- Animation relevance.

# \- Speech synchronization.

# \- Caption accuracy.

# \- Visual consistency.

# \- Technical output validity.

# \- Render performance.

# \- Scene regeneration.

# \- Failure recovery.

# \- API consumption.

# 

# \# 20. Phase 0 Definition of Done

# 

# Phase 0 is complete when:

# 

# \- Gemini generates valid structured storyboards.

# \- Indian English male and female narration is available.

# \- Speech timing data is normalized successfully.

# \- Visual events follow relevant narration.

# \- Captions synchronize correctly.

# \- The same animation engine handles multiple educational topics.

# \- A complete 60-second vertical MP4 renders locally.

# \- A 90-second video renders successfully.

# \- Scene-level revisions preserve unaffected assets.

# \- Production errors are reported clearly.

# \- Local rendering performance is measured.

# \- API usage is documented.

# \- No unapproved expenses occur.

# \- Actual generated video quality receives human approval.

# 

# \# 21. Scope Boundaries

# 

# The following are intentionally outside Phase 0:

# 

# \- Authentication.

# \- Full creator dashboard.

# \- Public registration.

# \- MongoDB integration.

# \- Backblaze B2 integration.

# \- Inngest cloud workflows.

# \- Instagram publishing.

# \- YouTube publishing.

# \- Content Series.

# \- Team collaboration.

# \- Autopilot.

# \- Analytics.

# \- Production deployment.

# 

# These remain part of the approved PRD and will be implemented after technical validation.

# 

# \# 22. Outstanding Technical Decisions

# 

# The following require experimental evidence:

# 

# \- Exact Gemini model.

# \- Primary narration provider.

# \- Suitable Indian English voices.

# \- Free API eligibility.

# \- Narration timing accuracy.

# \- Required animation component complexity.

# \- Caption timing tolerance.

# \- Acceptable video duration tolerance.

# \- Local rendering performance.

# \- Media storage requirements.

# \- Future hosted rendering infrastructure.

# 

# \# 23. Next Architecture Milestone

# 

# After Phase 0, prepare the complete System Design Document using actual prototype results.

# 

# The final document will define:

# 

# \- Application module architecture.

# \- Database schemas and indexes.

# \- REST API contracts.

# \- Authentication and authorization.

# \- Workspace permissions.

# \- Persistent storage.

# \- Inngest workflow definitions.

# \- Rendering deployment.

# \- Instagram and YouTube integrations.

# \- Publishing and scheduling.

# \- Autopilot.

# \- Analytics.

# \- Operational safeguards.

# 

# The architecture must evolve from demonstrated capabilities rather than untested assumptions.

# 

# \---

# 

# \# Final Technical Direction

# 

# OpenFlow's core technical foundation is a validated storyboard-driven motion-graphics production engine.

# 

# Gemini provides intelligence, the narration provider supplies speech and timing data, the synchronization engine resolves animation and caption timings, and Remotion produces the finished video.

# 

# The immediate development milestone is a reusable, locally executed production pipeline capable of generating professional educational videos from previously unseen topics without unapproved expenses.

