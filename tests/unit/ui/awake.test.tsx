// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import { useAwake } from '../../../src/ui/awake.ts';

const host = document.createElement('div');
const update = vi.fn();
function Screen() {
  useAwake(true, update);
  return null;
}
afterEach(() => {
  render(null, host);
  Reflect.deleteProperty(navigator, 'wakeLock');
  vi.restoreAllMocks();
  update.mockClear();
});

test('[BC-STEPS-AWAKE] entering and leaving the bike computer while the OS decides releases the late lock once', async () => {
  let answer!: (lock: EventTarget) => void;
  const request = new Promise<EventTarget>(resolve => { answer = resolve; });
  const acquire = vi.fn(() => request);
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: acquire } });
  await act(() => render(<Screen />, host));
  document.dispatchEvent(new Event('visibilitychange'));
  expect(acquire).toHaveBeenCalledTimes(1);
  await act(() => render(null, host));
  const release = vi.fn(async () => {});
  await act(async () => { answer(Object.assign(new EventTarget(), { release })); await request; });
  expect(release).toHaveBeenCalledOnce();
  expect(update).not.toHaveBeenCalled();
});

test('[AH-DAY-BRIEF] hiding a bike computer releases the lock and returning does not switch it back on', async () => {
  const release = vi.fn(async () => {});
  const acquire = vi.fn(async () => Object.assign(new EventTarget(), { release }));
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: acquire } });
  await act(async () => { render(<Screen />, host); });
  expect(update).toHaveBeenCalledWith('on');
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(update).toHaveBeenLastCalledWith('off');
  expect(release).toHaveBeenCalledOnce();
  visibility.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(acquire).toHaveBeenCalledTimes(1);
});
