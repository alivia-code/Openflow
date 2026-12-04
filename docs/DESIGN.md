# OpenFlow design reference

The recorded Stitch reference is [OpenFlow — Cream Studio](https://stitch.withgoogle.com/projects/2921398121096687061). This document records the Sage Cinema interface as evidenced by the repository and existing browser captures. Stitch MCP required authentication during verification. The remote artboard inventory, screen IDs, and per-screen desktop and mobile approvals remain open under [DESIGN-01](../BACKLOG.md).

## Visual system

| Role | Existing value |
| --- | --- |
| Page background and dark-panel text | Cream `#F2F1EB` |
| Light surfaces | `#F9F8F3` |
| Text on light surfaces and dark preview canvas | Charcoal `#1C1F1D` |
| Dark preview panels | `#292E2A` |
| Primary and creative accents | Sage `#A9BCA3` and peach `#E6C5AE` |
| Muted elements and secondary text on light surfaces | `#818981` and `#4C5A50` |
| Headings, body text and compact metadata | Geist, DM Sans and Geist Mono |

The shared styles define visible keyboard focus, responsive layout, and light studio surfaces with darker media previews. The [PRD](PRD.md) owns accessibility and product requirements. Existing styles and font imports are in [globals.css](../src/app/globals.css) and [layout.tsx](../src/app/layout.tsx).

## Existing UI references

| Surface | Verified repository reference |
| --- | --- |
| Landing and example playback | [Landing route](../src/app/page.tsx). Existing captures show the cream hero, interactive four-step demonstration and narrated example control. |
| Access and onboarding | [Access form](../src/ui/access-form.tsx) and [studio forms](../src/ui/studio-forms.tsx). See the recorded local account journey in Project Status. |
| Studio, library, calendar and settings | [Studio route](../src/app/studio/%5B%5B...view%5D%5D/page.tsx). The captured dashboard shows its current project, counts and upcoming area. |
| Creation and review | Idea → Storyboard → Generate → Publish. See the [storyboard editor](../src/ui/storyboard-editor.tsx) and [generation and review panels](../src/ui/render-panel.tsx). Existing save, failure, conflict, progress and capability states appear where the application supports them. |

Existing desktop landing and dashboard captures were inspected in `runs/cinema-review/`. The captures are ignored local QA evidence. [Project Status](../PROJECT_STATUS.md#local-studio) records additional mobile, motion and media verification.

## Motion and media

The existing browser motion uses kinetic headings, a chart sequence, an aperture reveal, a scroll-driven workflow and press feedback. Preserve the reduced-motion and WebGL fallbacks. Narrated media starts paused and requires intentional Play. Browser motion evidence and generated-video timing evidence have separate acceptance checks in the [Implementation Plan](../IMPLEMENTATION_PLAN.md#website-motion).
