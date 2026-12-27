// Match whole words, allowing separators between letters without matching "cc" in "account".
// "_" is a separator, not part of a word: names may contain it, so "địt_" must still match.
const BANNED_WORDS = [
  'chó đẻ', 'súc vật', 'đồ chó', 'vãi lồn',
  'địt', 'đéo', 'lồn', 'cặc', 'buồi', 'đụ', 'đĩ', 'phò',
  'đcm', 'dcm', 'cmm', 'đm', 'dm', 'vcl', 'vl', 'cl', 'cc',
  'fuck', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'cunt',
];
const SEPARATOR = '[\\s.\\-_*]';
const BANNED_RE = new RegExp(
  '(?<![\\p{L}\\p{N}])(?:' +
    BANNED_WORDS.map(phrase => phrase.split(' ')
      .map(word => [...word].join(SEPARATOR + '*')).join(SEPARATOR + '+')).join('|') +
    ')(?![\\p{L}\\p{N}])',
  'giu');
export function maskBannedWords(text: string): string {
  return text.replace(BANNED_RE, '***');
}

export function containsBannedWord(text: string): boolean {
  return maskBannedWords(text) !== text;
}
