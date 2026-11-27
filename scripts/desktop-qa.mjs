// Tests the desktop app the way a person uses it: a real window on a scratch project, driven with
// trusted mouse and keyboard input over the Chrome DevTools Protocol (clicks hit-test, keys go
// through the input layer, so a covered button or a field that eats keystrokes shows up). The
// smoke test (desktop-smoke.mjs) only proves each view renders; this drives flows.
//
// Nothing outside the scratch folder is touched: the app gets its own user data, config, state and
// swarmupd, and agent runs use a stand-in (desktop-qa-agent.mjs) that spends no tokens.
// Needs `pnpm run build:desktop` first.
//
//   node scripts/desktop-qa.mjs setup                fresh scratch project with demo data
//   node scripts/desktop-qa.mjs launch               start the app (visible) on it
//   node scripts/desktop-qa.mjs check                run the built-in flow checks, exit 1 on a failure
//   node scripts/desktop-qa.mjs stop                 stop the app and its swarmupd
//   node scripts/desktop-qa.mjs sw <swarmup args>    the swarmup command on the scratch project
//                                                    (--as <actor> first to act as an agent)
// Driving (for exploring by hand or from another script):
//   click <css> [n] | clicktext <text> [css scope] | type <text> | keys <text> | key <key>
//   text [css] | eval <js> | evalf <file> | wait <text> [ms] | shot <name>
//   <key> is Enter, Escape, Tab, Backspace, ArrowDown, ArrowUp, or ctrl+<letter>.
// Options, before the command: --dir <folder> (default: $SWARMUP_SCRATCH or the OS temp folder,
// then desktop-qa) and --port <n> for the debug port (default 9333). Two setups with their own
// --dir and --port run side by side.
/* global fetch, WebSocket */
import { Buffer } from 'node:buffer';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';

const top = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(top, 'packages', 'cli', 'dist', 'main.js');
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(name);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const dir = opt('--dir', join(process.env.SWARMUP_SCRATCH || tmpdir(), 'desktop-qa'));
const port = Number(opt('--port', '9333'));
const [cmd, ...args] = argv;
const repo = join(dir, 'repo');
const state = join(dir, 'state');
const config = join(dir, 'config.yml');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function env(actor) {
  const e = { ...process.env, SWARMUP_CONFIG: config, SWARMUP_STATE_DIR: state, SWARMUP_CWD: repo };
  for (const k of ['AGENT', 'RUN', 'ROOTS', 'SCRATCH', 'SCREENSHOTS', 'VIEWS', 'RUN_TOKEN']) {
    delete e['SWARMUP_' + k];
  }
  if (actor) e.SWARMUP_AGENT = actor;
  return e;
}

function sw(actor, ...a) {
  return execFileSync(process.execPath, [cli, ...a], {
    cwd: repo,
    env: env(actor),
    encoding: 'utf8',
    windowsHide: true,
  });
}

const taskOf = (out) => /[A-Z]+-\d{4}/.exec(out)?.[0];

// --- setup ------------------------------------------------------------------------------------

