import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../components/common/ErrorBoundary';

const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
const env = import.meta.env as Record<string, unknown> | undefined;
const devKey = 'DEV';
const hadDev = env ? Object.prototype.hasOwnProperty.call(env, devKey) : false;
const originalDev = env?.[devKey];
beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  if (env && !env[devKey]) env[devKey] = 'true';
});
afterAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = originalAct;
  if (env) {
    if (!hadDev) delete env[devKey];
    else env[devKey] = originalDev;
  }
});

const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
afterEach(() => consoleError.mockClear());

let shouldThrow = true;
function Flaky() {
  if (shouldThrow) throw new Error('render failure');
  return <p>Nội dung ổn</p>;
}

const text = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());

async function render(node: React.ReactElement) {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(node); });
  return tree;
}

describe('ErrorBoundary', () => {
  it('replaces a crashed view with a recoverable message instead of a blank page', async () => {
    shouldThrow = true;
    const tree = await render(<ErrorBoundary scope="view" resetKey="tasks"><Flaky /></ErrorBoundary>);
    expect(tree.root.findByProps({ role: 'alert' })).toBeDefined();
    expect(text(tree)).toContain('Màn hình này đang gặp lỗi');
    expect(consoleError.mock.calls.some((call) => String(call[0]).includes('[LOM] view crashed'))).toBe(true);

    shouldThrow = false;
    const retry = tree.root.findAll((node) => node.type === 'button' && node.children.includes('Thử lại'))[0];
    await act(async () => retry.props.onClick());
    expect(text(tree)).toContain('Nội dung ổn');
  });

  it('retries automatically when the user switches to another view', async () => {
    shouldThrow = true;
    const tree = await render(<ErrorBoundary scope="view" resetKey="tasks"><Flaky /></ErrorBoundary>);
    expect(text(tree)).toContain('Màn hình này đang gặp lỗi');

    shouldThrow = false;
    await act(async () => tree.update(<ErrorBoundary scope="view" resetKey="bookings"><Flaky /></ErrorBoundary>));
    expect(text(tree)).toContain('Nội dung ổn');
  });

  it('offers a page reload for an app-level crash', async () => {
    shouldThrow = true;
    const tree = await render(<ErrorBoundary scope="app"><Flaky /></ErrorBoundary>);
    expect(text(tree)).toContain('Ứng dụng gặp lỗi');
    const labels = tree.root.findAllByType('button').map((button) => button.children.join(''));
    expect(labels).toEqual(['Tải lại trang']);
  });
});
