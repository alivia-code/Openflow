import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {dirname, join, resolve} from 'node:path';
import {subprocessEnv} from '../infrastructure/subprocess-env.mjs';
import {phraseMatches, speechTokens as tokens} from '../shared/speech-phrases.mjs';

const require = createRequire(import.meta.url);
const remotion = join(dirname(require.resolve('@remotion/cli/package.json')), 'remotion-cli.js');

// Feed the desktop recognizer its native 16 kHz timebase before reading word ranges.
const recognize = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$culture = [System.Globalization.CultureInfo]::GetCultureInfo('en-US')
$recognizer = [System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)
try {
  $grammar = [System.Speech.Recognition.GrammarBuilder]::new($env:OPENFLOW_ALIGNMENT_TEXT)
  $recognizer.LoadGrammar([System.Speech.Recognition.Grammar]::new($grammar))
  $recognizer.SetInputToWaveFile($env:OPENFLOW_ALIGNMENT_WAV)
  $result = $recognizer.Recognize([TimeSpan]::FromSeconds(15))
  if ($null -eq $result) { throw 'No transcript match was recognized.' }
  $words = foreach ($word in $result.Words) {
    $audio = $result.GetAudioForWordRange($word, $word)
    @{
      text = $word.LexicalForm
      startSeconds = $audio.AudioPosition.TotalSeconds
      endSeconds = ($audio.AudioPosition + $audio.Duration).TotalSeconds
      confidence = $word.Confidence
    }
  }
  @{confidence = $result.Confidence; words = @($words)} | ConvertTo-Json -Depth 4 -Compress
} finally {
  $recognizer.Dispose()
}
`;

export function validateAlignment(alignment, transcript, durationSeconds) {
  const expected = tokens(transcript);
  const {words, confidence} = alignment;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isFinite(confidence) ||
      confidence < 0.5 || !Array.isArray(words) || words.length !== expected.length || !words.length) {
    throw new Error('The local recognizer could not reliably align the complete transcript.');
  }
  for (const [index, word] of words.entries()) {
    const {text, startSeconds, endSeconds} = word;
    if (tokens(text).join(' ') !== expected[index] || !Number.isFinite(startSeconds) ||
        !Number.isFinite(endSeconds) || startSeconds < 0 || endSeconds <= startSeconds ||
        endSeconds > durationSeconds || (index > 0 && startSeconds < words[index - 1].startSeconds)) {
      throw new Error(`Local word timing did not validate at word ${index + 1}.`);
    }
  }
  return alignment;
}

export function alignSpeech(wav, transcript, recognitionWav) {
  const env = subprocessEnv();
  const run = (tool, args) => execFileSync(process.execPath, [remotion, tool, ...args], {
    encoding: 'utf8', windowsHide: true, timeout: 30000, env,
  });
  const durationSeconds = Number(run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav,
  ]).trim());
  run('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-ar', '16000', '-ac', '1',
    '-c:a', 'pcm_s16le', recognitionWav]);
  const result = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', recognize], {
    encoding: 'utf8', windowsHide: true, timeout: 30000,
    env: {...env, OPENFLOW_ALIGNMENT_TEXT: tokens(transcript).join(' '),
      OPENFLOW_ALIGNMENT_WAV: resolve(recognitionWav)},
  });
  return {durationSeconds, ...validateAlignment(JSON.parse(result), transcript, durationSeconds)};
}

/** @param {number} [occurrence] */
export function findAnchor(words, phrase, occurrence) {
  const matches = phraseMatches(words.map(word => tokens(word.text).join(' ')), phrase);
  if (occurrence === undefined) {
    if (matches.length !== 1) throw new Error(`Expected one narration anchor for "${phrase}".`);
    return words[matches[0]].startSeconds;
  }
  if (!Number.isSafeInteger(occurrence) || occurrence < 1 || occurrence > matches.length) {
    throw new Error(`Narration anchor occurrence ${occurrence} was not found.`);
  }
  return words[matches[occurrence - 1]].startSeconds;
}

export function buildCaptions(words, phrases) {
  let offset = 0;
  const captions = phrases.map((text) => {
    const expected = tokens(text);
    const spoken = words.slice(offset, offset + expected.length);
    if (!expected.length || spoken.length !== expected.length ||
        !expected.every((word, index) => tokens(spoken[index].text).join(' ') === word)) {
      throw new Error(`Caption does not match the aligned transcript: ${text}`);
    }
    offset += expected.length;
    return {text, startSeconds: spoken[0].startSeconds, endSeconds: spoken.at(-1).endSeconds};
  });
  if (offset !== words.length) throw new Error('Captions do not cover the full narrated transcript.');
  return captions.map((caption, index) => ({...caption,
    endSeconds: Math.min(caption.endSeconds, captions[index + 1]?.startSeconds ?? Infinity)}));
}

export function resolveSceneFrames(startMs, durationMs, captions, cueSeconds, cueDurationMs, fps) {
  const frameAt = (ms) => Math.ceil(ms * fps / 1000);
  const firstFrame = frameAt(startMs);
  const durationFrames = frameAt(startMs + durationMs) - firstFrame;
  const relativeFrame = (ms) => frameAt(startMs + ms) - firstFrame;
  const cueMs = Math.ceil(cueSeconds * 1000);
  const cueFrame = relativeFrame(cueMs);
  if (cueFrame < 0 || cueFrame >= durationFrames) throw new Error('A speech cue falls outside the scene.');
  const captionFrames = captions.map(({text, startSeconds, endSeconds}) => {
    const from = relativeFrame(Math.ceil(startSeconds * 1000));
    const to = relativeFrame(Math.ceil(endSeconds * 1000));
    if (from < 0 || to > durationFrames || to <= from) throw new Error('A caption has no valid scene frame range.');
    return {text, from, to};
  });
  return {durationFrames, cueFrame, cueDurationFrames: relativeFrame(cueMs + cueDurationMs) - cueFrame, captions: captionFrames};
}
