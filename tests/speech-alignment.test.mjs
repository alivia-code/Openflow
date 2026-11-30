import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildCaptions, findAnchor, validateAlignment} from '../src/sync/speech-alignment.mjs';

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
