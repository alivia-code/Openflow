# OpenFlow

- Keep project work inside this repository. Use `docs/PRD.md` and `docs/TECHNICAL_ARCHITECTURE.md` for requirements.
- The current milestone is Phase 0, Stage B. Keep rendering and artifacts local. Limit provider access to approved free-tier checks and narration samples. Leave dashboard work for later milestones.
- Put Remotion compositions under `remotion/`. Keep animation frame-driven and load render assets locally.
- Use `npm ci` to install the locked dependencies. On Windows PowerShell, use `npm.cmd` if script execution is restricted.
- Run `npm run typecheck` and `npm run render` after changing the composition. Use `npm run ffprobe -- out/editorial-test.mp4` to inspect the export and `npm run ffmpeg -- -v error -xerror -i out/editorial-test.mp4 -c:v rawvideo -c:a pcm_s16le -f null -` to check decoding.
- Keep generated media, caches, and credentials out of Git.
- Use `npm run narration:samples` to verify the approved Gemini WAVs. ElevenLabs is optional via `-- --elevenlabs` or `-- --premade` for George and Sarah. Preserve `runs/stage-b/listening-review/` and `runs/narration-cache/` for local audio reuse. See `docs/NARRATION.md` for the approved Gemini settings.
