import React from 'react';
import { act, create } from 'react-test-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  buildClientRequestId,
  rpcWithClientRequestId,
  stableStringify,
} from '../services/clientRequestKey';
import { useMutation } from '../hooks/useMutation';

const originalAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
beforeAll(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
afterAll(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = originalAct; });

describe('duplicate key for a save', () => {
  it('gives the same key for the same content, whatever the field order', () => {
    expect(stableStringify({ b: 1, a: { d: [1, 2], c: undefined } })).toBe('{"a":{"d":[1,2]},"b":1}');
    expect(buildClientRequestId('seed', { amount: 100, type: 'deposit' }))
      .toBe(buildClientRequestId('seed', { type: 'deposit', amount: 100 }));
  });

  it('gives a new key when the content or the form changes', () => {
    const key = buildClientRequestId('seed', { amount: 100 });
    expect(buildClientRequestId('seed', { amount: 101 })).not.toBe(key);
    expect(buildClientRequestId('other', { amount: 100 })).not.toBe(key);
    expect(key.length).toBeLessThan(200);
  });
});

describe('sending the key', () => {
  it('adds the key only when there is one', async () => {
    const rpc = vi.fn(async () => ({ data: 'id', error: null }));
    await rpcWithClientRequestId({ rpc }, 'create_task_with_checklist', { p_title: 'A' });
    await rpcWithClientRequestId({ rpc }, 'create_task_with_checklist', { p_title: 'A' }, { clientRequestId: 'k' });
    expect(rpc.mock.calls).toEqual([
      ['create_task_with_checklist', { p_title: 'A' }],
      ['create_task_with_checklist', { p_title: 'A', p_client_request_id: 'k' }],
    ]);
  });

  it('sends again without the key while the database update is not applied yet', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'not found' } })
      .mockResolvedValueOnce({ data: 'id', error: null });
    const result = await rpcWithClientRequestId({ rpc }, 'record_booking_payment', { p_amount: 1 }, { clientRequestId: 'k' });
    expect(result).toEqual({ data: 'id', error: null });
    expect(rpc).toHaveBeenLastCalledWith('record_booking_payment', { p_amount: 1 });
  });

  it('does not send again for other errors', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: 'P0001', message: 'not authorized' } }));
    const result = await rpcWithClientRequestId({ rpc }, 'record_booking_payment', { p_amount: 1 }, { clientRequestId: 'k' });
    expect(result.error?.message).toBe('not authorized');
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('useMutation keeps the key until a save succeeds', () => {
  async function mountHook() {
    let api!: ReturnType<typeof useMutation>;
    function Probe() { api = useMutation(); return null; }
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<Probe />); });
    return { api: () => api, unmount: () => act(async () => tree.unmount()) };
  }

  it('reuses the key after an error and after a save reported as not done', async () => {
    const hook = await mountHook();
    const content = { amount: 100 };
    const keys: (string | undefined)[] = [];
    await act(async () => {
      await hook.api().runMutation(async () => {
        keys.push(hook.api().requestOptions(content).clientRequestId);
        throw new Error('Failed to fetch');
      });
    });
    await act(async () => {
      await hook.api().runMutation(async () => {
        keys.push(hook.api().requestOptions(content).clientRequestId);
        return false;
      });
    });
    await act(async () => {
      await hook.api().runMutation(async () => {
        keys.push(hook.api().requestOptions(content).clientRequestId);
      });
    });
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    // After the successful save, the same content gets a new key.
    expect(hook.api().requestOptions(content).clientRequestId).not.toBe(keys[0]);
    await hook.unmount();
  });
});
