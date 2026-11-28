import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const primaryNarrationProvider = 'gemini';
export const geminiModel = 'gemini-3.8-flash-tts';
export const geminiStyle = 'Natural Indian English educational narration. Speak clearly at a conversational pace, about 140 to 160 words per minute.';
export const approvedScript = 'Imagine putting a hundred rupees into savings. Next year, you earn interest on your balance and on the interest you already earned. Over time, those small gains can add up.';
export const geminiVoices = {
  male: {id: 'en-in-advisor-1', sha256: 'a7ff70e6f2df2ec9473e761fc03930c8cfda7967281477fc91a38697b2b44761'},
  female: {id: 'en-in-advisor-2', sha256: '38d4d371dcc92a307acf0a8b2e9d7344e9fdd0e3a3875b1e0cc2402ad21a63db'},
};

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function validateWav(audio) {
  if (audio.length <= 44 || audio.toString('ascii', 0, 4) !== 'RIFF' ||
      audio.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Expected Gemini WAV audio.');
  }
  return audio;
}

export async function readApprovedGeminiAudio(voice, directory) {
  if (!Object.hasOwn(geminiVoices, voice)) throw new Error('Choose male or female narration.');
  const audio = validateWav(await readFile(join(directory, `gemini-indian-english-${voice}.wav`)));
  if (sha256(audio) !== geminiVoices[voice].sha256) {
    throw new Error('Cached WAV differs from the approved listening sample.');
  }
  return audio;
}

/** Prefer the reviewed WAV or a cache hit. Authorize at most one short Free-tier request on a cache miss. */
export async function generateGeminiNarration({voice, text, approvedDirectory, cacheDirectory, apiKey,
  freeTierVerified = false, characterBudget = 0, fetcher = fetch}) {
  if (!Object.hasOwn(geminiVoices, voice) || typeof text !== 'string' || !text.trim()) {
    throw new Error('An approved voice and a transcript are required.');
  }
  if (text === approvedScript && approvedDirectory) {
    return {audio: await readApprovedGeminiAudio(voice, approvedDirectory), source: 'approved-cache'};
  }
  const request = {
    model: geminiModel,
    store: false,
    input: [{type: 'user_input', content: [{type: 'text', text,
      annotations: [{type: 'speech_metadata', style: geminiStyle}]}]}],
    response_format: {type: 'audio'},
    generation_config: {speech_config: [{voice: geminiVoices[voice].id}]},
  };
  const directory = join(cacheDirectory, sha256(JSON.stringify(request)));
  const path = join(directory, 'audio.wav');
  try {
    return {audio: validateWav(await readFile(path)), source: 'cache'};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  if (!apiKey || freeTierVerified !== true || !Number.isSafeInteger(characterBudget) ||
      text.length > characterBudget || text.length > 300) {
    throw new Error('A cache miss requires verified Free-tier access and an explicit sample budget.');
  }
  await mkdir(cacheDirectory, {recursive: true});
  try {
    await mkdir(directory);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('An earlier Gemini request is pending or incomplete. Check its usage before retrying.');
    throw error;
  }
  let response;
  try {
    response = await fetcher('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {'x-goog-api-key': apiKey, 'content-type': 'application/json'},
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error('Gemini narration request failed. Check usage before retrying.');
  }
  if (!response.ok) throw new Error(`Gemini narration returned HTTP ${response.status}.`);
  const result = await response.json().catch(() => null);
  const clips = result?.steps?.filter(({type}) => type === 'model_output')
    .flatMap(({content}) => content ?? []);
  const audio = validateWav(Buffer.from(clips?.findLast(({type}) => type === 'audio')?.data ?? '', 'base64'));
  await writeFile(path, audio, {flag: 'wx'});
  return {audio, source: 'generated', usage: result.usage};
}
