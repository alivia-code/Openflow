export function speechTokens(text) {
  return text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
}

export function phraseMatches(words, phrase) {
  const expected = speechTokens(phrase);
  if (!expected.length) return [];
  return words.flatMap((_, index) => expected.every((token, offset) => words[index + offset] === token) ? [index] : []);
}
