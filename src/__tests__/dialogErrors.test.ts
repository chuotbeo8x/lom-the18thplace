import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// UI audit U15 follow-up: an open dialog covers the page, so a failed action whose
// message is only rendered on the page looks like a frozen app. Every <Modal> in a
// component that tracks a mutation error must show it: through Modal's `error` prop
// or by rendering `mutationError` inside the dialog.
function viewFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? viewFiles(path) : path.endsWith('.tsx') ? [path] : [];
  });
}

function dialogsWithoutError(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  if (!source.includes('mutationError')) return [];
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const missing: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(sf) === 'Modal') {
      const hasErrorProp = node.openingElement.attributes.properties
        .some((prop) => ts.isJsxAttribute(prop) && prop.name.getText(sf) === 'error');
      const rendersError = node.children.some((child) => /\bmutationError\b/.test(child.getText(sf)));
      if (!hasErrorProp && !rendersError) {
        missing.push(`${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return missing;
}

describe('dialog error visibility', () => {
  it('shows mutation errors inside every dialog of a view that can fail an action', () => {
    const missing = viewFiles(join(__dirname, '../components/views')).flatMap(dialogsWithoutError);
    expect(missing).toEqual([]);
  });
});
