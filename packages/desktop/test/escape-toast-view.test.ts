// @vitest-environment happy-dom
// Escape closes the task panel as it closes a dialog, but not while a dialog is open on top or
// when the key went to a text field. A toast without an action lets clicks through to what is
// under it, such as a dialog's Save; one with an action stays clickable. Found by driving the
// app with real input (scripts/desktop-qa.mjs).
import { act, createElement } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Nav } from '../ui/src/App';
import { Toaster, improveFiled, toast } from '../ui/src/components';
import type { Task, TaskDetail } from '../ui/src/types';
import { TaskPanel } from '../ui/src/views/TaskPanel';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const answers = new Map<string, unknown>();
let root: Root | undefined;
let box: HTMLDivElement;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  answers.clear();
  const off = (): (() => void) => () => {};
  window.swarmup = {
    call: (method: string, path: string) =>
      Promise.resolve({
        ok: true,
        data: method === 'GET' ? (answers.get(path.split('?')[0]!) ?? []) : { events: [] },
      }),
    info: () => Promise.resolve({ me: 'human:dawid', pid: 1, roots: [] }),
    onService: off,
    onEvent: off,
    onStatus: off,
    onNavigate: off,
  } as unknown as NonNullable<Window['swarmup']>;
  box = document.createElement('div');
  document.body.append(box);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  box.remove();
  document.body.innerHTML = '';
  delete window.swarmup;
});

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function mount(el: ReactElement): Promise<void> {
  root = createRoot(box);
  await act(async () => root!.render(el));
  await settle();
}

const nav = (): Nav => ({ me: 'human:dawid', openTask: vi.fn(), go: vi.fn() });

const task: Task = {
  id: 'AO-0300',
  root: 'r',
  title: 'Fix the login page',
  type: 'task',
  priority: 'p2',
  status: 'todo',
  owner: null,
  claimedBy: null,
  leaseUntil: null,
  reviewer: null,
  waitingOn: null,
  checkpoint: null,
  updatedAt: '2026-11-05T10:00:00Z',
};

async function panel(): Promise<() => void> {
  const detail: TaskDetail = { task, body: '', events: [] };
  answers.set(`/api/tasks/${encodeURIComponent('r/AO-0300')}`, detail);
  const onClose = vi.fn();
  await mount(createElement(TaskPanel, { id: 'r/AO-0300', nav: nav(), onClose }));
  return onClose;
}

async function escape(target: EventTarget = document.body): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}

describe('Escape and the task panel', () => {
  it('closes the panel', async () => {
    const onClose = await panel();
    await escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves it open when the key went to a text field', async () => {
    const onClose = await panel();
    const field = box.querySelector('textarea, input');
    expect(field).not.toBeNull();
    await escape(field!);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes it when the key went to a checkbox, which holds no typing', async () => {
    const onClose = await panel();
    const box2 = document.createElement('input');
    box2.type = 'checkbox';
    box.querySelector('textarea')!.parentElement!.append(box2);
    await escape(box2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('leaves it open while a field in the panel holds text, such as a comment not sent', async () => {
    const onClose = await panel();
    const comment = box.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        comment,
        'half a thought',
      );
      comment.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await escape();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves it open while a dialog is open on top', async () => {
    const onClose = await panel();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.append(dialog);
    await escape();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('toasts', () => {
  it('let clicks through without an action and stay clickable with one', async () => {
    await mount(createElement(Toaster));
    await act(async () => {
      toast('Promoted engineer-tests-first');
      toast('Moved to done', { action: { label: 'Undo', run: () => {} } });
    });
    const shown = [...document.querySelectorAll('[role="status"]')];
    expect(shown).toHaveLength(2);
    expect(shown[0]!.className).toContain('pointer-events-none');
    expect(shown[1]!.className).toContain('pointer-events-auto');
  });
});

describe('the improvement toast', () => {
  it('names who works the task', () => {
    expect(improveFiled({ id: 'QA-0009', owner: 'claude:improver' })).toBe(
      'Filed QA-0009 for the improver',
    );
    expect(improveFiled({ id: 'QA-0009', owner: 'human:tester' })).toBe(
      'Filed QA-0009 for you: no improver is configured here',
    );
  });
});
