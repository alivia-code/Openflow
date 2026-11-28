import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname, join, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {generateNarrations, normalizeSpeechTiming} from '../src/narration/elevenlabs.mjs';
import {generateGeminiNarration, geminiStyle} from '../src/narration/gemini.mjs';

const cacheRoot = fileURLToPath(new URL('../.cache/', import.meta.url));
const requests = [
  {name: 'Viraj', voiceId: 'virajExample', text: 'Hi there.'},
  {name: 'Monica', voiceId: 'monicaExample', text: 'Hi there.'},
];
const alignment = {
  characters: [...requests[0].text],
  character_start_times_seconds: [...requests[0].text].map((_, index) => index * 0.02),
  character_end_times_seconds: [...requests[0].text].map((_, index) => (index + 1) * 0.02),
};

async function workspace(t) {
  await mkdir(cacheRoot, {recursive: true});
  const directory = await mkdtemp(join(cacheRoot, 'narration-test-'));
  t.after(async () => {
    assert.ok(directory.startsWith(`${cacheRoot.replace(/[/\\]$/, '')}${sep}narration-test-`));
    await rm(directory, {recursive: true});
  });
  return directory;
}

function mockProvider(synthesize, subscription = {tier: 'free', character_limit: 10000,
  character_count: 0, max_credit_limit_extension: 0}) {
  const calls = [];
  return {
    calls,
    async fetcher(url, options) {
      const path = new URL(url).pathname;
      calls.push(`${options.method} ${path}`);
      if (options.method === 'POST') return synthesize(options);
      if (path.endsWith('/subscription')) return Response.json(subscription);
      if (path.endsWith('/models')) return Response.json([{
        model_id: 'eleven_multilingual_v2', can_do_text_to_speech: true,
        model_rates: {character_cost_multiplier: 1},
      }]);
      const voice = requests.find(({voiceId}) => path.endsWith(`/voices/${voiceId}`));
      assert.ok(voice);
      return Response.json({voice_id: voice.voiceId, name: voice.name, category: 'premade'});
    },
  };
}

test('measures and caches both clips with aligned words and no repeat API calls', async (t) => {
  const directory = await workspace(t);
  const require = createRequire(import.meta.url);
  const cli = join(dirname(require.resolve('@remotion/cli/package.json')), 'remotion-cli.js');
  const fixture = join(directory, 'fixture.mp3');
  const pcm = Buffer.alloc(44100);
  for (let index = 0; index < pcm.length / 2; index++) {
    pcm.writeInt16LE(Math.round(10000 * Math.sin(index * 2 * Math.PI * 440 / 44100)), index * 2);
  }
  execFileSync(process.execPath, [cli, 'ffmpeg', '-v', 'error',
    '-f', 's16le', '-ar', '44100', '-ac', '1', '-i', '-',
    '-c:a', 'libmp3lame', fixture], {input: pcm});
  const audio_base64 = (await readFile(fixture)).toString('base64');
  const {fetcher, calls} = mockProvider((options) => {
    assert.equal(JSON.parse(options.body).text, requests[0].text);
    return Response.json({audio_base64, normalized_alignment: alignment},
      {headers: {'character-cost': '9'}});
  });
  const options = {apiKey: 'fixture', requests, cacheDirectory: directory, creditBudget: 18, fetcher};
  const result = await generateNarrations(options);
  assert.deepEqual(result.map(({status, reason}) => reason ?? status), ['generated', 'generated']);
  assert.deepEqual(result.map(({chargedCredits}) => chargedCredits), [9, 9]);
  assert.equal(calls.length, 6);
  for (const {metadata} of result) {
    assert.ok(metadata.audio.durationSeconds >= 0.5);
    assert.ok(metadata.audio.peakDbfs < 0);
    assert.equal(metadata.audio.clippedSamples, 0);
    assert.deepEqual(metadata.timing.words.map(({text}) => text), ['Hi', 'there.']);
  }
  const cached = await generateNarrations({...options, apiKey: '', creditBudget: 0});
  assert.deepEqual(cached.map(({status, chargedCredits}) => [status, chargedCredits]),
    [['cached', 0], ['cached', 0]]);
  assert.equal(calls.length, 6);
});

