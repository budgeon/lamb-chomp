/**
 * Reads the shipped TrueType fonts for tests: which characters they have, how wide
 * text is and where its ink ends. No package needed; it reads the `cmap`, `head`,
 * `hhea`, `hmtx`, `loca`, `glyf` and `name` tables directly.
 *
 * Every character uses its plain glyph, without kerning. iOS also kerns, and swaps
 * some Caveat Brush letters for alternates depending on their neighbours, so its
 * widths differ by about a point per line and the ink of Caveat Brush words by up to
 * 0.02 em. Digits and all of Kalam keep their plain glyphs. All results are in points for the given size,
 * except `ascent`, `descent` and `lineGap`, which are in em.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { INK_FAMILY } from '../inkFamily';

/** Highest and lowest ink relative to the baseline, up positive. */
export interface Ink {
  top: number;
  bottom: number;
}

export interface Font {
  postScriptName: string;
  /** `hhea` metrics in em, up positive (`descent` is negative). iOS builds its natural line from these. */
  ascent: number;
  descent: number;
  lineGap: number;
  /** The natural line height in em. */
  natural: number;
  /** The characters of `text` that the font has no glyph for, each once. Line breaks do not count. */
  missing(text: string): string[];
  /** Width of one line of text. Letter spacing is added after every character, as iOS does. */
  width(text: string, size: number, letterSpacing?: number): number;
  /** The ink's vertical extent, or null when the text draws nothing (spaces). */
  ink(text: string, size: number): Ink | null;
  /** The lines `text` breaks into at spaces and line breaks in a box `maxWidth` wide. */
  wrap(text: string, size: number, maxWidth: number): string[];
}

const FONT_DIR = join(__dirname, '../../../assets/fonts');

export function readFont(file: string): Font {
  const buf = readFileSync(join(FONT_DIR, file));
  const tables = new Map<string, number>();
  for (let i = 0; i < buf.readUInt16BE(4); i++) {
    const at = 12 + 16 * i;
    tables.set(buf.toString('latin1', at, at + 4), buf.readUInt32BE(at + 8));
  }
  const table = (tag: string): number => {
    const at = tables.get(tag);
    if (at === undefined) throw new Error(`${file}: no ${tag} table`);
    return at;
  };

  const head = table('head');
  const hhea = table('hhea');
  const hmtx = table('hmtx');
  const loca = table('loca');
  const glyf = table('glyf');
  const unitsPerEm = buf.readUInt16BE(head + 18);
  const longLoca = buf.readInt16BE(head + 50) === 1;
  const metricCount = buf.readUInt16BE(hhea + 34);
  const glyphOf = readCmap(buf, table('cmap'), file);

  const glyphs = (text: string) =>
    [...text].map((char) => {
      const glyph = glyphOf(char.codePointAt(0)!);
      if (glyph === 0) throw new Error(`${file}: no glyph for "${char}" in "${text}"`);
      return glyph;
    });
  const advance = (glyph: number) =>
    buf.readUInt16BE(hmtx + 4 * Math.min(glyph, metricCount - 1)) / unitsPerEm;
  const glyphStart = (glyph: number) =>
    longLoca ? buf.readUInt32BE(loca + 4 * glyph) : 2 * buf.readUInt16BE(loca + 2 * glyph);

  const width = (text: string, size: number, letterSpacing = 0) =>
    glyphs(text).reduce((sum, glyph) => sum + advance(glyph) * size + letterSpacing, 0);

  const ascent = buf.readInt16BE(hhea + 4) / unitsPerEm;
  const descent = buf.readInt16BE(hhea + 6) / unitsPerEm;
  const lineGap = buf.readInt16BE(hhea + 8) / unitsPerEm;
  return {
    postScriptName: readPostScriptName(buf, table('name'), file),
    ascent,
    descent,
    lineGap,
    natural: ascent - descent + lineGap,
    missing: (text) => [
      ...new Set([...text].filter((char) => char !== '\n' && glyphOf(char.codePointAt(0)!) === 0)),
    ],
    width,
    ink: (text, size) => {
      let ink: Ink | null = null;
      for (const glyph of glyphs(text)) {
        const start = glyphStart(glyph);
        if (glyphStart(glyph + 1) === start) continue; // no outline, such as a space
        const bottom = (buf.readInt16BE(glyf + start + 4) / unitsPerEm) * size;
        const top = (buf.readInt16BE(glyf + start + 8) / unitsPerEm) * size;
        ink = ink ? { top: Math.max(ink.top, top), bottom: Math.min(ink.bottom, bottom) } : { top, bottom };
      }
      return ink;
    },
    wrap: (text, size, maxWidth) =>
      text.split('\n').flatMap((paragraph) => {
        const lines: string[] = [];
        let line = '';
        for (const word of paragraph.split(' ')) {
          const longer = line === '' ? word : `${line} ${word}`;
          if (line !== '' && width(longer, size) > maxWidth) {
            lines.push(line);
            line = word;
          } else {
            line = longer;
          }
        }
        return [...lines, line];
      }),
  };
}

