import {createHash} from 'node:crypto';
import {mkdir, readFile, rename, rmdir, stat, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {inspectAudio} from './audio.mjs';

const baseUrl = 'https://api.elevenlabs.io/v1';
const modelId = 'eleven_multilingual_v2';
const outputFormat = 'mp3_44100_128';
const errorCodes = new Set([
  'invalid_api_key', 'missing_permissions', 'voice_not_found', 'voice_access_denied',
  'model_not_found', 'model_access_denied', 'quota_exceeded', 'rate_limit_exceeded',
  'paid_plan_required', 'feature_not_available', 'detected_unusual_activity',
]);

async function request(fetcher, apiKey, endpoint, body) {
  let response;
  try {
    response = await fetcher(`${baseUrl}/${endpoint}`, {
      method: body ? 'POST' : 'GET',
      headers: {'xi-api-key': apiKey, 'content-type': 'application/json'},
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(body ? 30_000 : 10_000),
      redirect: 'error',
    });
  } catch {
    throw new Error('ElevenLabs network request failed or timed out.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.detail?.status ?? data?.detail?.code;
    throw new Error(`ElevenLabs HTTP ${response.status}${errorCodes.has(code) ? ` (${code})` : ''}.`);
  }
  if (!data) throw new Error('ElevenLabs returned invalid JSON.');
  return {data, cost: response.headers.get('character-cost')};
}

export function normalizeSpeechTiming(alignment, durationSeconds) {
  const {characters, character_start_times_seconds: starts, character_end_times_seconds: ends} = alignment ?? {};
  if (!Array.isArray(characters) || !characters.length || !Array.isArray(starts) ||
      !Array.isArray(ends) || starts.length !== characters.length || ends.length !== characters.length) {
    throw new Error('Narration is missing character timing.');
  }
  const words = [];
  let word;
  const characterTimes = characters.map((text, index) => {
    const startSeconds = starts[index];
    const endSeconds = ends[index];
    if (typeof text !== 'string' || !text || !Number.isFinite(startSeconds) ||
        !Number.isFinite(endSeconds) || startSeconds < 0 || startSeconds > endSeconds ||
        (index > 0 && startSeconds < starts[index - 1]) || endSeconds > durationSeconds + 0.1) {
      throw new Error('Narration returned invalid character timing.');
    }
    if (/^\s+$/u.test(text)) {
      word = undefined;
    } else if (word) {
      word.text += text;
      word.endSeconds = Math.max(word.endSeconds, endSeconds);
    } else {
      word = {text, startSeconds, endSeconds};
      words.push(word);
    }
    return {text, startSeconds, endSeconds};
  });
  if (!words.length) throw new Error('Narration timing contains no words.');
  return {characters: characterTimes, words};
}

async function readCache(audioPath, metadataPath) {
  try {
    const metadata = JSON.parse(await readFile(metadataPath, 'utf8'));
    if (!(await stat(audioPath)).size || !metadata.audio?.durationSeconds || !metadata.timing?.words?.length) {
      throw new Error();
    }
    return metadata;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error('Narration cache is invalid. Check the saved audio before spending credits again.');
  }
}

async function freeQuota(fetcher, apiKey) {
  const {data} = await request(fetcher, apiKey, 'user/subscription');
  const isFree = data.tier === 'free' || (data.tier === 'trial' && data.status === 'free');
  const overagesDisabled = data.max_credit_limit_extension === 0 ||
    (data.max_credit_limit_extension == null && data.can_extend_character_limit === false &&
     data.allowed_to_extend_character_limit !== true);
  if (!isFree || !overagesDisabled || !Number.isSafeInteger(data.character_count) ||
      !Number.isSafeInteger(data.character_limit) || data.character_count < 0 ||
      data.character_limit < data.character_count) {
    throw new Error('Could not confirm a Free ElevenLabs plan with overages disabled and a valid quota.');
  }
  return data.character_limit - data.character_count;
}

function verifyVoice(data, voiceId, name) {
  const actualName = typeof data.name === 'string' ? data.name.toLowerCase().split(/[^\p{L}\p{N}]+/u) : [];
  const freeTiers = data.available_for_tiers;
  if (data.voice_id !== voiceId || !actualName.includes(name.toLowerCase())) {
    throw new Error('ElevenLabs returned a different voice identity.');
  }
  if (data.category === 'professional' || data.sharing?.original_voice_id ||
      data.sharing?.free_users_allowed === false || (data.sharing?.rate ?? 0) > 0 ||
      (freeTiers?.length && !freeTiers.some((tier) => ['free', 'trial'].includes(tier)))) {
    throw new Error('ElevenLabs voice is not eligible for verified free-tier synthesis.');
  }
}

/** Check availability once per batch and synthesize each eligible uncached request at most once. */
export async function generateNarrations({apiKey, requests, cacheDirectory, creditBudget, fetcher = fetch,
  probeAudio = inspectAudio}) {
  if (!Number.isSafeInteger(creditBudget) || creditBudget < 0) throw new Error('An explicit credit budget is required.');
  await mkdir(cacheDirectory, {recursive: true});
  const lock = join(cacheDirectory, '.generation-lock');
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Narration cache is locked by another or interrupted run.');
    throw error;
  }

  let remaining;
  let rate;
  let preflight;
  const verifiedVoices = new Set();
  const results = [];
  try {
    for (const {name, voiceId, text} of requests) {
      let estimate = 0;
      let charge = null;
      let creditStatus = 'none';
      try {
        if (!/^[a-z0-9]+$/i.test(voiceId ?? '') || typeof name !== 'string' || !name ||
            typeof text !== 'string' || !text.trim() || text.length > 10_000) {
          throw new Error('A voice name, voice ID, and between 1 and 10,000 characters are required.');
        }
        const key = createHash('sha256').update(JSON.stringify([modelId, outputFormat, voiceId, text])).digest('hex');
        const directory = join(cacheDirectory, key);
        const audioPath = join(directory, 'audio.mp3');
        const metadataPath = join(directory, 'timing.json');
        const cached = await readCache(audioPath, metadataPath);
        if (cached) {
          results.push({name, status: 'cached', audioPath, metadataPath, metadata: cached, chargedCredits: 0});
          continue;
        }
        if (await stat(directory).then(() => true, (error) => {
          if (error.code === 'ENOENT') return false;
          throw error;
        })) throw new Error('An earlier attempt is incomplete. Review the cache and usage before retrying.');
        if (!apiKey) throw new Error('ElevenLabs API key is missing.');
        if (creditBudget === 0) throw new Error('Local narration credit budget is exhausted.');
        if (remaining === undefined) {
          preflight ??= (async () => {
            const quota = await freeQuota(fetcher, apiKey);
            const {data: models} = await request(fetcher, apiKey, 'models');
            const model = Array.isArray(models) && models.find((item) => item?.model_id === modelId);
            const multiplier = model?.model_rates?.character_cost_multiplier ?? model?.token_cost_factor;
            if (!model?.can_do_text_to_speech || !Number.isFinite(multiplier) || multiplier <= 0) {
              throw new Error('Could not verify Multilingual v2 availability and credit rate.');
            }
            return {quota, multiplier};
          })();
          const {quota, multiplier} = await preflight;
          rate = multiplier;
          remaining = Math.min(quota, creditBudget);
        }
        estimate = Math.ceil(text.length * rate);
        if (estimate > remaining) throw new Error('Narration would exceed the available credit budget.');
        const voiceKey = JSON.stringify([voiceId, name]);
        if (!verifiedVoices.has(voiceKey)) {
          const {data} = await request(fetcher, apiKey, `voices/${voiceId}`);
          verifyVoice(data, voiceId, name);
          verifiedVoices.add(voiceKey);
        }

        // Claim the entry before POST so an uncertain failure never triggers a second charge.
        await mkdir(directory);
        remaining -= estimate;
        creditStatus = 'unknown';
        const {data, cost} = await request(fetcher, apiKey,
          `text-to-speech/${voiceId}/with-timestamps?output_format=${outputFormat}`,
          {text, model_id: modelId, apply_text_normalization: 'off'});
        charge = cost != null && /^\d+$/.test(cost) && Number.isSafeInteger(Number(cost)) ? Number(cost) : null;
        if (charge !== null) {
          creditStatus = 'reported';
          remaining -= Math.max(0, charge - estimate);
        } else {
          remaining = 0;
        }
        if (typeof data.audio_base64 !== 'string' || !data.audio_base64) {
          throw new Error('ElevenLabs returned no audio.');
        }
        await writeFile(audioPath, Buffer.from(data.audio_base64, 'base64'));
        const audio = probeAudio(audioPath);
        const timing = normalizeSpeechTiming(data.normalized_alignment ?? data.alignment, audio.durationSeconds);
        const metadata = {provider: 'elevenlabs', modelId, voiceId, text, audio, timing, chargedCredits: charge};
        const partial = `${metadataPath}.partial`;
        await writeFile(partial, `${JSON.stringify(metadata, null, 2)}\n`);
        await rename(partial, metadataPath);
        results.push({name, status: 'generated', audioPath, metadataPath, metadata, chargedCredits: charge});
      } catch (error) {
        if (creditStatus === 'unknown') remaining = 0;
        results.push({name, status: 'blocked', reason: error.message,
          chargedCredits: creditStatus === 'none' ? 0 : charge});
      }
    }
  } finally {
    await rmdir(lock);
  }
  return results;
}
