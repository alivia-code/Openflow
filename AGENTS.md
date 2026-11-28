# OpenFlow

- Keep project work inside this repository. Use `docs/PRD.md` and `docs/TECHNICAL_ARCHITECTURE.md` for requirements.
- The current milestone is Phase 0, Stage A. Keep the renderer local and avoid dashboard work, external APIs, and paid services.
- Put Remotion compositions under `remotion/`. Keep animation frame-driven and load render assets locally.
- Use `npm ci` to install the locked dependencies. On Windows PowerShell, use `npm.cmd` if script execution is restricted.
- Run `npm run typecheck` and `npm run render` after changing the composition. Use `npm run ffprobe -- out/editorial-test.mp4` to inspect the export and `npm run ffmpeg -- -v error -xerror -i out/editorial-test.mp4 -c:v rawvideo -c:a pcm_s16le -f null -` to check decoding.
- Keep generated media, caches, and credentials out of Git.
