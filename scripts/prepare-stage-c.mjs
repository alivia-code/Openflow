import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {approvedScript, generateGeminiNarration, geminiModel, geminiVoices, primaryNarrationProvider} from '../src/narration/gemini.mjs';
import {alignSpeech, buildCaptions, findAnchor} from '../src/sync/speech-alignment.mjs';

const output = 'runs/stage-c';
const assets = join(output, 'assets');
const voice = 'female';
const filename = 'narration.wav';
const {audio} = await generateGeminiNarration({
  voice, text: approvedScript, approvedDirectory: 'runs/stage-b/listening-review',
});
await mkdir(assets, {recursive: true});
const wav = join(assets, filename);
await writeFile(wav, audio);
const alignment = alignSpeech(wav, approvedScript, join(output, 'recognizer-input.wav'));
const {words, durationSeconds} = alignment;
const captions = buildCaptions(words, [
  'Imagine putting a hundred rupees into savings.',
  'Next year, you earn interest',
  'on your balance',
  'and on the interest you already earned.',
  'Over time, those small gains can add up.',
]);
const cues = {
  headingSeconds: words[0].startSeconds,
  chartSeconds: findAnchor(words, 'hundred rupees'),
  barSeconds: ['hundred rupees', 'interest on your balance', 'interest you already earned', 'small gains']
    .map((phrase) => findAnchor(words, phrase)),
  takeawaySeconds: findAnchor(words, 'over time'),
};
const narration = {src: filename, durationSeconds, captions, cues};
const props = {
  kicker: 'Money explained',
  title: 'How interest compounds',
  description: 'An example at 10% annual interest.',
  takeaway: 'Small gains add up over time.',
  accent: '#006652',
  points: [
    {label: 'Start', value: 100, display: '₹100.00'},
    {label: 'Year 1', value: 110, display: '₹110.00'},
    {label: 'Year 2', value: 121, display: '₹121.00'},
    {label: 'Year 3', value: 133.1, display: '₹133.10'},
  ],
  narration,
};
const save = (filename, data) => writeFile(join(output, filename), `${JSON.stringify(data, null, 2)}\n`);
await save('alignment.json', {provider: primaryNarrationProvider, model: geminiModel,
  voice: geminiVoices[voice].id, transcript: approvedScript, ...alignment, captions, cues});
await save('render-props.json', props);
console.log(`Aligned ${words.length} words and ${captions.length} captions against ${durationSeconds.toFixed(2)} s of cached audio.`);
