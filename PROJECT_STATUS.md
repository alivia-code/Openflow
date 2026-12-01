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

## Module log

### M02 — Database and API foundation

- **Status:** Implemented and locally verified for the `dev` milestone. Internal project create/read/update checks approved account, active workspace and membership, and write role. Transactional authority markers serialize writes with revocation. BSON validation accepts null deletion markers and validates nested quota caps. The public health endpoint remains independent of the database. Shared API helpers enforce status references on 202 and the documented enum error format.
- **QA fixes:** Migration preflight checks stored documents against the expected BSON validators before any writes. It refuses capped collections and unexpected TTL indexes, including drift on previously migrated targets. Apply repeats these checks before recording success.
- **Current evidence:** On Windows with Node.js 26.13.1, 18 unit/regression tests, nine MongoDB Community 8.0.38 integration scenarios, app-wide type checking and the production build passed. New regressions cover invalid legacy records, capped collections, TTL drift and unchanged scene copies. The earlier production HTTP smoke returned 200 for home and liveness, and 404 for the prototype, each former media URL and protected workspace/project routes.
- **Local setup:** `npm run test:db` uses `OPENFLOW_TEST_MONGOD` and disposable data under `.cache`. Configure the intended replica set in ignored `.env.local` using `MONGODB_URI` and an explicit `MONGODB_DB`. Run `npm run db:migrate -- --database <name>` for a read-only plan. Apply deliberately with `--apply` and, for an existing database, `--backup-reference <verified-backup-id>`. Pause competing writers during apply. The migration verifies six domain collections and 14 indexes, with a separate version/checksum journal. Remote connections require verified TLS.
- **Next gate:** Better Auth sessions and workspace HTTP authorization remain M02 work. Protected APIs stay internal. M04 supplies journaled deletion admission before delete operations can be exposed.

For each later module, add an entry with implementation status, commands and outcomes, outstanding bugs, blockers and next steps. Keep deferred work in [Backlog](BACKLOG.md).
