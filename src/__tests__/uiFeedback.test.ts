import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { localizeAuthError } from '../services/authMessages';

function componentFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? componentFiles(path) : path.endsWith('.tsx') ? [path] : [];
  });
}

describe('UI feedback', () => {
  it('never uses the browser alert/confirm dialogs (UI audit U13)', () => {
    const offenders = componentFiles(join(__dirname, '../components'))
      .filter((file) => /(^|[^\w.])(window\.)?(alert|confirm)\(/m.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('shows Supabase sign-in errors in Vietnamese', () => {
    expect(localizeAuthError('Invalid login credentials')).toBe('Email hoặc mật khẩu không đúng.');
    expect(localizeAuthError('Email rate limit exceeded')).toMatch(/quá nhiều lần/);
    expect(localizeAuthError('TypeError: Failed to fetch')).toMatch(/Không kết nối được máy chủ/);
    expect(localizeAuthError('Mật khẩu tạm đã hết hạn.')).toBe('Mật khẩu tạm đã hết hạn.');
  });
});