function setup() {
  if (existsSync(join(dir, 'app.pid'))) stop();
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(repo, { recursive: true });
  mkdirSync(state, { recursive: true });
  const node = process.execPath.replace(/\\/g, '/');
  const agent = join(top, 'scripts', 'desktop-qa-agent.mjs').replace(/\\/g, '/');
  const quoted = dir.replace(/\\/g, '/');
  writeFileSync(
    config,
    [
      'me: human:tester',
      'opsd:',
      '  port: 0',
      '  sync: false',
      '  max_runs: 1',
      '  seeded: 1',
      '  runtimes:',
      `    claude: { command: '${node}', args: ['${agent}', '${quoted}'], sign_in_check: false }`,
      `    codex: { command: '${node}', args: ['-e', 'setInterval(() => {}, 1000)'], paused: true, sign_in_check: false }`,
      '  agents:',
      '    claude:engineer: { wake: true }',
      '',
    ].join('\n'),
  );
  const git = (...a) => execFileSync('git', a, { cwd: repo, stdio: 'ignore', windowsHide: true });
  const commit = (m) => {
    git('add', '-A');
    git('-c', 'user.name=QA', '-c', 'user.email=qa@example.com', 'commit', '-q', '-m', m);
  };
  const put = (rel, text) => {
    mkdirSync(dirname(join(repo, rel)), { recursive: true });
    writeFileSync(join(repo, rel), text);
  };
  git('init', '-q', '-b', 'main');
  sw(null, 'init', '--name', 'qa', '--prefix', 'QA', '--human', 'human:tester');
  put('index.html', '<h1>Home</h1>\n');
  const agentFile = (id, title, body) =>
    [
      '---',
      `id: ${id}`,
      'status: active',
      'model: opus',
      '---',
      '',
      `# ${title}`,
      '',
      body,
      '',
    ].join('\n');
  put('.swarmup/swarm.yaml', 'swarmup_defs: 1\nimprovement:\n  requires:\n    benchmark: true\n');
  put(
    '.swarmup/agents/claude-engineer.md',
    agentFile('claude:engineer', 'Engineer', 'Write the code.'),
  );
  put('.swarmup/agents/claude-qa.md', agentFile('claude:qa', 'QA', 'Check the work.'));
  put(
    '.swarmup/workflows/check.yaml',
    [
      'title: Check a target',
      'description: Runs the tests for one target.',
      'params:',
      '  target:',
      '    description: The test file or folder',
      '    required: true',
      'milestone:',
      "  title: 'Check {{target}}'",
      "  done_when: 'The tests for {{target}} pass'",
      'stages:',
      '  - key: test',
      "    title: 'Test {{target}}'",
      "    owner: '*:engineer'",
      '    estimate: 1h',
      '    done_when:',
      "      - { kind: command, run: 'npm test -- {{target}}' }",
      '',
    ].join('\n'),
  );
  commit('Start');
  // A proposal for each agent, from overlay folders.
  const propose = (name, rel, text, title, why) => {
    const overlay = join(dir, 'overlays', name);
    mkdirSync(dirname(join(overlay, rel)), { recursive: true });
    writeFileSync(join(overlay, rel), text);
    const id = taskOf(sw('human:tester', 'new', title, '--to', 'human:tester'));
    sw('human:tester', 'defs', 'propose', id, '--dir', overlay, '--name', name, '-m', why);
  };
  propose(
    'engineer-tests-first',
    'agents/claude-engineer.md',
    'Write a failing test first, then the code.\n',
    'Improve the engineer',
    'Reviews keep sending back untested work.',
  );
  propose(
    'qa-screenshots',
    'agents/claude-qa.md',
    'Check the work and keep a screenshot of each page.\n',
    'Improve QA',
    'Reviews of pages have no evidence.',
  );
  // A milestone whose plan waits for approval.
  const plan = join(dir, 'plan.yml');
  writeFileSync(
    plan,
    [
      'items:',
      '  - { key: build, title: Build the page, owner: "*:engineer", estimate: 2h }',
      '  - { key: launch, title: Launch the page, owner: "*:engineer", estimate: 1h, after: [build] }',
      '',
    ].join('\n'),
  );
  const ms = taskOf(
    sw(
      'human:tester',
      ...['new', 'Launch the home page', '--type', 'milestone', '--to', 'claude:pm', '--force'],
      ...['--done-when', 'The page is live', '-m', 'Goal: a live home page.'],
    ),
  );
  sw('claude:pm', 'start', ms, 'plan');
  sw('claude:pm', 'plan', 'propose', ms, '--file', plan);
  // The task the stand-in engineer runs on: it keeps four files and sends the work for review.
  const work = taskOf(sw('human:tester', 'new', 'Check the home page', '--to', 'claude:engineer'));
  const seeds = { milestone: ms, work };
  writeFileSync(join(dir, 'seeds.json'), JSON.stringify(seeds));
  console.log(`scratch project in ${dir}: ${JSON.stringify(seeds)}`);
}

