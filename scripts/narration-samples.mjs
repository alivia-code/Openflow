import {copyFile, mkdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {generateNarrations} from '../src/narration/elevenlabs.mjs';
import {approvedScript, generateGeminiNarration} from '../src/narration/gemini.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = parseEnv(await readFile(join(root, '.env.local'), 'utf8').catch(() => ''));
const text = 'A little interest today can grow into a larger balance over time.';
const configuredVoices = [
  {name: 'Viraj', voiceId: config.ELEVENLABS_VIRAJ_VOICE_ID, text},
  {name: 'Monica', voiceId: config.ELEVENLABS_MONICA_VOICE_ID, text},
];
const premadeVoices = [
  {name: 'George', voiceId: 'JBFqnCBsd6RMkjVDRZzb', text},
  {name: 'Sarah', voiceId: 'EXAVITQu4vr4xnSDxMaL', text},
];
const outputDirectory = join(root, 'runs', 'stage-b');

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && !['--elevenlabs', '--premade'].includes(args[0]))) {
    throw new Error('Usage: npm run narration:samples -- [--elevenlabs | --premade]');
  }
  if (!args.length) {
    const directory = join(outputDirectory, 'listening-review');
    for (const voice of ['male', 'female']) {
      await generateGeminiNarration({voice, text: approvedScript, approvedDirectory: directory});
      console.log(`Verified approved Gemini ${voice} WAV in ${directory}.`);
    }
    return;
  }
  const requests = args[0] === '--premade' ? premadeVoices : configuredVoices;
  if (config.ELEVENLABS_MODEL_ID !== 'eleven_multilingual_v2') {
    throw new Error('Set ELEVENLABS_MODEL_ID to eleven_multilingual_v2 in OpenFlow .env.local.');
  }
  const results = await generateNarrations({
    apiKey: config.ELEVENLABS_API_KEY,
    requests,
    cacheDirectory: join(root, 'runs', 'narration-cache'),
    creditBudget: text.length * requests.length,
  });
  for (const result of results) {
    if (result.status === 'blocked') {
      console.error(`${result.name} blocked. ${result.reason}`);
      process.exitCode = 1;
      continue;
    }
    await mkdir(outputDirectory, {recursive: true});
    const base = join(outputDirectory, result.name.toLowerCase());
    await copyFile(result.audioPath, `${base}.mp3`);
    await copyFile(result.metadataPath, `${base}.timing.json`);
    const {durationSeconds, peakDbfs, rmsDbfs, clippedSamples} = result.metadata.audio;
    console.log(`${result.name} ${result.status}, ${durationSeconds.toFixed(3)} s, peak ${peakDbfs} dBFS, RMS ${rmsDbfs} dBFS, ${clippedSamples} clipped samples.`);
    console.log(`Saved ${base}.mp3 and ${base}.timing.json`);
  }
  const costs = results.map(({chargedCredits}) => chargedCredits);
  const reported = costs.filter((cost) => cost !== null).reduce((total, cost) => total + cost, 0);
  console.log(`Credits reported for this run: ${reported}${costs.includes(null) ? ' plus unconfirmed usage' : ''}.`);
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
