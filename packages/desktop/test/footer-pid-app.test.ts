// @vitest-environment happy-dom
// The whole app, rendered: the sidebar footer names the swarmupd that answers. After a restart,
// such as Restart swarmupd in Automation, the event stream reconnects to a new process and the
// footer reads the app info again, so it shows the new pid instead of the dead one.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { App } from '../ui/src/App';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

type Handler = (m: unknown) => void;

let root: Root | undefined;
let box: HTMLDivElement;
let pid: number;
let infoCalls: number;
let status: Handler[];

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  pid = 4100;
  infoCalls = 0;
  status = [];
  const off = (): (() => void) => () => {};
  window.swarmup = {
    info: async () => {
      infoCalls++;
      return { pid, port: 1, version: 'test', me: 'human:dawid' };
    },
    setupStatus: async () => ({ needed: false }),
    desktop: async () => ({ ok: false }),
    update: async () => ({ ok: false }),
    onService: off,
    onUpdate: off,
    onEvent: off,
    onStatus: (fn: Handler) => {
      status.push(fn);
      return () => {
        status = status.filter((h) => h !== fn);
      };
    },
    onNavigate: off,
    call: async () => ({ ok: true, data: [] }),
  } as unknown as NonNullable<Window['swarmup']>;
  box = document.createElement('div');
  document.body.append(box);
  root = createRoot(box);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  box.remove();
  delete window.swarmup;
});

async function settle(ms = 0): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

async function send(m: unknown): Promise<void> {
  act(() => status.forEach((h) => h(m)));
  await settle(50);
}

const footer = (): string => box.textContent ?? '';

it('shows the new swarmupd pid after a restart', async () => {
  act(() => root!.render(createElement(App)));
  await settle();
  await send({ connected: true, pid: 4100, port: 1 });
  expect(footer()).toContain('swarmupd · pid 4100');
  const before = infoCalls;

  // The same process reconnecting reads nothing again.
  await send({ connected: false, error: 'gone' });
  await send({ connected: true, pid: 4100, port: 1 });
  expect(infoCalls).toBe(before);

  // A restart: the old process is gone and the stream reconnects to a new one.
  pid = 5200;
  await send({ connected: false, error: 'gone' });
  await send({ connected: true, pid: 5200, port: 2 });
  expect(footer()).toContain('swarmupd · pid 5200');
  expect(footer()).not.toContain('pid 4100');
});