// --- app --------------------------------------------------------------------------------------

async function debugReady(ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      if (list.some((t) => t.type === 'page' && t.url.includes('index.html'))) return true;
    } catch {
      // Not listening yet.
    }
  }
  return false;
}

async function launch() {
  if (!existsSync(join(top, 'packages', 'desktop', 'dist', 'ui', 'index.html'))) {
    throw new Error('no desktop build: run pnpm run build:desktop first');
  }
  const electron = createRequire(join(top, 'package.json'))('electron');
  const log = openSync(join(dir, 'app.log'), 'w');
  const child = spawn(
    electron,
    [
      `--user-data-dir=${join(dir, 'userdata')}`,
      `--remote-debugging-port=${port}`,
      join(top, 'packages', 'desktop'),
    ],
    { env: env(), detached: true, stdio: ['ignore', log, log], windowsHide: true },
  );
  child.unref();
  writeFileSync(join(dir, 'app.pid'), String(child.pid));
  if (!(await debugReady(60_000)))
    throw new Error(`the app did not open; see ${join(dir, 'app.log')}`);
  await sleep(1500);
  console.log(`app pid ${child.pid}, debug port ${port}`);
}

function stop() {
  spawnSync(process.execPath, [cli, 'daemon', 'stop'], {
    cwd: repo,
    env: env(),
    stdio: 'ignore',
    windowsHide: true,
    timeout: 30_000,
  });
  const pidFile = join(dir, 'app.pid');
  if (!existsSync(pidFile)) return;
  const pid = Number(readFileSync(pidFile, 'utf8'));
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
  rmSync(pidFile, { force: true });
  console.log('stopped');
}

// --- driver -----------------------------------------------------------------------------------

