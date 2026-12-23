/// <reference types="jest" />
/**
 * The two shipped fonts (art run 4, AC3): each file is the font its name says, has
 * its licence beside it, and can draw every character the app shows. The reader
 * used here and by the text-fit tests is checked against CoreText's own numbers.
 *
 * What it cannot model: iOS's kerning and Caveat Brush's alternate letters, and how the letters look (Verify).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

import { ECONOMY } from '../../economy/config';
import { LEVELS } from '../../game';
import { worldTitle } from '../../play/worlds';
import { FONTS } from '../__testutils__/font';
import type { Font } from '../__testutils__/font';
import { INK_FAMILY } from '../inkFamily';

const ROOT = join(__dirname, '../../..');
const HINTS = LEVELS.flatMap((level) => (level.hint === undefined ? [] : [level.hint]));

/** Drawn as pictures, because neither font has them. */
const DRAWN = ['★', '☆', '✓'];

/** JSX text is read as written, so an entity this does not know must not slip past as plain letters. */
const decoded = (jsx: string) =>
  jsx.replace(/&[^\s;]+;/g, (entity) => {
    if (entity === '&apos;') return "'";
    throw new Error(`${entity} in JSX text: teach this test to decode it`);
  });

/** Every piece of literal text in a source file. Comments and import paths are not text. */
function literals(path: string): string[] {
  const source = ts.createSourceFile(
    path,
    readFileSync(join(ROOT, path), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isJsxText(node)) found.push(decoded(node.text));
    else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node)) found.push(node.text);
    else if (ts.isTemplateMiddleOrTemplateTail(node)) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Sources that hold or build on-screen text. New files in these folders are picked up. */
const SOURCES = [
  'App.tsx',
  ...['src/components', 'src/play'].flatMap((dir) =>
    readdirSync(join(ROOT, dir))
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => `${dir}/${file}`),
  ),
];

/** What the app can show. Text may move between the fonts, so both must have every character. */
const SHOWN = [
  '0123456789',
  ...SOURCES.flatMap(literals),
  ...HINTS,
  ...ECONOMY.catalog.map((look) => look.name),
  ...LEVELS.map((level) => worldTitle(level.world ?? null)),
];

/** One message per string with a character that is neither in the font nor drawn. */
const unreadable = (font: Font, strings: readonly string[]) =>
  strings.flatMap((text) => {
    const missing = font.missing(text).filter((char) => !DRAWN.includes(char));
    return missing.length === 0 ? [] : [`${missing.join(' ')} in "${text}"`];
  });

describe.each(['brush', 'hand'] as const)('the %s font', (role) => {
  it('is the font its file name says', () => {
    expect(FONTS[role].postScriptName).toBe(INK_FAMILY[role]);
  });

  it('has every character the app can show, apart from the drawn ones', () => {
    expect(unreadable(FONTS[role], SHOWN)).toEqual([]);
  });

  it('reports a hint with a character it does not have', () => {
    expect(unreadable(FONTS[role], [...HINTS, `${HINTS[0]} →`])).toEqual([`→ in "${HINTS[0]} →"`]);
  });

  it('really lacks the stars and the tick', () => {
    expect(FONTS[role].missing(DRAWN.join(''))).toEqual(DRAWN);
  });
});

it('the search for text finds text, templates and strings on the real screens', () => {
  expect(HINTS).toHaveLength(28);
  const all = SHOWN.join('\n');
  for (const text of ['Lamb Chomp', "SHEPHERD'S BEST", '★ ≤ ', 'Balance after: ', '‹ Back', ' · Shepherd', 'Two sheep']) {
    expect(all).toContain(text);
  }
});

it.each([
  ['OFL-caveatbrush.txt', 'Copyright 2015 Google Inc.'],
  ['OFL-kalam.txt', 'Copyright (c) 2014, Indian Type Foundry'],
])('%s is the licence of its font', (file, owner) => {
  const licence = readFileSync(join(ROOT, 'assets/fonts', file), 'utf8');
  expect(licence.startsWith(owner)).toBe(true);
  expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1');
});

/** Measured once with CoreText on macOS from the same two files. */
describe('the font reader agrees with CoreText', () => {
  it('on natural line heights', () => {
    expect(FONTS.brush.natural).toBeCloseTo(1.26, 3);
    expect(FONTS.hand.natural).toBeCloseTo(1.594, 3);
  });

  it('on widths, but for kerning and alternate letters', () => {
    expect(Math.abs(FONTS.brush.width('Lamb Chomp', 38) - 164.43)).toBeLessThan(2);
    expect(Math.abs(FONTS.brush.width('Field 100 ›', 20) - 74.92)).toBeLessThan(2);
    expect(Math.abs(FONTS.hand.width('3 ≤ 18 · 2 ≤ 22', 13.5) - 90.44)).toBeLessThan(2);
  });

  it('on where the ink ends', () => {
    const targets = FONTS.hand.ink('3 ≤ 18 · 2 ≤ 22', 13.5)!;
    expect(targets.top).toBeCloseTo(10.139, 1);
    expect(targets.bottom).toBeCloseTo(0.162, 1);
    const digits = FONTS.brush.ink('0123456789', 38)!;
    expect(digits.top).toBeCloseTo(25.232, 1);
    expect(digits.bottom).toBeCloseTo(-1.292, 1);
    expect(FONTS.brush.ink(' ', 38)).toBeNull();
  });

  it.each([
    [343, '2212221122112212122221222222'],
    [408, '2112111112112112122221121212'],
  ])('on the lines of every hint at 15 pt in %i pt', (width, lines) => {
    expect(HINTS.map((hint) => FONTS.hand.wrap(hint, 15, width).length).join('')).toBe(lines);
  });
});
