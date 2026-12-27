// Match whole words, allowing separators between letters without matching "cc" in "account".
const BANNED_WORDS = [
  'chó đẻ', 'súc vật', 'đồ chó', 'vãi lồn',
  'địt', 'đéo', 'lồn', 'cặc', 'buồi', 'đụ', 'đĩ', 'phò',
  'đcm', 'dcm', 'cmm', 'đm', 'dm', 'vcl', 'vl', 'cl', 'cc',
  'fuck', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'cunt',
];
const BANNED_RE = new RegExp(
  '(?<![\\p{L}\\p{N}_])(?:' +
    BANNED_WORDS.map(w => w.split('').map(ch =>
      ch === ' ' ? '\\s+' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s.\\-_*]*')).join('|') +
    ')(?![\\p{L}\\p{N}_])',
  'giu');
export function maskBannedWords(text: string): string {
  return text.replace(BANNED_RE, '***');
}

export function containsBannedWord(text: string): boolean {
  return maskBannedWords(text) !== text;
}
