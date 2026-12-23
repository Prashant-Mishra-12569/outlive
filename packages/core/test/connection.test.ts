import { rpc } from '@stellar/stellar-sdk';
import { afterEach, expect, test, vi } from 'vitest';
import { connect } from '../src/index.js';

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
const [first, second] = ['https://first.example', 'https://second.example'] as const;
const healthy = { status: 'healthy' } as rpc.Api.GetHealthResponse;

test('a question that got lost is asked again, and only a line that stays broken stops', async () => {
  vi.useFakeTimers();
  const health = vi.spyOn(rpc.Server.prototype, 'getHealth').mockRejectedValueOnce(new Error('lost')).mockResolvedValue(healthy);
  const found = connect([first]);
  await vi.runAllTimersAsync();
  expect((await found).serverURL.toString()).toContain('first.example');
  expect(health).toHaveBeenCalledTimes(2);

  health.mockReset().mockRejectedValue(new Error('broken'));
  const none = expect(connect([first, second])).rejects.toMatchObject({ code: 'NO_CONNECTION' });
  await vi.runAllTimersAsync();
  await none;
  expect(health).toHaveBeenCalledTimes(6);
});

test('a connection that is silent does not hold up the next one', async () => {
  vi.useFakeTimers();
  vi.spyOn(rpc.Server.prototype, 'getHealth').mockReturnValueOnce(new Promise(() => {})).mockResolvedValue(healthy);
  const found = connect([first, second]);
  await vi.runAllTimersAsync();
  expect((await found).serverURL.toString()).toContain('second.example');
});
