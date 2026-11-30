# OpenFlow

- Keep project work inside this repository. Use the PRD, System Design, Database Design and API Specification under `docs/` for requirements.
- Use `IMPLEMENTATION_PLAN.md` for the active MVP module and `PROJECT_STATUS.md` for evidence. Run `npm test`, `npm run typecheck` and `npm run build` to validate the web foundation. Keep Phase 0 alignment, rendering and artifacts local, and reuse the approved Stage B audio.
- Put Remotion compositions under `remotion/`. Keep animation frame-driven and load render assets locally.
- Use `npm ci` to install the locked dependencies. On Windows PowerShell, use `npm.cmd` if script execution is restricted.
- Run `npm run typecheck` and `npm run render` after changing the composition. Use `npm run ffprobe -- out/editorial-test.mp4` to inspect the export and `npm run ffmpeg -- -v error -xerror -i out/editorial-test.mp4 '-c:v' rawvideo '-c:a' pcm_s16le -f null -` to check decoding in PowerShell.
- Keep generated media, caches, and credentials out of Git.
- The official Git remote is `origin` at `https://github.com/alivia-code/Openflow.git`. Inspect and fetch `origin` before syncing. Preserve remote history and use normal pushes only. Commit and push each completed, tested feature or milestone with its tracking updates. Review staged files and all outgoing commits for credentials and generated artifacts before pushing. Report a sync conflict or rejected push without force-pushing.
- Use `npm run narration:samples` to verify the approved Gemini WAVs. ElevenLabs is optional via `-- --elevenlabs` or `-- --premade` for George and Sarah. Preserve `runs/stage-b/listening-review/` and `runs/narration-cache/` for local audio reuse. See `docs/NARRATION.md` for the approved Gemini settings.
- Run `npm run render:narrated` for the Stage C test. It needs the approved cached WAV and the installed Windows English desktop recognizer.
