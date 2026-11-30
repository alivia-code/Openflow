# OpenFlow project status

The official repository is [alivia-code/Openflow](https://github.com/alivia-code/Openflow). Development and milestone pushes go to `dev`. Stable `main` receives merges only after owner approval. OpenFlow commits use the repository-local Alivia identity in `AGENTS.md`.

## Current baseline

| Area | Status | Evidence and limits |
| --- | --- | --- |
| Phase 0 A | Working local prototype, committed in `2768a4e` | Silent editorial composition and local FFmpeg/FFprobe render workflow. Output `out/editorial-test.mp4` is ignored. |
| Phase 0 B | Working local prototype, committed in `8a4113a` | Approved cached Gemini Indian English samples, narration cache and quota guards. ElevenLabs is optional. Free-tier smoke evidence and listening approval leave commercial eligibility and full-length production tests open. |
| Phase 0 C | Working local prototype, committed in `2a0f308` | Windows speech recognizer aligns cached narration to captions and motion. FFprobe verified `runs/stage-c/editorial-narrated.mp4` at 11.008 s, 1080×1920, 30 FPS, H.264/AAC. Multi-scene accuracy, both MVP lengths and portable alignment still need evidence. |
| Product and engineering | PRD 2.1, SDD 5.0, database and API designs available | Markdown contracts define intended behavior. Executable contracts, provider eligibility and operating gates remain delivery work. |
| UI design | Stitch review set available | [Private Sage Cinema project](https://stitch.withgoogle.com/projects/5456145024897819954) has 24 MVP screen types in desktop and mobile. The shared palette and workflow guide implementation. Retain the owner’s approval evidence for each product screen or state before implementing it. |
| Private MVP | Development started | No production feature or deployment verified. See [Implementation plan](IMPLEMENTATION_PLAN.md) for module boundaries. |

## Module log

### M01 — Application Foundation

- **Status:** Implemented and locally validated on Windows with Node.js 26.13.1. Next.js App Router, strict TypeScript and Tailwind provide a localhost-only foundation shell and Sage Cinema tokens. The shell reuses bundled Inter as a fallback until the approved product fonts are loaded. `GET /api/v1/health` reports web-process liveness only.
- **Tests:** `npm test` passed 9/9. `npm run typecheck` and `npm run build` passed. Dev and production HTTP checks passed for the shell, all six palette values, the health envelope, unique request IDs, no caching and POST rejection. The client bundle contains no provider configuration references by name. Generated output and `.env.local` are ignored.
- **Regression:** Rendered and decoded `out/m01-editorial-regression.mp4` locally. FFprobe verified 10.000 s at 1080×1920, 30 FPS, H.264/AAC. No provider calls were made.
- **Bugs and blockers:** Disabled Next.js's automatic `AGENTS.md` edits and verified the corrected dev startup. No open M01 blockers. M02 depends on approved identity screens, a local Mongo replica set and verification/recovery mail evidence.
- **Next:** Review M01 before starting M02. The dev shell can be opened with `npm run dev` at `http://127.0.0.1:3000`.

For each later module, add an entry with implementation status, commands and outcomes, outstanding bugs, blockers and next steps. Keep deferred work in [Backlog](BACKLOG.md).
