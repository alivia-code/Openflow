import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildCaptions, findAnchor, resolveSceneFrames, validateAlignment} from '../src/sync/speech-alignment.mjs';
import {storyboardContentSchema, storyboardIssues} from '../src/shared/storyboard.ts';

const words = [
  {text: 'Interest', startSeconds: 0.07, endSeconds: 0.5},
  {text: 'grows', startSeconds: 0.5, endSeconds: 0.89},
  {text: 'Interest', startSeconds: 1.25, endSeconds: 1.64},
  {text: 'compounds', startSeconds: 1.64, endSeconds: 2.1},
];
const transcript = 'Interest grows. Interest compounds.';

test('resolves captions and multiword animation anchors from measured word ranges', () => {
  const aligned = validateAlignment({confidence: 0.9, words}, transcript, 2.2);
  assert.deepEqual(buildCaptions(aligned.words, ['Interest grows.', 'Interest compounds.']), [
    {text: 'Interest grows.', startSeconds: 0.07, endSeconds: 0.89},
    {text: 'Interest compounds.', startSeconds: 1.25, endSeconds: 2.1},
  ]);
  assert.equal(findAnchor(aligned.words, 'interest compounds'), 1.25);
  assert.throws(() => findAnchor(aligned.words, 'interest'), /Expected one narration anchor/);
});

test('rejects mismatched transcripts, incomplete captions, and out-of-range word timing', () => {
  assert.throws(() => validateAlignment({confidence: 0.9, words}, 'Interest adds. Interest compounds.', 2.2),
    /did not validate at word 2/);
  assert.throws(() => validateAlignment({confidence: 0.9, words}, transcript, 2), /did not validate at word 4/);
  assert.throws(() => buildCaptions(words, ['Interest grows.']), /cover the full narrated transcript/);
});

test('resolves the requested repeated phrase occurrence by its measured start', () => {
  assert.equal(findAnchor(words, 'interest', 1), 0.07);
  assert.equal(findAnchor(words, 'interest', 2), 1.25);
  assert.throws(() => findAnchor(words, 'interest', 3), /occurrence 3 was not found/);
  const repeated = ['put', 'it', 'back', 'put', 'it', 'away'].map((text, startSeconds) => ({text, startSeconds}));
  assert.equal(findAnchor(repeated, 'put it', 2), 3);
});

test('studio frame boundaries share a cumulative clock and never start before a cue', () => {
  const captions = [{ text: 'Cue', startSeconds: 0.039, endSeconds: 0.1 }];
  const first = resolveSceneFrames(0, 1001, captions, 0.039, 600, 30);
  const next = resolveSceneFrames(1001, 1001, captions, 0.039, 600, 30);
  assert.equal(first.durationFrames, 31);
  assert.equal(next.durationFrames, 30);
  assert.equal(first.cueFrame, 2);
  assert.deepEqual(first.captions, [{ text: 'Cue', from: 2, to: 3 }]);
  assert.deepEqual(next.captions, [{ text: 'Cue', from: 1, to: 3 }]);
  assert.throws(() => resolveSceneFrames(0, 1000, [{ text: 'Cue', startSeconds: .03, endSeconds: .031 }], .03, 600, 30), /no valid scene frame range/);
});

test('storyboard validation accepts an existing occurrence and rejects a missing occurrence or partial word', () => {
  const content = storyboardContentSchema.parse({ schemaVersion: 1, title: 'Interest', locale: 'en-IN', durationSec: 60,
    aspectRatio: '9:16', themeKey: 'editorial', voice: {key: 'gemini_indian_english_female', settingsHash: '0'.repeat(64)},
    scenes: [1, 2].map(index => ({ sceneId: `scene-${index}`, narration: transcript, estimatedDurationMs: 30000,
      component: 'StatementScene', componentVersion: 1, props: {heading: 'Interest', onScreenText: ''},
      elements: [{id: 'reveal', type: 'text'}], events: [{id: 'cue', targetId: 'reveal', action: 'reveal', durationMs: 600,
        anchor: {kind: 'phrase', phrase: 'Interest', occurrence: 2}}] })),
  });
  assert.deepEqual(storyboardIssues(content), []);
  content.scenes[0].events[0].anchor.occurrence = 3;
  content.scenes[1].events[0].anchor.phrase = 'terest';
  assert.deepEqual(storyboardIssues(content).map(({code}) => code), ['UNRESOLVED_ANCHOR', 'UNRESOLVED_ANCHOR']);
});