test('stops before synthesis without a confirmed Free plan or enough local credits', async (t) => {
  const directory = await workspace(t);
  const neverSynthesize = () => assert.fail('Unexpected synthesis request');
  const paid = mockProvider(neverSynthesize, {tier: 'starter', max_credit_limit_extension: 0});
  const free = mockProvider(neverSynthesize);
  const options = {apiKey: 'fixture', requests, cacheDirectory: directory};
  const paidResult = await generateNarrations({...options, creditBudget: 18, fetcher: paid.fetcher});
  const lowBudget = await generateNarrations({...options, creditBudget: 8, fetcher: free.fetcher});
  assert.ok(paidResult.every(({reason}) => reason.includes('Free ElevenLabs plan')));
  assert.ok(lowBudget.every(({reason}) => reason.includes('credit budget')));
  assert.deepEqual(paid.calls, ['GET /v1/user/subscription']);
  assert.deepEqual(free.calls, ['GET /v1/user/subscription', 'GET /v1/models']);
});

test('halts the batch after an uncertain charge and preserves the cache claim', async (t) => {
  const directory = await workspace(t);
  const {fetcher, calls} = mockProvider(() => { throw new Error('Simulated timeout'); });
  const options = {apiKey: 'fixture', requests, cacheDirectory: directory, creditBudget: 18, fetcher};
  const result = await generateNarrations(options);
  assert.deepEqual(result.map(({chargedCredits}) => chargedCredits), [null, 0]);
  assert.equal(calls.filter((call) => call.startsWith('POST ')).length, 1);
  const replay = await generateNarrations({...options, requests: [requests[0]]});
  assert.match(replay[0].reason, /earlier attempt is incomplete/);
  assert.equal(calls.length, 4);
});

test('reports unavailable voices without substituting or synthesizing', async (t) => {
  const directory = await workspace(t);
  const provider = mockProvider(() => assert.fail('Unexpected synthesis request'));
  const checked = [];
  const fetcher = (url, options) => {
    const path = new URL(url).pathname;
    if (!path.startsWith('/v1/voices/')) return provider.fetcher(url, options);
    checked.push(path);
    return Response.json({detail: {status: 'voice_not_found'}}, {status: 400});
  };
  const result = await generateNarrations({apiKey: 'fixture', requests, cacheDirectory: directory,
    creditBudget: 18, fetcher});
  assert.deepEqual(checked, requests.map(({voiceId}) => `/v1/voices/${voiceId}`));
  assert.ok(result.every(({reason, chargedCredits}) => reason.includes('voice_not_found') && chargedCredits === 0));
  assert.deepEqual(provider.calls, ['GET /v1/user/subscription', 'GET /v1/models']);
});

test('rejects character timestamps outside the decoded clip', () => {
  assert.throws(() => normalizeSpeechTiming(alignment, 0.01), /invalid character timing/);
});

test('Gemini requires confirmed Free-tier access on a cache miss and reuses the approved settings', async (t) => {
  const cacheDirectory = await workspace(t);
  const audio = Buffer.alloc(48);
  audio.write('RIFF', 0);
  audio.write('WAVE', 8);
  let calls = 0;
  const options = {voice: 'female', text: 'A short test.', apiKey: 'fixture', cacheDirectory,
    characterBudget: 20, fetcher: async (_url, request) => {
      calls++;
      const body = JSON.parse(request.body);
      assert.equal(body.model, 'gemini-3.8-flash-tts');
      assert.equal(body.generation_config.speech_config[0].voice, 'en-in-advisor-2');
      assert.equal(body.input[0].content[0].annotations[0].style, geminiStyle);
      return Response.json({steps: [{type: 'model_output',
        content: [{type: 'audio', data: audio.toString('base64')}]}]});
    }};
  await assert.rejects(generateGeminiNarration(options), /verified Free-tier/);
  assert.equal(calls, 0);
  assert.equal((await generateGeminiNarration({...options, freeTierVerified: true})).source, 'generated');
  assert.equal((await generateGeminiNarration(options)).source, 'cache');
  assert.equal(calls, 1);
});
