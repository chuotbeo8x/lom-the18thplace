import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

// Exercise the parser actually resolved by Express/body-parser, not a test-only copy.
const require = createRequire(import.meta.url);
const expressRequire = createRequire(require.resolve('express'));
const bodyParserRequire = createRequire(expressRequire.resolve('body-parser'));
const qs = bodyParserRequire('qs');

describe('dependency security regression', () => {
  it('enforces array limits for bracket-key comma input (GHSA-x5fp-wj9c-mxmx)', () => {
    expect(() => qs.parse('a[]=1,2,3,4', {
      comma: true, arrayLimit: 3, throwOnLimitExceeded: true,
    })).toThrow(RangeError);
  });
});