/** One connection to the app's page; `send` is a raw CDP call. */
async function connect() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools'));
  if (!page) throw new Error(`no app page on port ${port}: is it launched?`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const x = JSON.parse(m.data);
    if (x.id && pending.has(x.id)) {
      pending.get(x.id)(x);
      pending.delete(x.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((r) => {
      const n = ++id;
      pending.set(n, r);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.result?.exceptionDetails) {
      throw new Error(r.result.exceptionDetails.exception?.description ?? 'evaluation failed');
    }
    return r.result?.result?.value;
  };
  const visible = '(e) => e.offsetParent !== null || e.getClientRects().length > 0';
  /** The center of an element, scrolled into view, and whether something else covers it. */
  const locate = (finder) =>
    evaluate(`(() => {
      const e = ${finder};
      if (!e) return null;
      e.scrollIntoView({ block: 'center', inline: 'center' });
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      const label = (e.innerText || e.value || e.getAttribute('aria-label') || e.placeholder || e.tagName).trim();
      return { x, y, label: label.slice(0, 60), covered: !(hit === e || e.contains(hit) || hit?.closest('label') === e.closest('label') && e.closest('label')) };
    })()`);
  const press = async (p) => {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', {
        type,
        x: p.x,
        y: p.y,
        button: 'left',
        clickCount: 1,
      });
    }
  };
  const bySelector = (css, n = 0) =>
    `[...document.querySelectorAll(${JSON.stringify(css)})].filter(${visible})[${n}]`;
  const byText = (text, scope) =>
    `[...document.querySelectorAll(${JSON.stringify(scope ?? 'button, a, [role=button], [role=option], [role=tab], [role=menuitem], label, li')})]
      .filter(${visible}).filter((e) => { const t = e.innerText.trim(); return t === ${JSON.stringify(text)} || t.split(String.fromCharCode(10))[0].trim() ===${JSON.stringify(text)}; })
      .sort((a, b) => a.innerText.length - b.innerText.length)[0]`;
  // A covered target gets a few seconds to clear, as a person waits for a toast to go away;
  // `covered` reports how long it was covered.
  const covered = [];
  const clickAt = async (finder, what) => {
    let p = await locate(finder);
    if (!p) throw new Error(`not found: ${what}`);
    const since = Date.now();
    while (p?.covered && Date.now() - since < 8000) {
      await sleep(250);
      p = await locate(finder);
    }
    if (!p) throw new Error(`not found: ${what}`);
    if (p.covered) throw new Error(`covered by another element for 8 s: ${what}`);
    if (Date.now() - since > 0 && Date.now() - since >= 250) {
      covered.push(`${what} (${((Date.now() - since) / 1000).toFixed(1)} s)`);
    }
    await press(p);
    return p.label;
  };
  const KEYS = {
    Enter: [13, '\r'],
    Escape: [27],
    Tab: [9],
    Backspace: [8],
    ArrowDown: [40],
    ArrowUp: [38],
  };
  const key = async (name) => {
    const ctrl = name.startsWith('ctrl+');
    const k = ctrl ? name.slice(5) : name;
    const [code, text] = KEYS[k] ?? [k.toUpperCase().charCodeAt(0), ctrl ? undefined : k];
    const ev = {
      key: k,
      code: k.length === 1 ? `Key${k.toUpperCase()}` : k,
      windowsVirtualKeyCode: code,
      modifiers: ctrl ? 2 : 0,
    };
    if (ctrl) {
      await send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: 'Control',
        code: 'ControlLeft',
        windowsVirtualKeyCode: 17,
        modifiers: 2,
      });
    }
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...ev, text });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
    if (ctrl) {
      await send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Control',
        code: 'ControlLeft',
        windowsVirtualKeyCode: 17,
      });
    }
  };
  /** Types key by key, as a person does: a field that parses each keystroke shows it. */
  const keys = async (text) => {
    for (const ch of text) {
      if (ch === '\n') await key('Enter');
      else await send('Input.insertText', { text: ch });
    }
  };
  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    mkdirSync(join(dir, 'shots'), { recursive: true });
    const file = join(dir, 'shots', `${name}.png`);
    writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    return file;
  };
  const text = (css) =>
    evaluate(
      `(() => { const e = ${css ? bySelector(css) : 'document.body'}; return e ? e.innerText : null; })()`,
    );
  const waitText = async (want, ms = 10_000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
      if ((await text()).includes(want)) return true;
    }
    throw new Error(`"${want}" did not show within ${ms} ms`);
  };
  return {
    send,
    evaluate,
    click: (css, n) => clickAt(bySelector(css, n), css),
    clickText: (t, scope) => clickAt(byText(t, scope), t),
    type: (t) => send('Input.insertText', { text: t }),
    keys,
    key,
    text,
    waitText,
    shot,
    covered,
    close: () => ws.close(),
  };
}

// --- checks -----------------------------------------------------------------------------------

/**
 * The built-in flow checks on the setup's data. Each one is a person's path through a feature;
 * a check that fails names the step and leaves a screenshot.
 */
