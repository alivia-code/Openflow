import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';

async function check(label, url, headers, matches) {
  try {
    const response = await fetch(url, {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`${label} failed (HTTP ${response.status}).`);
      return false;
    }
    if (!matches(await response.json())) {
      console.error(`${label} did not match the expected metadata.`);
      return false;
    }
    console.log(`${label} verified.`);
    return true;
  } catch {
    console.error(`${label} check failed. Check network access and the local configuration.`);
    return false;
  }
}

async function main() {
  let config;
  try {
    config = parseEnv(readFileSync(new URL('../.env.local', import.meta.url), 'utf8'));
  } catch {
    console.error('Could not load OpenFlow .env.local.');
    return 1;
  }

  const checks = [];
  const elevenKey = config.ELEVENLABS_API_KEY;
  const geminiKey = config.GEMINI_API_KEY;
  const modelId = config.ELEVENLABS_MODEL_ID;

  if (elevenKey) {
    const headers = {'xi-api-key': elevenKey};
    const base = 'https://api.elevenlabs.io/v1';
    checks.push(check('ElevenLabs Multilingual v2', `${base}/models`, headers,
      (models) => modelId === 'eleven_multilingual_v2' && Array.isArray(models) &&
        models.some((model) => model?.model_id === modelId && model.can_do_text_to_speech)));

    const voices = [
      {name: 'Viraj', id: config.ELEVENLABS_VIRAJ_VOICE_ID, namePattern: /\bViraj\b/i},
      {name: 'Monica', id: config.ELEVENLABS_MONICA_VOICE_ID, namePattern: /\bMonica\b/i},
    ];
    for (const {name, id, namePattern} of voices) {
      if (!id || !/^[a-z0-9]+$/i.test(id)) {
        console.error(`ElevenLabs ${name} has a missing or invalid voice ID.`);
        checks.push(false);
        continue;
      }
      checks.push(check(`ElevenLabs ${name}`, `${base}/voices/${id}`, headers,
        (voice) => voice?.voice_id === id && typeof voice.name === 'string' && namePattern.test(voice.name)));
    }
  } else {
    console.error('ElevenLabs checks require ELEVENLABS_API_KEY in .env.local.');
    checks.push(false);
  }

  if (geminiKey) {
    checks.push(check('Gemini model listing',
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
      {'x-goog-api-key': geminiKey}, (body) => Array.isArray(body?.models) && body.models.length > 0));
  } else {
    console.error('Gemini checks require GEMINI_API_KEY in .env.local.');
    checks.push(false);
  }

  return (await Promise.all(checks)).every(Boolean) ? 0 : 1;
}

process.exitCode = await main();
