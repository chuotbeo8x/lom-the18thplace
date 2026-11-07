import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// UI audit U16: UI text lives in src/locales (vi.ts, vi.screens.ts), not in components,
// so wording can be reviewed and changed in one place.
const VIETNAMESE = /[À-ỹĐđ]/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.tsx') ? [path] : [];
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

describe('UI text location', () => {
  it('keeps Vietnamese UI text out of components and context', () => {
    const roots = ['../components', '../context'].map((dir) => join(__dirname, dir));
    expect(roots.flatMap(files).flatMap(inlineText)).toEqual([]);
  });
});