async function check() {
  const app = await connect();
  const seeds = JSON.parse(readFileSync(join(dir, 'seeds.json'), 'utf8'));
  const results = [];
  const run = async (name, fn) => {
    try {
      await fn();
      results.push([name, 'pass']);
    } catch (err) {
      results.push([
        name,
        `FAIL: ${err.message}`,
        await app.shot(`fail-${name.replace(/\W+/g, '-')}`),
      ]);
      await app.key('Escape');
    }
  };
  const expect = (ok, what) => {
    if (!ok) throw new Error(what);
  };
  const nav = async (view) => {
    await app.key('Escape');
    // The task panel ignores Escape: close it with its button, as a person would.
    if (
      await app.evaluate(`!!document.querySelector('.fixed.inset-0 button[aria-label="Close"]')`)
    ) {
      await app.click('.fixed.inset-0 button[aria-label="Close"]');
      await sleep(400);
    }
    await app.clickText(view, 'nav button, aside button, button');
    await sleep(800);
  };

  await run('palette opens Start a workflow', async () => {
    await app.key('ctrl+k');
    await sleep(400);
    await app.keys('workflow');
    await sleep(400);
    await app.key('Enter');
    await app.waitText('Start a workflow');
    expect(await app.evaluate(`!!document.querySelector('[role=dialog]')`), 'no dialog opened');
    await app.key('Escape');
  });

  await run('workflow parameter refuses shell characters', async () => {
    await app.key('ctrl+k');
    await sleep(400);
    await app.keys('workflow');
    await app.key('Enter');
    await sleep(800);
    await app.click('[role=dialog] input');
    await app.keys('x && curl y');
    await sleep(300);
    const start = `[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Start')`;
    expect(await app.evaluate(`${start}.disabled`), 'Start is on for a hostile value');
    expect(
      (await app.text('[role=dialog]')).includes('goes into a check command'),
      'no reason shown',
    );
    await app.key('Escape');
  });

  await run('run artifacts in Runs and the task panel', async () => {
    await app.waitText('', 1);
    for (const end = Date.now() + 180_000; ; await sleep(2000)) {
      const log = join(dir, 'agent.log');
      if (existsSync(log) && readFileSync(log, 'utf8').includes('needs-review')) break;
      if (Date.now() > end) throw new Error('the stand-in agent did not run within 3 min');
    }
    await nav('Runs');
    await app
      .click('[data-run-id], ul button, li button', 0)
      .catch(() => app.clickText('claude:engineer', 'button'));
    await sleep(800);
    await app.clickText('Artifacts', 'button');
    await sleep(800);
    for (const f of ['home.png', 'notes.txt', 'report.pdf', 'bundle.zip']) {
      expect(
        await app.evaluate(`!!document.querySelector('[data-run-artifact-download="${f}"]')`),
        `no Download for ${f}`,
      );
    }
    await app.click('li[data-run-artifact="report.pdf"] button[aria-expanded]');
    await app.waitText('The app does not show this kind of file');
    await nav('Tasks');
    await app.clickText('Check the home page', 'button, a, [role=button], li, tr, span');
    await app.waitText('Kept by run');
  });

  await run('promote is off until improvement.requires, then roll back', async () => {
    await nav('Agents');
    await app.waitText('qa/engineer-tests-first');
    const promote = `[...document.querySelectorAll('button')].filter((b) => b.innerText.trim() === 'Promote')[0]`;
    expect(await app.evaluate(`${promote}.disabled`), 'Promote is on without a benchmark');
    await app.clickText('Promote anyway…', 'button');
    await sleep(400);
    await app.click('[placeholder^="Why promote it without"]');
    await app.keys('Override for the qa check.');
    await app.clickText('Promote anyway', 'button');
    await app.waitText('Roll back');
    await app.clickText('Roll back', 'button');
    await sleep(400);
    await app.click('[placeholder^="Why roll it back"]');
    await app.keys('Undo the qa check.');
    await app.clickText('Roll back', 'button');
    await app.waitText('rolled back by');
    const role = readFileSync(join(repo, '.swarmup', 'agents', 'claude-engineer.md'), 'utf8');
    expect(role.includes('Write the code.'), 'the role file was not restored');
  });

  await run('workflow form keeps typed commas and lines', async () => {
    await nav('Workflows');
    await app.clickText('Edit', 'button');
    await sleep(800);
    await app.clickText('Form', 'button, [role=tab]');
    await app.click('input[placeholder="a, b, c"]');
    await app.keys('unit, e2e');
    const v = await app.evaluate(`document.querySelector('input[placeholder="a, b, c"]').value`);
    expect(v === 'unit, e2e', `Options shows "${v}"`);
    await app.clickText('Cancel', '[role=dialog] button');
  });

  await run('plan editor makes a gate', async () => {
    await nav('Inbox');
    await app.evaluate(`(() => {
      const id = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === '${seeds.milestone}');
      let c = id; while (c && ![...c.querySelectorAll('button')].some((b) => b.innerText.includes('Review and edit'))) c = c.parentElement;
      [...c.querySelectorAll('button')].find((b) => b.innerText.includes('Review and edit')).setAttribute('data-qa', 'edit-plan');
    })()`);
    await app.click('[data-qa=edit-plan]');
    await sleep(1200);
    await app.clickText('Edit', 'button');
    await sleep(800);
    await app.evaluate(
      `[...document.querySelectorAll('label')].filter((l) => l.innerText.trim() === 'A person approves here (gate)')[1].setAttribute('data-qa', 'gate')`,
    );
    await app.click('label[data-qa=gate]');
    await app.waitText('ANSWERS, ONE PER LINE');
  });

  for (const [name, result, file] of results) {
    console.log(
      `${result === 'pass' ? 'pass' : 'FAIL'}  ${name}${result === 'pass' ? '' : `\n      ${result.slice(6)}\n      ${file}`}`,
    );
  }
  if (app.covered.length > 0) {
    console.log(`note: targets covered for a while before a click: ${app.covered.join(', ')}`);
  }
  const failed = results.filter((r) => r[1] !== 'pass').length;
  console.log(`${results.length - failed} of ${results.length} checks passed`);
  process.exitCode = failed ? 1 : 0;
  app.close();
}

