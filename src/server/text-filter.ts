// Match whole words, allowing separators between letters without matching "cc" in "account".
// "_" is a separator, not part of a word: names may contain it, so "địt_" must still match.
const BANNED_WORDS = [
  'chó đẻ', 'súc vật', 'đồ chó', 'vãi lồn',
  'địt', 'đéo', 'lồn', 'cặc', 'buồi', 'đụ', 'đĩ', 'phò',
  'đcm', 'đm', 'vcl',
  'fuck', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'cunt',
];
// Next to a digit these are usually units or ordinary labels ("50cc", "10 cl", "CC2"),
// so unlike the words above they only match when no digit touches them.
const SHORT_FORMS = ['dcm', 'cmm', 'dm', 'vl', 'cl', 'cc'];
// "phò" is also an ordinary verb: "phò mã" (prince consort), "phò tá" (to assist).
const ALLOWED_AFTER: Record<string, string[]> = { phò: ['mã', 'tá'] };

const SEPARATOR = '[\\s.\\-_*]';
const pattern = (phrase: string) => phrase.split(' ')
  .map(word => [...word].join(SEPARATOR + '*')).join(SEPARATOR + '+')
  + (ALLOWED_AFTER[phrase] ? `(?!${SEPARATOR}+(?:${ALLOWED_AFTER[phrase].join('|')})(?!\\p{L}))` : '');
const anyOf = (words: string[]) => '(?:' + words.map(pattern).join('|') + ')';
const BANNED_RE = new RegExp(
  `(?<!\\p{L})${anyOf(BANNED_WORDS)}(?!\\p{L})|(?<![\\p{L}\\p{N}])${anyOf(SHORT_FORMS)}(?![\\p{L}\\p{N}])`,
  'giu');
export function maskBannedWords(text: string): string {
  return text.replace(BANNED_RE, '***');
}

export function containsBannedWord(text: string): boolean {
  return maskBannedWords(text) !== text;
}
