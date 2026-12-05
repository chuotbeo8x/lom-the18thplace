import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// UI audit U10/U11: low-contrast secondary text and sub-12px text kept coming back
// through copy-paste. These utilities fail WCAG 1.4.3 on white or are too small to
// read on a phone in daylight, so they are not allowed in components.
const FORBIDDEN: Array<[RegExp, string]> = [
  [/(?<![\w:-])text-slate-(300|400)\b/, 'secondary text must be at least text-slate-500'],
  [/(?<![\w-])text-\[(8|9|10|11)px\]/, 'text must be at least 12px (text-xs)'],
  [/(?<![\w:-])text-(emerald|amber)-[56]00\b/, 'emerald/amber text must be the -700 shade'],
  [/(?<![\w:-])bg-(emerald|amber)-600\b[^"'`]*text-white|text-white[^"'`]*(?<![\w:-])bg-(emerald|amber)-600\b/, 'white text needs the -700 background'],
  [/focus:ring-blue-500\/20/, 'use focus-visible:ring-indigo-500 instead of focus:ring-blue-500/20'],
  [/(?<![\w:-])animate-in\b/, 'dead Tailwind v3 animate-in utility has no effect in Tailwind v4'],
  [/(?<![\w:-])text-(rose|red)-600\b/, 'error/rose text on light surfaces must be text-rose-700 for WCAG contrast'],
  [/(?<![\w:-])bg-rose-600\b[^"'`]*text-white|text-white[^"'`]*(?<![\w:-])bg-rose-600\b/, 'white text on rose needs bg-rose-700'],
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

describe('visual tokens', () => {
  it('keeps components free of low-contrast and undersized text utilities', () => {
    const problems: string[] = [];
    for (const file of sourceFiles(join(__dirname, '..'))) {
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        for (const [pattern, reason] of FORBIDDEN) {
          if (pattern.test(line)) problems.push(`${file}:${index + 1} ${reason}`);
        }
      });
    }
    expect(problems).toEqual([]);
  });
});
