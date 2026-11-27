// A stand-in for an agent runtime in a desktop-qa scratch setup (scripts/desktop-qa.mjs). It costs
// nothing: no model runs. On its run's task it starts the task, keeps four files as run artifacts
// (an image, a text file, a PDF and a ZIP), commits one file on a branch and sends the work for
// review. Its arguments: the scratch folder, then whatever swarmupd adds. It ignores the prompt.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';

process.stdin.resume();
process.stdin.on('data', () => {});
const top = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2];
const log = (m) => appendFileSync(join(dir, 'agent.log'), `${new Date().toISOString()} ${m}\n`);
const cli = join(top, 'packages', 'cli', 'dist', 'main.js');
const sw = (...args) =>
  execFileSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    env: process.env,
    windowsHide: true,
  });
const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();

const done = (result) => {
  console.log(JSON.stringify({ type: 'result', subtype: 'success', result }));
};

/** The run's work on `task`: start it, keep the files, commit on a branch, send it for review. */
function work(task, run) {
  try {
    sw('start', task, 'qa stand-in');
  } catch (err) {
    log(`start: ${err.message.split('\n')[0]}`);
  }
  const out = join(process.env.SWARMUP_SCRATCH, 'artifacts');
  mkdirSync(out, { recursive: true });
  copyFileSync(join(top, 'packages', 'desktop', 'build', 'icon.png'), join(out, 'home.png'));
  writeFileSync(join(out, 'notes.txt'), `Checked ${task}.\nEverything shows.\n`);
  writeFileSync(
    join(out, 'report.pdf'),
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
  );
  writeFileSync(join(out, 'bundle.zip'), Buffer.from('504b0506' + '00'.repeat(18), 'hex'));
  // One commit on a branch of the run's checkout. A rework run adds a line, so it always has
  // something new to commit.
  const cwd = process.cwd();
  const branch = `qa/${task.toLowerCase()}`;
  git(cwd, 'checkout', '-q', '-B', branch);
  appendFileSync(join(cwd, `${task.toLowerCase()}.md`), `Run ${run} of the qa stand-in.\n`);
  git(cwd, 'add', '-A');
  git(cwd, '-c', 'user.name=QA', '-c', 'user.email=qa@example.com', 'commit', '-q', '-m', task);
  const sha = git(cwd, 'rev-parse', '--short', 'HEAD');
  log(sw('review', task, `${sha} on branch ${branch}: done by the qa stand-in, files kept`));
  done('done');
}

try {
  const run = process.env.SWARMUP_RUN;
  const record = JSON.parse(readFileSync(join(dir, 'state', 'runs', `${run}.json`), 'utf8'));
  log(`run ${run} ${process.env.SWARMUP_AGENT} on ${record.task} in ${process.cwd()}`);
  if (record.task) work(record.task, run);
  else {
    // A wake for an inbox item with no task, such as a verdict to read: nothing to do.
    log('no task: nothing to do');
    done('nothing to do');
  }
} catch (err) {
  log(`error: ${err.stack}`);
  process.exitCode = 1;
}
setTimeout(() => process.exit(), 200);
