import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// UI audit U16: UI text lives in src/locales (vi.ts, vi.screens.ts), not in components,
// so wording can be reviewed and changed in one place.
const VIETNAMESE = /[À-ỹĐđ]/;

function files(dir: string, pattern = /\.tsx$/): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path, pattern) : pattern.test(path) && !path.endsWith('.d.ts') ? [path] : [];
  });
}

function inlineText(file: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const text = ts.isJsxText(node) ? node.text
      : ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text
      : ts.isTemplateExpression(node) ? node.getText(sf) : '';
    if (VIETNAMESE.test(text)) {
      found.push(`${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1} ${text.trim().slice(0, 60)}`);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

// Words people read in a screen: visible JSX text and the attributes a screen
// reader or tooltip shows. Brand names are the only English allowed there.
const READABLE_ATTRIBUTES = new Set(['placeholder', 'aria-label', 'title', 'alt', 'label']);
const BRAND_TEXT = new Set(['The 18th Place']);
const LATIN_WORD = /[A-Za-z]{2,}/;

function englishScreenText(file: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const check = (node: ts.Node, text: string) => {
    const trimmed = text.trim();
    if (!trimmed || BRAND_TEXT.has(trimmed) || VIETNAMESE.test(trimmed) || !LATIN_WORD.test(trimmed)) return;
    found.push(`${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1} ${trimmed.slice(0, 60)}`);
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) check(node, node.text);
    if (ts.isJsxAttribute(node) && READABLE_ATTRIBUTES.has(node.name.getText(sf)) && node.initializer && ts.isStringLiteral(node.initializer)) {
      check(node, node.initializer.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describe('UI text location', () => {
  it('keeps Vietnamese UI text out of components and context', () => {
    const roots = ['../components', '../context'].map((dir) => join(__dirname, dir));
    expect(roots.flatMap((root) => files(root)).flatMap(inlineText)).toEqual([]);
  });

  it('keeps Vietnamese text out of services, hooks and data mapping too', () => {
    // Messages built outside components (errors, validation, activity lines) are
    // read by staff as well, so they also live in src/locales.
    const roots = ['../services', '../hooks', '../repositories'].map((dir) => join(__dirname, dir));
    expect(roots.flatMap((root) => files(root, /\.tsx?$/)).flatMap(inlineText)).toEqual([]);
  });

  it('shows no English words on screen apart from the brand name', () => {
    const roots = ['../components', '../context'].map((dir) => join(__dirname, dir));
    expect(roots.flatMap((root) => files(root)).flatMap(englishScreenText)).toEqual([]);
  });
});