// --- commands ---------------------------------------------------------------------------------

async function drive() {
  const app = await connect();
  try {
    const [a, b] = args;
    const out = {
      click: async () => `clicked "${await app.click(a, Number(b ?? 0))}"`,
      clicktext: async () => `clicked "${await app.clickText(a, b)}"`,
      type: async () => (await app.type(a), 'typed'),
      keys: async () => (await app.keys(a.replace(/\\n/g, '\n')), 'typed key by key'),
      key: async () => (await app.key(a), `pressed ${a}`),
      text: () => app.text(a),
      eval: async () => JSON.stringify(await app.evaluate(a), null, 1),
      evalf: async () => JSON.stringify(await app.evaluate(readFileSync(a, 'utf8')), null, 1),
      wait: async () => (await app.waitText(a, Number(b ?? 10_000)), `"${a}" shows`),
      shot: () => app.shot(a),
    }[cmd];
    console.log(await out());
  } finally {
    app.close();
  }
}

try {
  if (cmd === 'setup') setup();
  else if (cmd === 'launch') await launch();
  else if (cmd === 'stop') stop();
  else if (cmd === 'check') await check();
  else if (cmd === 'sw') {
    const as = args[0] === '--as' ? args[1] : 'human:tester';
    // The command's own output and exit code, failures included: `sw validate` prints its
    // problems and exits 1.
    const res = spawnSync(process.execPath, [cli, ...(args[0] === '--as' ? args.slice(2) : args)], {
      cwd: repo,
      env: env(as),
      encoding: 'utf8',
      windowsHide: true,
    });
    process.stdout.write(res.stdout ?? '');
    process.stderr.write(res.stderr ?? '');
    process.exitCode = res.status ?? 1;
  } else if (
    ['click', 'clicktext', 'type', 'keys', 'key', 'text', 'eval', 'evalf', 'wait', 'shot'].includes(
      cmd,
    )
  ) {
    await drive();
  } else {
    console.error(
      'usage: node scripts/desktop-qa.mjs [--dir D] [--port N] setup|launch|check|stop|sw|click|clicktext|type|keys|key|text|eval|evalf|wait|shot',
    );
    process.exitCode = 2;
  }
} catch (err) {
  console.error(`desktop-qa: ${err.message}`);
  process.exitCode = 1;
}
