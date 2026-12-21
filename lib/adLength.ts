// How long a 60-second radio ad's words take to say, estimated from the Amharic text.
// Each Ge'ez (fidel) character is one syllable; radio announcers read Amharic at about
// 4.6 syllables a second. Latin letters and digits are counted roughly as syllables too.

export const SYLLABLES_PER_SECOND = 4.6;
// The finished spot (music intro + voices + music ending) is 60 seconds or less. Speech should
// fill about 50–55 seconds, leaving about 2 s of music intro and 3 s of musical ending.
export const SPEECH_MIN_SECONDS = 47;
export const SPEECH_TARGET_SECONDS = 52;
export const SPEECH_MAX_SECONDS = 55;
export const WORDS_HINT = "110 to 125"; // what this usually comes to in Amharic words

export function syllables(text: string): number {
  const ethiopic = (text.match(/[\u1200-\u135A\u1380-\u139F\u2D80-\u2DDF]/gu) ?? []).length;
  const latin = (text.match(/[A-Za-z]+/g) ?? []).reduce((n, w) => n + Math.max(1, Math.round(w.length / 2.5)), 0);
  const digits = (text.match(/\d/g) ?? []).length * 2; // digits are read out as words
  return ethiopic + latin + digits;
}

export function speechSeconds(lines: { text: string }[]): number {
  return lines.reduce((s, l) => s + syllables(l.text), 0) / SYLLABLES_PER_SECOND + Math.max(0, lines.length - 1) * 0.3;
}

export function spokenWords(lines: { text: string }[]) {
  return lines.reduce((n, l) => n + l.text.split(/[\s።፣፤፥፦]+/u).filter(Boolean).length, 0);
}