/** Looks characters up in the font's Unicode table (format 12 if present, else 4). 0 means no glyph. */
function readCmap(buf: Buffer, cmap: number, file: string): (code: number) => number {
  const formats = new Map<number, number>();
  for (let i = 0; i < buf.readUInt16BE(cmap + 2); i++) {
    const record = cmap + 4 + 8 * i;
    const platform = buf.readUInt16BE(record);
    if (platform !== 0 && platform !== 3) continue;
    const at = cmap + buf.readUInt32BE(record + 4);
    formats.set(buf.readUInt16BE(at), at);
  }

  const full = formats.get(12);
  if (full !== undefined) {
    return (code) => {
      for (let i = 0; i < buf.readUInt32BE(full + 12); i++) {
        const group = full + 16 + 12 * i;
        const first = buf.readUInt32BE(group);
        if (code >= first && code <= buf.readUInt32BE(group + 4)) {
          return buf.readUInt32BE(group + 8) + code - first;
        }
      }
      return 0;
    };
  }

  const basic = formats.get(4);
  if (basic === undefined) throw new Error(`${file}: no Unicode cmap in format 4 or 12`);
  const twice = buf.readUInt16BE(basic + 6); // segment count x 2
  const ends = basic + 14;
  const starts = ends + twice + 2;
  const deltas = starts + twice;
  const offsets = deltas + twice;
  return (code) => {
    if (code > 0xffff) return 0;
    for (let i = 0; i < twice; i += 2) {
      if (code > buf.readUInt16BE(ends + i)) continue;
      const start = buf.readUInt16BE(starts + i);
      if (code < start) return 0;
      const delta = buf.readUInt16BE(deltas + i);
      const offset = buf.readUInt16BE(offsets + i);
      if (offset === 0) return (code + delta) & 0xffff;
      const glyph = buf.readUInt16BE(offsets + i + offset + 2 * (code - start));
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
    return 0;
  };
}

function readPostScriptName(buf: Buffer, name: number, file: string): string {
  const strings = name + buf.readUInt16BE(name + 4);
  for (let i = 0; i < buf.readUInt16BE(name + 2); i++) {
    const record = name + 6 + 12 * i;
    if (buf.readUInt16BE(record + 6) !== 6) continue;
    const at = strings + buf.readUInt16BE(record + 10);
    // ASCII whatever the platform: dropping the zero bytes turns UTF-16 into the same text.
    return buf.toString('latin1', at, at + buf.readUInt16BE(record + 8)).replaceAll('\0', '');
  }
  throw new Error(`${file}: no PostScript name`);
}

/** The app's two fonts, by the role the screens give them. */
export const FONTS: Readonly<Record<keyof typeof INK_FAMILY, Font>> = {
  brush: readFont(`${INK_FAMILY.brush}.ttf`),
  hand: readFont(`${INK_FAMILY.hand}.ttf`),
};
