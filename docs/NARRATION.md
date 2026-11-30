# OpenFlow narration

Phase 0 Stage B selected **Gemini TTS** as the primary provider after the user approved both Indian English samples. ElevenLabs remains an optional alternative. The comparison used the same transcript, two requests per provider, 276 ElevenLabs Free-plan credits and 591 Gemini Free-tier tokens. The workspace had ElevenLabs overages disabled and the OpenFlow Gemini project had billing disabled.

| Setting | Approved value |
| --- | --- |
| Gemini model | `gemini-3.8-flash-tts` |
| Indian English male | `en-in-advisor-1` |
| Indian English female | `en-in-advisor-2` |
| Speech style | Natural Indian English educational narration. Speak clearly at a conversational pace, about 140 to 160 words per minute. |
| Output | WAV, 24 kHz mono PCM |
| Request | One speaker, verbatim transcript, `store: false` |

The reviewed WAVs and shared script are in `runs/stage-b/listening-review/`. The male clip is 10.14 seconds and the female clip is 10.60 seconds. Both WAVs are pinned by SHA-256 in the narration module. Keep the local files to reproduce later stages without synthesis. `npm run narration:samples` validates these cached files by default. A new Gemini request requires verified Free-tier access, a character budget, and a cache miss.

The optional ElevenLabs adapter uses Eleven Multilingual v2. The comparison used George and Sarah because the requested Viraj and Monica IDs were unavailable to the OpenFlow key. ElevenLabs can return word timing with synthesis. The approved Gemini WAVs use local transcript alignment in Stage C.

## Stage C synchronized test

Run `npm run render:narrated` from the repository root. The test uses the approved female WAV. The installed Windows English desktop recognizer aligns the known transcript to a 16 kHz analysis copy and returns word ranges. The render plays the original 24 kHz WAV. Alignment rejects transcript mismatches, low overall confidence, and ranges outside the audio duration.

Five caption cues use the first and last measured words of their phrases. The chart and takeaway use named phrases from the same alignment. The Remotion composition converts these timings to its 30 FPS timeline. Outputs are `runs/stage-c/alignment.json` and `runs/stage-c/editorial-narrated.mp4`. The Stage A silent composition is still available through `npm run render`.
