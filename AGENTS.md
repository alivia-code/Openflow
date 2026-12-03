# OpenFlow

- Keep project work inside this repository. Use the PRD, System Design, Database Design and API Specification under `docs/` for requirements.
- Continuous project tracking is mandatory. Before finishing each change or verification pass, update the relevant existing entry in `PROJECT_STATUS.md` with implementation status, decisions, tests run and their outcomes, blockers and evidence. Distinguish prototypes, uncommitted work, completed milestones and production verification.
- Check `IMPLEMENTATION_PLAN.md` for pending work, owners, dependencies and acceptance criteria. Update it when those change. Use `BACKLOG.md` for deferred work, preserving item IDs and updating or closing the existing entry. Link to the owning entry instead of copying status, tasks or test results into multiple documents.
- Run `npm test`, `npm run typecheck` and `npm run build` to validate the web foundation. Record checks that fail or do not run. Keep Phase 0 alignment, rendering and artifacts local, and reuse the approved Stage B audio.
- Put Remotion compositions under `remotion/`. Keep animation frame-driven and load render assets locally.
- Use `npm ci` to install the locked dependencies. On Windows PowerShell, use `npm.cmd` if script execution is restricted.
- Run `npm run typecheck` and `npm run render` after changing the composition. Use `npm run ffprobe -- out/editorial-test.mp4` to inspect the export and `npm run ffmpeg -- -v error -xerror -i out/editorial-test.mp4 '-c:v' rawvideo '-c:a' pcm_s16le -f null -` to check decoding in PowerShell.
- Keep generated media, caches, and credentials out of Git.
- The official Git remote is `origin` at `https://github.com/alivia-code/Openflow.git`. Use `dev` for development and commit and push each completed, tested feature or milestone with its tracking updates to `origin/dev`. Keep `main` stable and merge into it only after the owner explicitly approves. Do not push development commits directly to `main`.
- Use the repository-local Git identity `Alivia <326835185+alivia-code@users.noreply.github.com>`. Verify both the effective author and committer before creating a commit. Keep global Git settings and published history intact.
- Inspect and fetch `origin` before syncing. Review staged files and outgoing commits for credentials and generated artifacts before pushing. Use normal pushes and report conflicts or rejected pushes. Obtain explicit approval before any published history rewrite or force-push.
- Use `npm run narration:samples` to verify the approved Gemini WAVs. ElevenLabs is optional via `-- --elevenlabs` or `-- --premade` for George and Sarah. Preserve `runs/stage-b/listening-review/` and `runs/narration-cache/` for local audio reuse. See `docs/NARRATION.md` for the approved Gemini settings.
- Run `npm run render:narrated` for the Stage C test. It needs the approved cached WAV and the installed Windows English desktop recognizer.
