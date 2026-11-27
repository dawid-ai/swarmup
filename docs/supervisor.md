# Supervisor (swarmupd)

`swarmupd` runs once per machine. It starts agent runs, watches them, renews their claims, ends them
when they run over budget, runs schedules, wakes agents when work arrives, syncs the data roots, and
serves a local API for the desktop app. It replaces v1's `launch.sh`, `waitpids.sh` and `watch.sh`.

## Start and stop

```bash
swarmup daemon start            # in the background, no window; log in <state>/opsd.log
swarmup daemon status           # pid, port, version; exit 3 when not running
swarmup daemon stop             # runs keep going; the next swarmupd adopts them
swarmup daemon stop --kill-runs # also stop every run
swarmup daemon restart          # stop and start; live runs keep going and are adopted
swarmup daemon pause            # no new runs, schedules or merges until resumed; live runs and a merge under way finish
swarmup daemon resume
swarmup daemon run              # in this terminal, until Ctrl+C
```

On Windows, Node puts each child it starts into a job object that ends the child when `swarmupd`
exits, and starting runs detached would leave them without a console, so their own console tools
would open visible windows. `swarmupd` starts each run there through a hidden `cmd.exe` that runs a
small launcher (`node -e`, with a fixed command line). The job lets that shell's children break
away, so the launcher runs outside the job and keeps the hidden console when the job ends the
shell.

1. The launcher sends its PID to `swarmupd` over a named pipe with a random name.
2. `swarmupd` reads the launcher's creation time while it waits, and saves its PID, image and
   creation time in the run record (`shim_pid` keeps the shell's).
3. Only then does `swarmupd` send the command, its arguments, its environment and the prompt. The
   launcher starts the command as its own child, in a kill-on-close job, and forwards the prompt
   to its stdin.

No argument passes through a `cmd.exe` command line, except for a `.cmd` or `.bat` runtime, which
`cmd.exe` must read: there, an argument with `"`, `%`, `!`, CR or LF is refused at launch. If
`swarmupd` exits, aborts the launch or fails to record the launcher, the pipe closes and the launcher
exits without starting anything. Killing the launcher ends the command too. A stop gives a run
still launching up to 5 s to finish, then ends it here and releases its claim, so every run
handed to the next `swarmupd` names a launcher it can adopt by PID and creation time.

`GET /api/health` reports `runs_outlive`. Where it is false, `swarmupd` refuses a stop or restart
without `--kill-runs` while runs are live (exit 1, nothing changes), and Ctrl+C on
`swarmup daemon run` ends the runs and releases their claims.

A stop waits up to 15 s for the old process to exit. If it is still alive, the stop fails and a
restart starts no second `swarmupd`.

A start waits up to 75 s for the new `swarmupd` to answer while its process runs, and stops waiting
as soon as that process exits. Before it answers, `swarmupd` reads process creation times (its own for
the lock, a stale lock holder's, and those of the runs it adopts); on Windows each read starts
PowerShell, which a loaded machine can hold up to its 15 s timeout.

`swarmupd` is a process of its own, not part of the desktop app. Closing the app's window, or
**Quit SwarmUp** in its tray menu, leaves `swarmupd` running agents. To stop it as well, use
**Quit and stop swarmupd** in the tray, **Stop** in **Settings**, or `swarmup daemon stop`. A restart
from the tray (**Restart swarmupd**) or **Settings** (**Restart**) works like `swarmup daemon restart`:
live runs keep going and the new `swarmupd` adopts them. It reports the new pid and start time, or
says why it did not happen, such as a stop that timed out or live runs that cannot outlive
`swarmupd` and that you chose to keep.

A restart loads the code `swarmupd` starts from, which is not always the code just merged. The
installed app's `swarmupd` runs the app's own files (for example `C:\Program Files\SwarmUp`), so a
change merged into the engine repo goes live only with a new build of the app. **Settings** and
the tray tooltip show the running `swarmupd`'s pid, start time, version and build, and flag a build
older than the app installed now. After `swarmupd` merges a change to its own code (files under
`packages/supervisor/` or `packages/core/`, without tests and Markdown) into the engine repo, it
tells you once, in `#general` with a mention, that the running `swarmupd` does not have it yet: restart
it when it runs from the checkout it just built, build that checkout first when the build did not
run, or install a new build of the app when it runs the installed app.

A pause is `swarmupd.paused: true` in the user config, so it holds across restarts, and a stopped
`swarmupd` starts paused. While paused, `swarmupd` refuses every new run (wakes, schedules,
`swarmup launch`, **Run now**) with the reason in `swarmup waits`; helper runs of live runs still start.
No new merge of approved work starts either, so a person can work on the base without swarmupd
moving it; a merge under way finishes. Sync, notifications, presence and the API keep working.

The `swarmupd` command (`packages/supervisor/dist/main.js`) takes the same verbs. Start swarmupd from a
folder inside a data root, or list roots in the user config, so it finds the tasks.

State lives in `~/.swarmup/swarmupd/` (or `SWARMUP_STATE_DIR`) and is never committed:

| Path                  | Content                                                                                                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `opsd.json`           | pid, port and API token of the running swarmupd (mode `0600` on Linux and macOS)                                                                                                                                                                 |
| `opsd.lock`           | PID and creation time of the running swarmupd; one swarmupd per state folder, even when two start at once. A lock is replaced only when its holder is certainly gone; if swarmupd cannot tell, it refuses to start and names the file to delete. |
| `opsd.lock.takeover`  | held for a moment while a starter replaces a stale lock; never reclaimed automatically. If a start crashed while holding it, swarmupd refuses and names it.                                                                                      |
| `opsd.log`            | the supervisor's own log                                                                                                                                                                                                                         |
| `runs/<id>.json`      | one record per run: agent, task, pid, budget, tokens, outcome                                                                                                                                                                                    |
| `logs/<id>.log`       | the run's output (Claude `stream-json`, Codex `--json`)                                                                                                                                                                                          |
| `schedules.json`      | when each schedule last ran                                                                                                                                                                                                                      |
| `triggers.json`       | when each git trigger (`<root>/<name>`) last fired on this machine, or when this machine first saw it                                                                                                                                            |
| `hooks.log`           | one JSON line per webhook delivery, accepted or refused, with the reason; moves to `hooks.log.1` past 1 MB                                                                                                                                       |
| `hooks-seen.json`     | delivery ids and body hashes of the last 24 hours, so a replayed delivery does nothing                                                                                                                                                           |
| `hooks-listener.json` | where the inbound listener listens, or why it could not, while swarmupd runs                                                                                                                                                                     |
| `wake.json`           | which inbox items each waking agent was last started for                                                                                                                                                                                         |

## State on this PC

swarmupd keeps what only this PC's swarmupd needs in `state.db`, a SQLite file in its state folder
(`~/.swarmup/swarmupd`, or `SWARMUP_STATE_DIR`), for every project it runs. It is part of the
install and never in a project repo; tasks, events, decisions and the KB stay files in git.

- **Runs.** Each run record goes to the `runs` table as well as to its file in `runs/`. swarmupd
  imports the run files it lacks when it starts, then reads its runs from `state.db`, held in
  memory, and reads no run file again. `swarmup runs` and other CLI commands still read the files.
- **Bench results.** The attempts of each finished bench run swarmupd lists go to `bench_results`
  once a minute; `swarmup bench history` reads them. See
  [Benchmarks](benchmarks.md#history).
- **Merge state.** A task whose merge check timed out once, and the merges in a row that could not
  read a task's worktrees, are kept in `merge_state`, so a restart or an update between two tries
  keeps the count. Which tasks swarmupd already looked at stays in memory: a restart looks at every
  approved task again, which retries one whose merge failed for a cause an update may have fixed.
- **Merge attempts.** Each merge of a task, alone or in a batch, is a row of `merge_attempts`: the
  work it named (commit, branch), when it started and ended, and how it ended (`merged`, `nothing`,
  `conflict`, `check-failed`, `timeout`, `sent-back`, `note`, `again` for one that goes round at a
  later tick, `stopped`). `GET /api/merges` lists them (`?task=<root/id>`, `?limit=`) with the
  count per outcome (`?since=<ISO time>`).
- **Scores.** Each change of a score is a row of `scores`, keyed by scorer, subject, agent and
  `computed_at`, so the table holds each score's history. See [Scores](#scores).
- **Definitions.** The files behind each definition hash of a store with `swarm.yaml` are a row
  of `definitions`, and the hash each run started with is a row of `run_defs`. See
  [docs/definitions.md](definitions.md).
- It needs Node 22.13 or later (`node:sqlite`); the app's Electron has it. When the file cannot be
  opened, swarmupd works from its JSON files alone.

## Runs

```bash
swarmup launch codex:engineer --task AO-0009 --budget 2h --tokens 400k
swarmup runs                    # live runs; --all for the last 30
swarmup logs 7Q2K               # end of a run's log; a run id or its last characters
swarmup kill 7Q2K               # stop the run and its process tree
swarmup procs 7Q2K              # every process the run started; --kill stops what an ended run left
swarmup usage                   # each provider's usage allowance, and whether it pauses new runs
swarmup waits                   # what waking agents could start, and why each waits (needs swarmupd)
swarmup spawn -m "look up X"    # inside a run: start a helper under the run's claim
swarmup procs 7Q2K --kill --pid 4120   # stop one of them, such as an unsure one you checked
swarmup runs show 7Q2K          # one run, with the artifacts swarmupd kept of it
swarmup run artifact out/shot.png --label "Home page"   # inside a run: keep a file with the run
```

A run with a task:

1. swarmupd checks the launch, then claims the task for the agent before the process starts, so two
   runs never race for it. If starting the process fails, swarmupd releases the claim it took.
2. It starts the runtime with the prompt on stdin, `SWARMUP_AGENT`, `SWARMUP_RUN`, `SWARMUP_ROOTS`,
   `SWARMUP_RUN_TOKEN` and `SWARMUP_RUN_STATE_DIR` set, and writes a `run-start` event on the task. See
   [Run tokens](#run-tokens).
3. While the process lives, it renews the claim when less than half of the lease is left (a `renew`
   event), counts tokens from the log, and kills the run when it passes its time or token budget.
4. When the process ends, it writes a `run-end` event (exit code, reason, minutes, tokens). If the
   agent still holds the task, swarmupd releases it, so the task goes back to the queue at once instead
   of waiting for the lease to run out.

The budget comes from `--budget`, then the task's delegation (`swarmup delegate --budget`), then the
agent's `budget` in the swarmupd config, then the role file's `budget_min`, then `budget_minutes`
(default 180). The token budget comes from `--tokens`, then the delegation. Tokens counted are
input, cache writes and output; cache reads are left out.

### Run artifacts

A run's scratch folder is removed `scratch_days` after the run, and only its log and run record
stay. What a reviewer, the person or a scorer should see besides the commits, such as screenshots,
rendered images, generated reports, test output files and PDFs, a run keeps as artifacts:

- **Declare a file.** `swarmup run artifact PATH [--label TEXT]`, from inside a run (it needs the
  run's token). PATH must be a file in the run's scratch folder or in its worktree (the git top of
  its folder). swarmupd copies it at once, and again at the run's end, so the newest bytes count.
- **Write into the artifacts folder.** swarmupd makes `<scratch>/artifacts/` when the run starts
  (`$SWARMUP_SCRATCH/artifacts/`), and keeps what the run leaves there, up to 4 folders deep. The
  work prompt names the folder and the command in one line. A read-only Codex run cannot reach the
  API from its sandbox, so the folder is the way it keeps files.

When the run ends, after its processes are reaped, swarmupd copies the declared files, then the
folder's files in name order, into `<state>/artifacts/<run-id>/` (the state folder, never git),
with `manifest.json`: for each file its name there, the path it came from, its label, size, media
type and SHA-256, and the files it left out with why. The run record's `artifacts` lists name,
label, size and type.

- **Limits.** At most `swarmupd.artifacts.max_files` files (20) and `max_mb` megabytes (25) per
  run; a declared file over `max_mb` alone is refused, and files past a limit are skipped with a
  warning. Two files of the same name get `name-2.ext`; odd characters in a name become `_`.
- **Safety.** A path that leaves the run's folders, through `..`, a symlink or a junction, is
  refused: swarmupd resolves the real path first. The folder sweep skips symlinks and junctions.
  Files are only stored and served, never run; the API serves PNG, JPEG, GIF, WebP and AVIF images
  inline and everything else (SVG, HTML and PDF included) as an `application/octet-stream`
  download, with `X-Content-Type-Options: nosniff` and a sandboxing CSP.
- **Pruning.** Housekeeping removes a run's kept folder `swarmupd.artifacts.keep_days` (30) after
  the run ended.
- **Review.** `swarmup review` from inside a run asks swarmupd to keep the run's artifacts now and
  attaches them to the review as artifacts of kind `run` (name, run, size, type, SHA-256), after
  the `--artifact` or changed files. A review swarmupd sends for a run that ended without one
  attaches them too. `swarmup artifact ID N` prints a kept text file or saves one with `--out`;
  the review prompt names that command for each.
- **Judge.** A rubric with the `artifacts` input gets the kept files the task's latest review
  names: text files (text, Markdown, CSV, JSON, XML, logs) with their text, cut at 256 KB each and
  30,000 characters together, and other files, images included, by name, type and size only. The
  judge runs with no tools, so it cannot open an image; see
  [Rubric files](protocol.md#rubric-files).

`GET /api/runs/:id/artifacts` and `GET /api/runs/:id/artifacts/:name` serve them; the desktop
app's **Runs** view and the task panel's **Work** section show them, with **Download** on each.
A name is looked up in the run's manifest and must be one path segment, so no request reaches a
file outside the run's kept folder.

### Learn notes in the prompt

The standard prompt of a task run (work, review or question) lists up to 3 learn notes that may
apply to the task, so the agent sees them without searching `swarmup kb`. swarmupd matches the task's
title and description against each note's title, tags and topic:

- Any word may match. Words under four letters and very common ones (`that`, `with`, `task`) are
  left out.
- A word weighs more the fewer notes and task titles hold it, so words most of them share, such as
  `run` or `claude`, count for little.
- A word in the task title counts twice as much as one only in the description. A note is listed
  only when a word of the task is in the note's title, tags or topic; overlap between the task
  description and the note body alone never lists a note.

The list is a hint: the agent reads the ones that fit with `swarmup kb --read <ref>`. A note ref
that exists in several roots is listed as `<root>/<topic>/<slug>`. Each list is recorded in
`kb-shown/` so `swarmup kb --usage` and `--stale` count prompt exposure separately from explicit
reads. A work run's prompt also asks the agent to write a learn note before it finishes if the next
agent should know something; a review run's prompt asks the reviewer to write one when the work took
several review rounds.

### The project map in the prompt

When the run's checkout, or else the code checkout of the task's root, has a project map
(`.swarmup/map/`, see [map.md](map.md)), the standard prompt of a task run adds a short block
after the learn notes: the root node's summary, and up to 5 nodes whose `covers` match the
task's files or whose id, summary or kind share words with the task. A word of the task's title
scores 3 in a node's id and 2 in its summary or kind; a word only in the description scores 1.
Words that more than half the nodes share count for nothing.

- A work run is told to read nodes on demand with `swarmup map show <id>`, to update or add the
  nodes its change affects on the task branch in the same commit, and to run `swarmup map index`
  and `swarmup map check` before it asks for review.
- A review run is asked whether the change made any node wrong. When the latest review request
  names a commit, swarmupd lists the `map check` warnings for it: the nodes of the checkout's
  map whose covered files the commit changes (since it left the root's merge `base`, else the
  remote's default branch, `main` or `master`) while it leaves the node file alone.
- A question run gets the block without either rule.

A project without a map gets no block. A map that cannot be read never stops a run.

### The review prompt

A review run's prompt tells the reviewer what to review against and what it may run:

- **Scope.** The reviewer reviews against the task text and its "Done when". It approves work
  that meets them and asks for changes only where the work does not. Style and matters outside
  the task stay out of the verdict; the reviewer files them with `swarmup finding`.
- **Checks.** The reviewer builds the reviewed commit and runs its tests and checks itself, in a
  worktree and never in the checkout swarmupd merges into: the task's own worktree
  (`out/wt-<ID>`) when it is clean and at that commit, else a detached one it adds in its
  scratch folder (`$SWARMUP_SCRATCH`). The verdict names each command and its result, and each
  check the reviewer could not run, with the reason.
- **No changes.** The reviewer never edits files, commits or pushes. Logs and test output go in
  the scratch folder.
- **The work to read.** When the review request records artifacts (W8; `swarmup review
--artifact`, else the files the reviewed commit changed), the prompt lists each one: a file
  or image with the `git show <commit>:<path>` that prints it at the reviewed commit, a URL or
  document as it is. `swarmup artifact ID` lists them too.

- **Changes to tests and check configuration.** The merge `checks` run in swarmupd's worktree,
  but on the tests and the configuration the branch itself has: a branch that deletes or skips a
  test, or loosens a check, still passes them. So when the reviewed work changes such files, the
  prompt ends with a list of them and tells the reviewer to check that the task needs each
  change. See [Changes to tests and check configuration](#changes-to-tests-and-check-configuration).

A reviewer's role file should say the same and, for Claude, list the tools the checks need (such
as `Bash(npm test*)`, `Bash(npm run *)` and `Bash(git worktree *)`): a Claude run is allowed only
its role file's `tools`. A Codex run of a role that does not write can write only its task store
(see [Runtimes](#runtimes)), so a check that writes build output in the worktree fails there; the
verdict then names it as not run.

#### Changes to tests and check configuration

Before a review run starts, swarmupd compares the work the newest review request names with the
point where it left the base branch (`swarmupd.merge.<root>.base`; without a merge setting, the
remote's default branch, else `main` or `master`). It reads the repo only, with git, and checks
nothing out. The review prompt then lists:

- **Test files** that the work changes, deletes or moves, and each one where it adds a line that
  skips or narrows tests, such as `it.skip(`, `describe.only(`, `xit(`, `@pytest.mark.skip` or
  `t.Skip(`. A new test file is listed only when it adds such a line. swarmupd reads the added
  lines of every such file, however many the work has; a file whose lines git cannot give (for
  example, a diff over 16 MB) is listed as not read, so that the reviewer reads it.
- **Check configuration** that the work adds, changes or deletes: test, lint, format and type
  check configuration, CI files and git hooks. A `package.json` is listed only when its `scripts`
  differ.

Deleted and skipped tests come first; the list names 40 files and counts the rest. swarmupd flags
only: the review starts as usual, nothing is blocked, and the prompt says that many tasks change
tests for good reason. Work that changes no such file adds nothing to the prompt. Neither does a
review that names no commit or branch the repo has.

The patterns are set per root, next to `merge` in the user config:

```yaml
swarmupd:
  test_changes:
    v2: # the root's name
      tests: ['**/test/**', '*.test.*'] # test files
      checks: [package.json, 'vitest.config.*', '.github/workflows/**'] # check configuration
    notes: false # no list for this root
```

- A pattern without `/` matches the file name in any folder (`*.test.*`, `package.json`). With a
  `/`, it matches the path from the top of the repo. `*` and `?` stay inside one path segment,
  `**` crosses folders, and a pattern that ends in `/` covers the folder.
- A root without an entry, and a list left out, take the defaults. Tests: `**/test/**`,
  `**/tests/**`, `**/__tests__/**`, `**/e2e/**`, `*.test.*`, `*.spec.*`, `*_test.*` and
  `test_*.py`. Check configuration: `package.json`, the configuration of Vitest, Jest,
  Playwright, Cypress, Karma, Mocha, pytest, tox, ESLint, Prettier, Biome, Ruff and golangci-lint,
  `tsconfig*.json`, `.github/workflows/**`, `.gitlab-ci.yml`, `.circleci/**`,
  `azure-pipelines.yml`, `Jenkinsfile`, `.husky/**`, `lefthook.yml` and
  `.pre-commit-config.yaml` (`DEFAULT_TEST_PATTERNS` and `DEFAULT_CHECK_PATTERNS` in
  `packages/supervisor/src/test-changes.ts`).
- A list you set replaces the defaults; `[]` lists no file of that kind.
- swarmupd reads the setting when it starts and when a change in **Settings** reloads the
  config. After you edit `swarmupd.test_changes` in `config.yml` by hand, restart swarmupd.

The list reaches a review run that swarmupd starts. A review that goes to a person has no
prompt: the task's diff in the app shows the same files.

### Done when in the prompt

The standard prompt of a work run and of a review run points at the task's `done_when` list (see
[Done when](protocol.md#done-when)) without quoting it: `swarmup show` prints the list. A work
run is told that the task is done when every line holds, and to name the commands it ran and their
output in its review request. A review run is told to check every line against that evidence and
against its own runs (see [The review prompt](#the-review-prompt)).

### Decisions in the prompt

The standard prompt of a work run, a review run and a schedule with a task lists the decisions in
force for the task (see [Decisions](protocol.md#decisions)): what
`swarmup decisions --log --task ID` prints, from the root that holds the task.

```text
Decisions in force for AO-0110 (follow them; newest first):
- D-0042 (2026-11-03): Subtasks of an approved task need no approval
- D-0007 (2026-10-12): swarmupd opens PRs; Dawid merges
If your plan or a choice you are about to make conflicts with one, don't work around it:
finish with `swarmup ask AO-0110 "contradiction with D-0042: ..."`.
```

- The list is inline, newest first, and holds 30 decisions at most. With more, a line
  `N more: swarmup decisions --log --task ID` follows.
- A task without decisions in force adds nothing to the prompt. If swarmupd cannot read the
  decisions, the run starts without the list and `swarmup start` prints a warning.
- A question run, a run with a custom prompt, an inbox run and a schedule without a task get no
  list. A run that picks its task itself sees the same list when it runs `swarmup start ID`;
  `swarmup show`, `swarmup verdict` and `swarmup answer` print it too.
- The prompt's learn notes leave out a note of the `decisions` topic when a recorded decision
  that names the note as its source covers the task; see
  [Where an agent sees the decisions](protocol.md#where-an-agent-sees-the-decisions).

### Run context in the prompt

The standard prompt of a work run and of a review run carries what the run would otherwise fetch
before its first edit, so it does not spend tool calls on `swarmup show` for the task, its parent
and its milestone (`packages/supervisor/src/run-context.ts`):

- **Task text:** the task's body, cut at 3,000 characters.
- **Thread:** the newest comments, verdicts, review requests, asks, answers, checkpoints and
  other notes, newest last, each with its author, UTC time and `ID#<event id>`. Each event is cut
  at 600 characters, the newest review request and verdict at 1,500, and the thread stops at
  4,000 characters with a count of the earlier events. Claims, renewals, run starts and ends,
  merges and plan events are left out.
- **Parents:** the chain from the task's parent up, at most 4, each with its id, type, status,
  title and its brief (see [Goal briefs](protocol.md#goal-briefs)): 1,500 characters of the
  nearest parent's brief, 600 of the others'. A parent without a brief shows the first paragraph
  of its text, at most 3 lines. A run on a parent shows its own brief too.

The block ends with a pointer to `swarmup show <id>` for the rest: every event, the `done when:`
list and attachments. A question run, a milestone check, a run with a custom prompt or a
schedule's prompt gets none; nor does a resumed run (see
[Resume after changes](#resume-after-changes)). If swarmupd cannot read the task, the run starts
without the block.

A PM's inbox run also lists **briefs to refresh**: each open milestone, and each open parent that
has a brief, with a child that closed (`done`) after the brief was written (for a milestone with
no brief, any closed child), oldest close first, 8 at most. The run reads each with `swarmup show`
and writes a new brief with `swarmup brief ID --body-file -`. The list rides on inbox runs the PM
gets anyway: a closed child wakes no run of its own, so briefs cost no extra runs. A child's close
time is its last event, so an event after the close, such as its merge, lists the parent again.

`node scripts/orientation.mjs` measures what the context saves: per work run, the tool calls
before the first edit (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`, `apply_patch`, a Codex
`file_change`), the tool calls in all, the `swarmup` calls before the first edit and the share of
tool-result bytes before it, with the median and spread. It reads `runs/` and `logs/` in the
state folder, read-only (`--dir`, `--last N`, `--since`, `--agent`, `--runs`, `--json`). Logs
go after `log_days`, so it covers the last 14 days by default.

### Resume after changes

When a task comes back with a `changes` verdict, from its reviewer or from swarmupd's merge
(`opsd:merge`), the next work run of the agent that did the work resumes that run's session
instead of starting a blank one: the session still holds what the run read and why it chose what
it did. swarmupd records each run's session id on its run record and its `run-end` event
(`session`): Claude's `session_id` from its `system` `init` message, Codex's thread id from
`thread.started`.

The run resumes only when every condition holds (`resumeDecision` in
`packages/supervisor/src/resume.ts`); otherwise it starts fresh with the standard prompt:

1. `resume_on_changes` is on (the default), and the runtime is Claude or Codex.
2. The newest work run on the task is this agent's (so the same runtime), it ended on its own
   with exit code 0, and its session id is known.
3. The newest verdict asks for `changes`, came after that run ended, and answers a review this
   agent asked for; no run started and no review was asked on the task since.
4. The new run starts in the same folder, such as the task's worktree, and it still exists.
5. The run ended less than `resume_max_hours` (24) ago.
6. With a token budget, the earlier run used less than half of it: the resumed session carries
   its whole context.

A resumed Claude run gets `--resume <session>` after `-p`. A resumed Codex run uses
`codex exec resume <thread id>`, which takes no `--sandbox`, `-C` or `--add-dir` (Codex 0.167):
only a writing run in its task worktree, which starts with `--sandbox danger-full-access`,
resumes, with `--dangerously-bypass-approvals-and-sandbox`, the same access; sandboxed Codex runs
start fresh.

The resumed prompt is a short delta: the verdict, the comments and answers since the run, and an
instruction to start the task again, fix what the verdict asks, read a file again before editing
it and finish as before. The run record names the session (`resumed`) and the run it came from
(`resumed_from`), and the `run-start` event carries `session` and says
`resumed session <id> of run <id>`. Set `swarmupd.resume_on_changes: false` to start every run
fresh.

### Runtimes

| Runtime  | Command line                                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude` | `claude -p --permission-mode acceptEdits --output-format stream-json --verbose [--model M] [--effort E] --allowedTools ... --disallowedTools ... --add-dir ...` |
| `codex`  | `codex exec [-m M] [-c model_reasoning_effort=E] --json --sandbox workspace-write --skip-git-repo-check -C <cwd> --add-dir ... -`                               |
| other    | the config's `command` and `args`, prompt on stdin                                                                                                              |

- The providers come from the user config only, once it is seeded (`swarmupd.seeded`). `swarmup setup`,
  the desktop's first start and swarmupd's start write the defaults (`claude`, `codex`) once; a
  machine with no config file also gets the default agents (`engineer`, `qa`, `reviewer` and `pm`
  for each default provider found on PATH). A config from before seeding gets the defaults
  written on the next swarmupd start, with a note in the swarmupd log, and keeps every entry it had.
- The model of a run is the agent's `model` in the config, else its role file's `model`, else the
  provider's `model`. `default`, which the role file templates carry, picks no model, so the
  provider's `model` applies; with none, Claude Code and Codex use their own default. A model is one word that cannot start with `-`. Other runtimes get no model
  flag.
- The reasoning effort of a run is picked the same way: the agent's `effort`, else its role file's
  `effort`, else the provider's `effort`. Claude gets `--effort E`, Codex
  `-c model_reasoning_effort=E`; both take levels such as `low`, `medium` and `high`. An effort is one lowercase word of letters,
  digits, `_` and `-`; the provider refuses a level it does not know when the run starts. Other
  runtimes get no effort flag. Set it here instead of `--effort` in `args`, so **Settings** and
  **Agents** show and edit it.
- A run of a provider the config does not list, such as one removed in Settings, does not start:
  `swarmup waits` and the launch error say `no provider '<name>' in Settings > Providers`.
- Claude's allowed tools are the role file's `tools` (or a default dev set) plus `Bash(swarmup *)` and, until 0.4, `Bash(ops *)` for the old command name.
  Kills by name (`taskkill`, `pkill`, `killall`, `Stop-Process`), force pushes, and `Edit` or
  `Write` against any data root's `agents/` directory are always denied. A run of a role that does
  not write (`roles.<role>.writes: false`, the default for `qa`, `reviewer` and `orchestrator`)
  gets `Edit`, `Write` and `NotebookEdit` denied as well, even when its role file lists them.
- A role file's `mcp` names MCP servers its runs may use; a run gets the ones this machine
  defines and grants it. See [MCP servers](#mcp-servers).
- Runs inherit swarmupd's environment and act as the human's accounts; task events record which agent
  did what. Codex's sandbox blocks network access and `.git` writes. A runtime's `unset_env` lists
  variables its runs must not see; no default runtime sets one.
- `--add-dir` gives the run every data root's repo that is not inside its working folder.
- A Codex run of a role that writes, started in its task's worktree, runs with
  `--sandbox danger-full-access` and no `--add-dir`, so it commits there as a Claude run does. On
  Windows, Codex's sandbox refuses git's writes to the shared `.git` even with the folders below
  (Codex 0.167), and the run's work then waits on a leftovers branch. Set
  `runtimes.codex.sandbox_worktrees: true` to keep such runs in the sandbox. Codex runs of roles
  that do not write, and writing runs anywhere else, such as the checkout itself, stay sandboxed.
- Elsewhere, a sandboxed Codex run of a role that writes also gets `worktrees`, `objects`, `refs`
  and `logs` of its checkout's shared git folder (`git rev-parse --git-common-dir`) as
  `--add-dir`, so it can commit in a worktree such as `out/wt-<id>`, whose index and lock files live in
  `<common>/worktrees/<name>`. swarmupd makes `worktrees` and `logs` when they are missing. The
  shared git folder itself stays read-only: the run cannot change `config` or `hooks`, or the
  main checkout's `HEAD` and `index`.
- A Codex run of a role that does not write starts in its task store, not in its checkout:
  `-C <store>`, with every other data root's folder as `--add-dir`. Codex's sandbox always lets a
  run write its working folder, so this keeps the checkout and the other repos read-only while
  the run's `swarmup` commands still write the task store. The run's scratch folder is one more
  `--add-dir`, since `TEMP` points there, unless it holds the checkout or a store. The prompt
  names the checkout and the scratch folder, tells the run to read the checkout by path and to
  run `git -C <checkout>`, and says that swarmupd syncs the store when the run ends: the sandbox
  keeps every `.git` read-only and has no network, so the run's `swarmup sync --session-end`
  only reports that and exits 0. If the run has no task store, it gets `--sandbox read-only` in
  its checkout instead.
- **Checks for a reviewer that cannot run them (AO-0296).** Off by default: a review judges the
  work and runs no checks, the merge runs the checks of what changed, and the full test suite runs
  before a release (2026-11-18). With `swarmupd.review_checks: true`: a build, a test run and an
  install all fail in that sandbox. So before a review run of a Codex agent whose role does not write,
  swarmupd runs the root's merge `checks` (`swarmupd.merge.<root>.checks`) itself: it checks out
  the commit the newest review request names (`<commit> on branch <name>`, else the branch tip,
  as a merge picks it), as it is and not rebased, in a worktree of its own
  (`<state>/review/<root>`, kept between reviews so installed packages stay), and runs the
  commands there in order until one fails. The review run starts once they are over; `swarmup
waits` says `starts once swarmupd has run the checks of the reviewed commit` meanwhile. Its
  prompt ends with each command and its result, the end of a failed command's output, and the
  commands that did not run after it; the whole output is in `review-checks.log` in the run's
  scratch folder. The prompt tells the reviewer to name them in its verdict as run by swarmupd.
  A failed check does not send the task back by itself: the reviewer decides. When swarmupd
  cannot run the checks (no review request names a commit or branch the repo has, git fails),
  the run starts anyway and its prompt says why. One set of checks runs at a time, none starts
  during a merge, and no merge starts during them. Checks stopped with swarmupd or broken by
  the PC's sleep run again; results are kept in memory, so a review that has not started when
  swarmupd restarts gets its checks run again. The swarmupd log has a `review-checks` line for
  each step. Reviewers of other runtimes run their own checks and get none of this; a root
  without `checks` gets none either.
- The working folder is `--cwd`, then the agent's `cwd` in the config, then the top of the task's
  repo.
- When the working folder is a data root's checkout (the git checkout that holds a `.swarmup/`
  folder swarmupd knows), the branch checked out there carries the task store. The run's prompt names
  the store branch (`sync.branch`, else the learned one) and tells the run never to run
  `git checkout` or `git switch` there, and to make code branches in a worktree inside the
  checkout, such as `git worktree add out/wt-<ID> -b <branch> <base>`. A custom prompt (a
  `--prompt-file`, a helper's instructions, a chat turn) gets the same rule appended under
  `Rule for this folder:`, so no launch path skips it. A Claude run there also gets
  `Bash(git checkout*)` and `Bash(git switch*)` denied; Codex has no deny list and relies on the
  prompt. A run in a linked worktree is in no data root's checkout and gets neither. Linked
  worktrees inside a checkout are never changes of it: they do not hold back a writing run, and
  swarmupd never commits them with what a run left.
- **Task worktrees (AO-0168).** A run on a task of a type its root works on in a branch (the
  root's `workspace_types` in `config.yml`; by default `task`, `bug` and `feature`, and a content
  project made from the `campaign` or `content` template adds `docs` and `content`) of a role
  that writes, whose folder would be a data root's checkout, starts in the task's own worktree
  `out/wt-<ID>` inside that checkout instead. Not for an explicit `--cwd`, an agent with its own
  `cwd`, a helper, a review, a question or a chat turn. A worktree that is there is reused as it
  is, so a task's later runs go on with its branch. A missing one is made on branch
  `<runtime>/<id>` (lowercase), from that branch when it exists, else from the root's
  `swarmupd.merge` base, else from the checkout's `HEAD`. Wake makes it off the event loop and starts
  the run at a later tick (`swarmup waits` says `starts once swarmupd has made its worktree <path>`); a
  launch from the API makes it off the event loop and waits for it, and a launch from a schedule
  makes it in place before it starts. When swarmupd makes a worktree that has a `pnpm-lock.yaml`
  and no `node_modules`, it runs `pnpm install --frozen-lockfile --offline` there before the run
  starts (AO-0380), so the run can type-check and test at once; a failed install is a warning,
  and the run starts anyway. Only a schedule's launch blocks swarmupd while it installs. npm repos
  get no install: the run installs itself. When git cannot make it, or
  something that is not a worktree is at that path, the run starts in the checkout as before,
  and swarmupd tries again 10 minutes later; the swarmupd log has a `worktree` line for each made one and
  a warning for each failure. The prompt names the worktree and its branch and tells the run to
  commit there and leave the store checkout's branch alone. The worktree holds a copy of the task
  store as of its branch, so a run whose folder holds such a copy gets `SWARMUP_ROOTS_ONLY=1`: its
  `swarmup` uses only `SWARMUP_ROOTS`, the copied root first, never the stale copy. To keep such runs in
  the store checkout, one writer at a time, set `swarmupd.task_worktrees: false`.
- **Code in a checkout of its own (AO-0252).** A task store can be a repo of its own, so the code
  repo can be public while tasks and chats stay private. Name the code checkout per root in the
  user config:

  ```yaml
  swarmupd:
    code:
      swarmup: C:\dev\swarmup # the root's name: the code checkout
    merge:
      swarmup:
        base: main
        checkout: C:\dev\swarmup
  ```

  Runs then start in that checkout instead of the store's. Task worktrees are made there
  (`<code>/out/wt-<ID>`), and run leftovers and task branches go to its repo. Reclaiming and
  pushing task branches work on its worktrees and remote. The prompt calls it the checkout
  swarmupd merges into, with the same rule as a store checkout: keep its base checked out, and
  make code branches in a worktree. Because no store sync pushes that repo, swarmupd pushes the
  merged commit to its base on the remote after each merge, after the same secret check task
  branches get. It never forces the push, and a refused push is a warning in the swarmupd log.
  `swarmupd.push_branches.<root>: false` turns that push off too. Without an entry, the code is the
  repo the store is in, as before.

- **Reclaiming task worktrees (AO-0230).** Every 10 minutes, and at swarmupd's first tick,
  swarmupd removes the worktree `out/wt-<ID>` of each task that has been `done` or `parked` for
  `swarmupd.reclaim_after_minutes` (60). It removes a worktree only when no run works in it, no merge
  of the task waits, `git status` shows no change, and its commit is on a branch. A merge waits
  from the approval until swarmupd records the merge or notes that it has nothing to merge; a
  note that the merge failed does not end the wait, so that worktree stays. The branch stays. swarmupd notes on the task (as `opsd:worktree`) which branch and commit hold the work,
  and a reopened task gets its worktree again on that branch. A worktree that fails a check stays,
  with one warning per reason in the swarmupd log. swarmupd deletes the folder with Node's
  `fs.rm`, then runs `git worktree prune`. It never uses `git worktree remove`, because Git for
  Windows follows a junction in the folder, such as a `node_modules` entry linked to the main
  checkout, and deletes what the junction points to. `fs.rm` removes a junction itself and
  leaves its target alone, and it removes a hard link without touching the file's other links:
  a worktree that pnpm installed from its store goes, and the store and every other checkout
  that links the same files stay whole (AO-0299). A removal is saved before the folder is
  touched, so the next sweep finishes one that a crash or a locked file cut off. Set
  `swarmupd.reclaim_worktrees: false` to keep every worktree.
- **Cleanup in Settings (AO-0298).** The **Cleanup** section of **Settings** shows and changes the
  three keys: the **Remove the worktrees of closed tasks** switch (`reclaim_worktrees`, on by
  default), **Grace period (min)** (`reclaim_after_minutes`) and **Scratch folders (days)**
  (`scratch_days`). `GET /api/settings` reports them and `POST /api/settings` accepts them; it
  refuses anything but true or false for the switch and anything but a number of at least 0 for
  the other two. A change applies from the next sweep, with no restart. Turning the switch on
  removes the key from the user config, a hand-written `false` included. Under **Held back by the
  last sweep**, the section lists each closed task's worktree that the last sweep left in place,
  with the reason: a run works in it, its merge is pending, it has uncommitted changes, its commit
  is on no branch, it is locked with `git worktree lock`, it is a junction or symlink, or git
  cannot read it. The list is empty while the switch is off, because no sweep looks at the
  worktrees then, and it is kept in memory, so it is empty from a swarmupd start until the first
  sweep ends.
- **Crash recovery in task worktrees (AO-0230).** swarmupd makes a task worktree locked with the
  reason `swarmupd: making` and unlocks it once git has checked out every file. A worktree that
  still has that lock was cut off mid-checkout by a crash or power cut: no run ever worked in it,
  so the next sweep deletes it, and the next run makes it again. Before a run starts in a task
  worktree, swarmupd removes an `index.lock` older than 2 minutes there. After a run's processes
  are gone, it removes the run's `index.lock` before committing what the run left. Git leaves
  such a lock when it is killed mid-write, and every later git command in the worktree fails
  until it is gone.
- **Scratch folders (AO-0230).** Each run gets its own folder, `<state>/scratch/<run id>`, named in
  `SWARMUP_SCRATCH` and in `TEMP`, `TMP` and `TMPDIR`. It is an extra writable folder for Claude
  (`--add-dir`) and Codex. The prompt of a run that writes tells it to put logs, test output,
  experiments and downloads there, and never in the repo, its `out/` folder or the folder that
  holds the repo. swarmupd removes a scratch folder `swarmupd.scratch_days` (2) days after its run
  ends, in the background, so the app's calls never wait for it. A folder it cannot remove, such
  as one a process of an old run still holds, gets one warning and another try a day later. It
  removes a run's log and process ledger, and a merge's log, `swarmupd.log_days` (14) days after
  they end; the run record stays. `opsd.log` moves to `opsd.1.log` when swarmupd starts and it is
  past 10 MB. When anything holds swarmupd's event loop for more than 2 s, so the API answers
  nothing, `opsd.log` says for how long and what swarmupd was doing (housekeeping, a merge, live
  runs). A closed task's worktree also goes when swarmupd finds nothing to merge for its
  approval, such as work that is on the base already; before, it waited for a merge that never
  came. For a writing run, swarmupd lists the folder that holds the store checkout (unless that is
  a home, temp or drive-root folder), plus the store checkout and its `out/` for a run in a task
  worktree. It lists them when the run starts and again when it ends. The `run-end` event names
  each new file or folder; swarmupd changes nothing there, since another run or a person may have
  made them.
- **Store repair after Codex sandbox sessions (AO-0287, Windows).** A sandboxed Codex run works
  as the user `CodexSandboxOffline`, under a token limited to SIDs of its own session. Codex adds
  those SIDs to the store folder for each session, and Windows passes them down only to the files
  and folders you own. What a sandbox session made keeps the ACL it was made with, so a later
  session can read it but cannot replace it, delete it or add a file to it: `swarmup` in that
  session fails with `EPERM` on an edited `task.md`, a new event in a task folder an earlier
  session made, a `git pull` that changes such a file, or a lock a crashed session left. You are
  not the owner either and cannot change that ACL, but you may delete and rename the entry. So
  swarmupd, which runs as you, lists what a `CodexSandbox*` account owns in each task store (one
  PowerShell process, about 1 s for 11,000 entries, never inside `.git` or through a link) and
  makes each entry again under its own name:
  - A file is copied to `.ops/tmp` and renamed over the original, with the same content and
    times, under the task's lock when it belongs to a task.
  - A folder gets a new folder next to it, `.<name>.<ulid>.repair`, which takes everything the old
    one holds and then its name. For two system calls the folder does not exist. If swarmupd
    stops mid-move, the next repair finds the `.repair` folder and ends the move.
  - A lock file in `.ops/locks` is removed when it is stale by the lock's own rule: its process is
    gone, or it is older than 30 s.

  The repair runs before the first Codex launch after swarmupd starts, in each housekeeping sweep
  (every 10 minutes) and after each Codex run ends, under the root's `git` lock, so no sync commits
  a half-moved folder. No Codex run starts while one of those repairs is due or under way, including
  from the moment a Codex run's process ends until the repair after it is over: `swarmup waits`
  names the repair as the reason, and the run starts at the next tick.
  Helper runs of a live Codex run are not held. Two Codex runs that overlap
  can still meet a file the other made minutes ago, until the next repair. Set
  `swarmupd.repair_stores: false` to turn the repair off. Temp files older than an hour in
  `.ops/tmp` are left in place and named once in the swarmupd log; set
  `swarmupd.remove_stale_temp: true` to have swarmupd delete them.

### MCP servers

Git names the servers, the machine defines them (W8). A role file lists the MCP servers its runs
may use in `mcp`; `swarmupd.mcp.servers.<name>` in the user config says how to start each one and
who may have it, and `secrets.yml` next to the user config holds the values its environment
reads. **Settings > MCP servers** edits both.

```yaml
swarmupd:
  mcp:
    strict: false # true: every Claude run gets --strict-mcp-config, even with no servers
    servers:
      github:
        command: npx
        args: [-y, '@modelcontextprotocol/server-github']
        env:
          GITHUB_PERSONAL_ACCESS_TOKEN: { secret: GITHUB_PAT } # from secrets.yml
          GITHUB_TOOLSETS: repos # plain text
        roots: [swarmup] # granted to runs on tasks of these roots; none: every root
        agents: [claude:researcher, '*:editor'] # an id, a role, or * for one side; none: all
        tools: { allow: ['get_*', 'search_*'], deny: [delete_*] } # names or * globs
      x:
        command: x-mcp
        env: { X_TOKEN: { secret: X_TOKEN } }
        publish: true # for publish adapters only: never granted to a role
```

```yaml
# secrets.yml, beside config.yml. Never synced, never in a repo, never returned by the API.
GITHUB_PAT: github_pat_...
```

- **The grant.** A run gets the intersection of its role file's `mcp` and the servers the machine
  defines, minus `publish: true` servers and servers whose `roots` or `agents` leave the run out.
  A run's root is its task's; a run without a task gets only servers that name no `roots`. The
  run record keeps the granted names in `mcp`, never a command line or a value of the server.
- **Missing servers.** A run whose role names a server this machine does not define, or does not
  grant it, starts without it, and its prompt names each one and why. `swarmup validate` and
  `swarmup doctor` warn about role `mcp` names the machine does not define; doctor also warns about a secret a server reads that is not set,
  and about a `secrets.yml` other users can read where the system tells (not on Windows).
- **The proxy.** A runtime never starts the real server. Each granted server is the command
  `swarmup mcp exec <name> --run-dir <scratch>` (Node and the CLI's entry file, so no `.cmd` shim
  is needed). It reads `mcp-token.json` from the run's scratch folder (the run's API token and
  swarmupd's state folder), fetches the spec from `POST /api/mcp/resolve` with that token, and
  starts the server with the secret values in the server's environment alone, without the run's
  token, and with `windowsHide`. It relays stdio, drops the tools the `tools` rules hide from
  each `tools/list` answer, answers a `tools/call` of such a tool with an error without passing
  it on, and appends each call to `mcp.log` in the scratch folder: the time, the server, the tool,
  a SHA-256 of the arguments and whether it was allowed. No argument value is logged.
- **Claude** runs get `<scratch>/mcp.json` with each granted server as the proxy command,
  `--mcp-config <scratch>/mcp.json --strict-mcp-config`, and `mcp__<name>` in `--allowedTools`
  for each server: every tool the proxy lets through is allowed. `--strict-mcp-config` leaves out
  the servers of your own Claude config for such runs; with `strict: true`, every Claude run gets
  it.
- **Codex** runs get `-c mcp_servers.<name>.command=...`, `-c mcp_servers.<name>.args=[...]`
  and, in the app, `-c mcp_servers.<name>.env={ELECTRON_RUN_AS_NODE='1'}`, with TOML literal
  strings, which keep Windows backslashes and pass through a `.cmd` runtime (Codex 0.167).
  `codex exec resume` takes `-c` too, so a resumed run keeps its servers. Codex still loads the
  servers of your own `~/.codex/config.toml`; `strict` does not change that.
- Other runtimes get no servers, and their prompt says so. SwarmUp passes no MCP server to the
  LLM judge of rubric criteria; a Claude judge runs with `--strict-mcp-config` and no config.
- No secret is an argument, in the run record, in a prompt or in an API answer other than the
  resolve answer to a granted run. A run still runs as your operating-system user, so this keeps
  secrets out of what SwarmUp records and shares, not out of reach of a determined run.

### Publish adapters

A publish adapter publishes a `publish` task's approved files when a person starts it (W8 phase
3). Each machine defines its adapters per root in `swarmupd.publish.<root>.<name>`, and a publish
task names its adapter with the label `publish:<name>` (`swarmup new --label publish:blog`);
`--adapter NAME` picks one for a task without the label, such as one a workflow filed.

```yaml
swarmupd:
  publish:
    launch: # the root
      blog:
        kind: command
        run: node scripts/post-blog.mjs # a shell command, run in the root's workspace checkout
        env: { BLOG_TOKEN: { secret: BLOG_TOKEN } } # text or {secret: NAME} from secrets.yml
        timeout_minutes: 10 # default 10
      x:
        kind: mcp
        server: x # a publish: true server of swarmupd.mcp.servers
        tool: create_post
        arguments: { text: '{content}' } # {task}, {root}, {commit}, {path}, {content}
      hn:
        kind: manual # post it yourself, then swarmup published
```

- **Start it** with `swarmup publish ID [--adapter NAME] [--artifact PATH]... [--commit REV]
[--again]`, or **Publish** in the task panel (`POST /api/tasks/:id/publish`). Only a person
  outside any run may: the CLI refuses an agent or a run, and the API answers a run token with 403.
- **The files** are the approved work: the `file` and `image` artifacts of the review that the
  task's latest approving verdict approved, else of each task it waits on (`blocked_by`), read at
  the commit (the root's merge base, else `HEAD`, or `--commit`). `--artifact` names others.
- **Once per content.** Before the adapter runs, a `publish-attempt` event records the adapter,
  the commit and each file with its blob. A second attempt for the same files and blobs, or one on
  a closed task, is refused unless `--again`. A failed attempt stays recorded, with a comment that
  says to record the URL with `swarmup published` if the post went live anyway.
- **`command`** gets the files in a new temporary folder and these variables:
  `SWARMUP_PUBLISH_TASK`, `SWARMUP_PUBLISH_ROOT`, `SWARMUP_PUBLISH_COMMIT`,
  `SWARMUP_PUBLISH_DIR` (the folder), `SWARMUP_PUBLISH_FILES` (the files in it, one per line),
  `SWARMUP_PUBLISH_FILE` (the first), `SWARMUP_PUBLISH_PATHS` (their workspace paths) and
  `SWARMUP_PUBLISH_WORKSPACE`, plus its `env`; never a run's token. It must exit 0 and print a
  line `url: <URL>`; the last such line is the URL. Read the variables inside the script
  (`process.env.SWARMUP_PUBLISH_FILE`, `$SWARMUP_PUBLISH_FILE` in a shell script); never write
  them into `run:` itself. The file names come from the approved work, which an agent wrote, and
  `cmd.exe` expands `%VAR%` in `run:` before it runs, so a crafted name could add a command.
  On a timeout swarmupd stops the whole process tree (`taskkill /T` on Windows, the process group
  elsewhere), and it stops waiting for output shortly after the shell exits.
- **`mcp`** starts the `publish: true` server with its secrets in its environment, as the run
  proxy does, and calls the tool once as an MCP client. The server's `tools` rules apply. The URL
  is the answer's `structuredContent.url`, else the last `url: <URL>` line of its text. `{path}`
  and `{content}` need exactly one file. Each call goes in `publish-mcp.log` in swarmupd's state
  folder, one JSON line in the shape of a run's `mcp.log`: the time, the server, the tool, a
  SHA-256 of the arguments, the task, the adapter, the attempt, `ok` (the tool answered without an
  error) and, for a failure, the first line of the reason. No argument value or secret is logged.
- **On success** swarmupd writes the `publish` event with the URL and `adapter` (closing the
  task), then tags the commit `published/<ID>`, then runs its `when: publish` criteria, as
  `swarmup published` does. The work is live by then, so a step that fails (the task's lock, the
  tag, a check) does not lose the URL: `swarmup publish` prints the URL, says the work is
  published and names the step, and the API answers 200 with `problems`. If the event was not
  written, record it with `swarmup published ID --url URL`; never run the adapter again. A URL
  whose query looks like a secret is recorded without its query.
- **`mcp` server output.** What the server writes to stderr comes back in the command's or the
  API's answer only; it never goes into a task event or comment.
- **Preview first.** `swarmup preview ID [--artifact PATH]... [--commit REV] [--out FILE]`
  renders the same files at the same commit into one HTML page (a temp file unless `--out`) and
  prints its path; **Preview** in the task panel shows them (`GET /api/tasks/:id/preview`). The
  renderer escapes all raw HTML and writes no script; the page's policy loads nothing but inline
  styles and `data:` images. Images the Markdown names from the workspace are embedded up to
  5 MB; remote images are not loaded.
- **`manual`**, or a task with no adapter, keeps the manual flow: `swarmup publish` says to post
  it yourself and run `swarmup published ID --url URL`.

### Inbound webhook triggers

A trigger with a `webhook` section (see [Webhook triggers](definitions.md#webhook-triggers)) takes
deliveries on swarmupd's inbound listener (W8 phase 4). The listener is a server of its own: not
the API, its own port, and no API token or run token is valid on it.

- **Off by default.** Set `swarmupd.hooks.enabled: true` and restart swarmupd; the port and host
  apply at the next start too. Turning it off answers every delivery with 404 at once.
- **Loopback by default.** It listens on `127.0.0.1:4748`. Give the outside world a URL through
  your own tunnel to that port (Cloudflare Tunnel, ngrok, Tailscale Funnel) and register
  `https://<tunnel>/hooks/<root>/<trigger>` with the sender. `doctor` warns about a `host` that
  is not loopback.
- **Which triggers answer:** only `POST /hooks/<root>/<trigger>` for a trigger of a root this
  machine turned triggers on for (`swarmupd.triggers.<root>`), whose exact set a person trusted
  (`swarmup defs trust`), that has a `webhook` section, is enabled and whose `runs_on` names this
  machine. Everything else, another path or method included, answers 404 with the same body, so a
  caller learns nothing of which roots or triggers exist.
- **Checks, in order:** the listener's own rate (300 requests a minute, before it reads any
  file; 429), the trigger lookup (404), the body cap (256 KB; 413), the secret in `secrets.yml`
  (at least 16 characters; 503 when it is unset or shorter), the signature or token (401),
  Slack's and Linear's timestamp (within 5 minutes; 401), the trigger's rate (`rate` a minute,
  default 30, counted for verified deliveries only, so unsigned junk cannot use it up; 429), then
  the dedupe: a delivery whose id (`delivery_header`) came in the last 24 hours, or whose body
  hash came in the last 24 hours (7 days for `hmac` and `bearer`, which have no timestamp)
  answers 200 and does nothing. Ids and hashes are kept in `hooks-seen.json` only after the
  checks pass, and forgotten again when acting fails, so the sender's retry is taken.
- **Answers:** each refusal has a fixed body per status (`{"error":"unauthorized"}` for 401,
  `{"error":"unavailable"}` for 503, and so on); the reason, which may name the secret, is only
  in `hooks.log`. The listener holds at most 64 connections, and an error on its socket is a
  warning in `opsd.log`, never a crash of swarmupd.
- **What it does:** a finding for triage, or the trigger's action where
  `swarmupd.hooks.direct.<root>.<trigger>: true`, with the payload only as fenced untrusted text;
  see [Webhook triggers](definitions.md#webhook-triggers). Only a person sets `direct`, in the
  user config: `POST /api/settings` refuses runs. A paused swarmupd files findings and runs no
  action. An accepted delivery answers 202 and writes a `trigger` line to `opsd.log`.
- **The log:** each delivery, accepted or refused, is a line of `hooks.log` in the state folder:
  the time, root and trigger, the status code, the reason, the delivery id, and what it made. A
  duplicate of a delivery taken already is `ignored`: it answers 200 and does nothing again.
  Never the body, a signature or a secret. Each kind of refusal (404, 401, 413, 429) is logged
  one line at a time for the first 10 a minute; the rest go into one summary line, so a flood
  never pushes real deliveries out of the log.
- **Check it:** `swarmup triggers list` says per trigger whether a delivery files a finding or
  runs the action here, or that the listener refuses its deliveries until its secret is set and 16
  or more characters long. `swarmup trigger test <root>/<name> --payload FILE --sign` posts a signed
  file to the local listener and prints the answer; without `--sign` it shows the refusal.
  `swarmup trigger fire <root>/<name> [--payload FILE]` does what a delivery does without the
  listener. `swarmup doctor` reports whether the listener is off, listening or failed to listen,
  and hook triggers whose secret is missing or shorter than 16 characters.

### Processes

Every process starts with no console window. swarmupd stops only processes it started, and never
with a tree kill by bare PID: Windows matches a tree by parent PID alone, which can reach a process
whose parent PID was reused.

- A run swarmupd started on Linux or macOS leads its own process group; swarmupd stops the group. The
  child is not reaped yet, so its PID and group cannot have been reused.
- On Windows, and for a run adopted from an earlier swarmupd, swarmupd takes a fresh snapshot, adds the
  run's processes to its ledger, and kills the root and every confirmed descendant, each checked
  at the moment of the kill (see the process ledger). A run swarmupd started on Windows is also
  stopped through Node's own handle to it.
- On macOS, an adopted run is not stopped: creation times there are whole seconds, too coarse to
  check the PID at the moment of a kill. swarmupd warns and marks the run ended.

swarmupd records each run's process creation time before it saves the run. A run adopted from an
earlier swarmupd is watched only while its PID still has that creation time, so a later process that
reuses the PID is never taken for the run. A run with no creation time on record is marked lost and
never stopped. When the creation time of a live PID cannot be read at adoption (on Windows,
PowerShell can miss its timeout on a loaded machine), swarmupd keeps the run adopted, warns, and reads
it again in the background, up to five times 10 s apart; the run is marked lost as soon as a read
shows another process. Stopping swarmupd cancels a pending read and the wait between reads, so they
never hold swarmupd past the wait of `swarmupd stop`; the next swarmupd checks the run again. A kill still
checks the creation time at the moment of the kill.

The desktop app can host swarmupd: it starts it with its own executable in Node mode
(`ELECTRON_RUN_AS_NODE`), and agent runs do not inherit that flag. Neither do merge commands
(checks, install, build), and neither gets the app's `SWARMUP_DAEMON_ENTRY`: a check or a run that
starts swarmupd from a checkout starts that checkout's build, not the installed app's.

#### One Electron for every worktree

The `electron` package holds no binary: it downloads and unpacks one (about 350 MB) into
`node_modules/electron/dist` on the first `require('electron')`, which a test or a smoke script
does. So that each task worktree does not hold its own, swarmupd keeps one unpacked copy per
version in `electron/<version>-<platform>-<arch>` in the state folder and names it in
`ELECTRON_OVERRIDE_DIST_PATH`, which the package reads, for agent runs and for merge and review
checks.

- The version comes from the lockfile of the checkout the command runs in (`pnpm-lock.yaml`,
  `package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock`), else from the installed package. A
  checkout that installs no Electron gets no variable.
- swarmupd makes the shared copy the first time it needs a version, by copying it from the
  checkout the command runs in or from the checkout its worktree belongs to, whichever holds that
  version unpacked. The copy takes about a second and happens once per version.
- When no checkout holds the version, the command gets no variable and the package downloads into
  the worktree as before. After the run or the checks end, swarmupd moves that `dist` folder to the
  shared place with one rename. It moves only out of a linked worktree, never out of the checkout
  itself, and deletes nothing: a worktree that unpacked a copy while the shared one existed keeps
  it.
- swarmupd takes a `dist` folder only from a checkout whose package finished unpacking: the
  package writes `node_modules/electron/path.txt` after the last file of the archive, and a
  download that stopped halfway leaves none. The version file and the executable are no proof,
  because the archive holds both before other files Electron needs.
- A shared folder counts only with the file `.swarmup-complete` in it, which swarmupd writes as the
  last step of the copy and before the rename of a move. swarmupd replaces a shared folder
  without it from the next complete checkout.
- A value you set yourself stays: swarmupd never replaces an `ELECTRON_OVERRIDE_DIST_PATH` that is
  already in its environment.
- A run that changes the Electron version in its lockfile still has the earlier version's folder
  in its environment. Unset the variable for the commands that need the new version; the merge
  and review checks read the lockfile again and use the new one.
- swarmupd removes no shared copy. Delete a version's folder under `electron/` in the state folder
  when no checkout uses it any more.

#### Process ledger

Each run keeps a ledger of every process it started, in `procs/<run>.json` in the state folder:
PID, parent PID, name, command line, creation time, and when swarmupd first and last saw it. A process
is named by its PID and its exact creation time together.

| Platform | Snapshots                                                                               | Ledger                                                                                                        |
| -------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Windows  | one PowerShell helper answers every snapshot and kill (`Get-CimInstance Win32_Process`) | yes; creation times to the millisecond                                                                        |
| Linux    | read from `/proc`                                                                       | yes; creation times in clock ticks                                                                            |
| macOS    | `ps`                                                                                    | no: `ps` reports whole seconds, too coarse to tell a reused PID apart; runs are stopped by process group only |

- Every `proc_seconds` (default 5), and right after a launch, swarmupd takes one snapshot and adds the
  run's new descendants. The helper itself is never recorded.
- The root joins only with the exact creation time in the run record. Without one, the ledger
  stays empty: a later process that reused the root's PID is never taken for the run.
- A process joins when its parent PID names a process in the ledger:
  - while that parent runs, or if the process started before the last snapshot that saw the
    parent alive (on Linux, at least 1 s before, since creation times come from a boot time in
    whole seconds);
  - as **unsure** if it started after that snapshot but before the parent was seen gone, and no
    process holding the parent's PID now started before it. The parent's PID could have been
    reused in between, so unsure processes, and their children, are listed but never killed
    automatically.
- On Linux a process in the run's process group joins by the same rules, so an orphan that was
  reparented after its parent exited is kept.
- When a run ends, however it ends, swarmupd takes a last snapshot and kills every confirmed ledger
  process still alive, one by one rather than as a tree, and checks again, up to three rounds.
  Each kill checks the creation time at the moment of the kill: on Windows through the open
  process handle, which keeps the PID from being reused between the check and the kill; on Linux
  from `/proc` right before the signal. A PID that runs another process is left alone. What
  survives shows as `procs_left` on the run, in `swarmup runs` and in the desktop.
- When swarmupd starts, it sweeps the ledgers of runs that ended in the last 7 days for survivors.
- `swarmup procs RUN` lists the ledger with each process alive, killed or gone, and marks unsure ones
  with `?`. `--kill` stops what an ended run left; `--kill --pid N` stops one process, unsure
  ones included, after you checked it. The desktop **Runs** view has the same list, **Kill
  leftovers** and a **kill** link per process.

What can still escape or remains:

- A process whose parent started and exited between two snapshots, so swarmupd never saw the parent.
- On Linux, a process that was reparented after its parent exited and also left the run's process
  group (`setsid`).
- On Linux, the PID could be reused between the `/proc` check and the signal only if the kernel
  wrapped through the whole PID range in those microseconds.

Windows job objects would close the first gap on Windows; add them if it shows up in practice.

## Limits

swarmupd starts a run only when every limit has room. A refused `swarmup launch` names the limit, and
wake and schedules wait for room.

| Limit            | Setting                                      | Counts                                                    | Default                                                        |
| ---------------- | -------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------- |
| PC               | `max_runs`, `min_free_gb`                    | live runs on this PC; free memory                         | number of CPU cores; 4 GB                                      |
| Provider         | `runtimes.<name>.max_live`                   | live runs of that provider on this PC                     | none                                                           |
| Usage allowance  | `usage_pause_at`, `runtimes.<name>.pause_at` | the provider's plan windows, as its runs report them      | pause at 90% of a main-quota window until it resets            |
| Role per project | `roles.<role>.per_project`                   | live runs of the role on one project, over every provider | 1 for roles that write; 3 for `qa`, `reviewer`, `orchestrator` |
| Role total       | `roles.<role>.max_live`                      | live runs of the role on every project                    | none; 1 for `orchestrator`                                     |
| Checkout         | none                                         | live runs of roles that write in one folder               | 1                                                              |

- A run's project is its task's `project`, else its root's name. `claude:engineer` and
  `codex:engineer` count as one role. One task never has two live runs.
- **One writing run per checkout.** A run of a role that writes never starts in a checkout where
  another run of a role that writes is live or planned, whatever project either task names. A
  run's folder is the launch's `cwd`, else `swarmupd.agents.<id>.cwd`, else the top of the git repo
  of its task's root, so tasks in one root share a checkout. Its checkout is the top of that
  folder's git work tree, so two runs in different subfolders of one checkout count as one; each
  linked `git worktree` is its own checkout, and a folder outside git is its own. A run on a code
  task works in the task's worktree (see Task worktrees under Runtimes), so code tasks of one
  root run side by side, within the role's `per_project` limit. Other writing runs in one root,
  and code tasks with `swarmupd.task_worktrees: false`, run at once only when their projects live in
  different roots or their agents have their own checkout. Helpers work under their parent and are not counted, and
  neither are question runs or chat turns: a chat turn has `Edit` and `Write` denied, so it
  neither holds a checkout nor waits for one, whatever its role.
- **A writing run starts on a clean checkout.** While a git checkout has changed tracked files or
  untracked files outside task stores (`.swarmup/` and every root's folder), no run of a role
  that writes starts there; `swarmup waits` says `checkout has uncommitted changes in <top>` and
  names a file. Ignored files do not count. A checkout that is itself a task store is never
  checked. When such a checkout holds a writing run and no live or ending run works in it, swarmupd
  (`opsd:checkout`) posts once in `#general`, mentioning the human, so it lands in their Inbox:
  which run waits, the checkout and its first changed file. It posts again for that checkout only
  after it was clean once. A checkout with a live run gets no post: the changes may be that run's
  work, which its wrap-up commits.
- **No run beside a session outside swarmupd.** A session of an agent that swarmupd did not start
  (one with no `SWARMUP_RUN`, such as an agent CLI you opened yourself) often works on after its
  claim ended, say on a change request for the work it sent to review. When the task's newest
  claim is one such a session made on this PC, swarmupd starts no run on the task, and wakes no
  inbox run for an item about it, until `outside_session_minutes` (default 30; `0` never waits)
  have passed since that agent's last event on the task. `swarmup waits` says
  `a session of <agent> outside swarmupd worked on it <n> min ago and may still do`. The wait
  ends at once when that session releases, hands off or closes the task, or when anyone assigns,
  hands off or delegates it. A session that goes on takes the task with `swarmup start`: its
  live claim keeps the task out of swarmupd's queue, and a run that holds a task refuses that
  session's `start`, `progress`, `review` and other finishing commands (see
  [protocol.md](protocol.md), Claims across machines). An inbox run that started for other items
  still reads the whole inbox.
- **What a run leaves goes to a branch.** Codex runs in a sandbox that keeps `.git` read-only, so
  they cannot commit in their checkout (only in a worktree, see Runtimes). When a top-level run of a role that writes ends and its checkout has
  changes outside task stores, swarmupd commits them with the normal git on a new branch
  `<runtime>/<task>-<run>` (lowercase; `<runtime>/run-<run>` without a task), from the commit the
  run started on (`base` on the run record). The message is the task's title, then
  `Changes left by run <id> (<agent>).` The commit is built in a temporary index, so neither the
  index nor the checked-out branch takes it. swarmupd then restores those files to that commit, and
  deletes files the run added. A
  file that changed again after the commit, or whose staged version is in neither the commit nor
  HEAD, stays as it is and is named in the run's `run-end` event, so nothing is discarded that the
  commit does not hold.
  - The `run-end` event names the branch and the commit.
  - If the run ended without `swarmup review`, swarmupd sends the task for review with the commit and
    branch: to the reviewer the task's delegation expects, else the reviewer its plan item names
    (`review` in `task.md`), else the first active `qa` agent of another provider, else the
    human. If the run already asked for review, swarmupd comments to its reviewer where the
    files went. An approval then merges the commit and run-suffixed branch from that run-end note,
    not the older task branch named by the review sent before wrap-up.
  - swarmupd commits only once nothing of the run still writes: it first reaps the processes the run
    left behind and waits up to 30 seconds for the run's helpers to end, including helpers that
    ended first and are still reaping their own processes. Until then the run counts as live, so
    it holds its checkout and its task. If processes of the run or of a helper survive the
    reaping, or a helper is still running, swarmupd commits nothing and says so in the `run-end`
    event.
  - The run's record keeps how far this wrap-up got (`wrap_up`: `pending`, `committed`,
    `recorded`, `settled`, `done`). If swarmupd stops or restarts before it is `done`, the next swarmupd
    resumes it from that step: it reaps again, commits, records the `run-end` event and sends
    the task for review, each once. A branch the earlier swarmupd already created for the run is
    reused, and only the restore of the checkout is finished.
  - If HEAD is no longer the commit the run started on (the run, or a person, moved it) and
    changes are left, swarmupd commits nothing and says so in the `run-end` event; the checkout stays
    as it is for a person, and no writing run starts there until it is clean.
  - Runs that commit themselves (Claude) leave nothing, so nothing happens. Merging the branch
    stays with the orchestrator or a person after approval.
  - Any other top-level run, such as a `qa`, `reviewer` or chat run, gets the same wrap-up when
    its checkout had no changes outside task stores at its start, so what it leaves never holds
    writing runs. A run that started on a checkout with changes has no `base`, and swarmupd commits
    nothing after it: those changes were there before it.
- A finding filed with `swarmup finding --task ID` and a task created with `--parent ID` take the
  project of that task unless `--project` names another.
- A task that names no project counts under its root's default project: `project` in the root's
  `config.yml`, else the root's `name`. `project_aliases` there maps old project names to the
  current one, so tasks filed under two names count as one project.
- `roles.<role>.writes: false` marks a role that only reads code and posts to SwarmUp.
- **Bottleneck first.** Wake plans across every waking agent, in this order: review requests (one
  run per request; the run gives a verdict and holds no claim); tasks that resume after an answer
  or a change request; new claims; last, runs that only read new inbox items, since they name no
  work. Within each: priority, then the project with the fewest live runs, then age. Each planned
  run counts against the limits before the next is planned. When a project has `review_backlog`
  (default 3) tasks waiting for review, swarmupd starts no new work there for roles that write, and
  its reviewers may run up to `roles.<role>.burst` (default twice `per_project`), so reviews catch
  up before more work piles on. A review whose reviewer cannot run now (its provider is paused for
  usage or signed out) does not count: holding work does not make it start (AO-0341).
- **Review fallback.** A review waits for a reviewer of another provider than its author. When that
  provider cannot run (paused for usage or signed out) for `review_fallback_hours` (default 2;
  `0` turns it off; **Review fallback (h)** in **Settings**), counted from the later of the pause
  and the review request, swarmupd moves the review to the same role on the author's provider,
  such as `codex:reviewer` for Codex work while Claude is paused. It writes a `review-fallback`
  event whose text starts with `fallback: claude paused until 2026-11-18 17:00 UTC` (or
  `claude signed out since ...`); the review request stays the author's, and the verdict that
  closes it carries the same `fallback` text (`swarmup show` prints it). A reviewer the task names
  (its delegation's, else its plan item's) stays, as does a review whose author is a person or
  whose own provider cannot run either.
- **One note per pause.** When a usage pause leaves reviews or work owned by that provider's
  agents waiting, you get one Inbox note for the spell: until when, which tasks, and the options
  (wait, raise `pause_at` for that provider, or the review fallback and when it moves them). A
  sign-out's notice lists the same options. The spell is kept in `holds.json` in the state folder,
  so a restart neither repeats the note nor restarts the fallback's clock. `swarmup waits`,
  `swarmup runs` and the **Agents** view show the work such a provider holds as one `stalled`
  line per provider (`stalls` in `GET /api/waits`), not one line per task.
- **Helper runs.** A run that works on a task and still holds its claim starts helpers with
  `swarmup spawn [AGENT] -m PROMPT` (`POST /api/runs` with `parent`). A helper works on the parent's
  task, always in the parent's folder, under its claim. It may comment on tasks but never change
  their state (`SWARMUP_PARENT_RUN` marks it), counts against the PC, provider and usage limits but
  not the role limits, may not start helpers of its own, and stops when the parent ends (reason
  `parent-ended`), also when swarmupd restarts after the parent ended. `roles.<role>.max_children`
  (default 2) caps helpers per run. Sub-agents a runtime starts inside its own process (Claude
  Code's Agent tool) are not swarmupd runs: they share the run's provider allowance and are not
  counted.
- **Providers.** A task owned by `*:<role>`, or by nobody, goes to the first waking agent of the
  role whose provider has room, in the order of `roles.<role>.providers` (default: the order of
  `runtimes`). With `overflow: false` it waits for the first provider. A task owned by one agent
  (`claude:engineer`) waits for that agent.
- Providers do not limit how many sessions run at once; their plans limit usage in windows. Claude
  Pro and Max have a five-hour and a weekly window shared by Claude, Claude Code and the IDEs;
  Codex Pro has a weekly window, Plus and Business a five-hour and a weekly one. swarmupd reads them
  from run output: Claude Code's `rate_limit_event` in `stream-json`, and the `rate_limits` of
  the Codex session file named after the thread id in `codex exec --json`
  (`$CODEX_HOME/sessions`, default `~/.codex/sessions`). It keeps them in `usage.json` in the
  state folder. A provider that refused work for its limit is paused until the reset it reported.
  Runs whose output has no such event still count: a usage-limit error in the output (Claude
  Code's "usage limit reached", Codex's "hit your usage limit", an API `rate_limit_error`) pauses
  the provider until the reset it names, or for `usage_cooldown_minutes` (default 30).
- The part of the main quota over `usage_pause_at` stays for your own Claude and Codex sessions;
  runs already going finish. The main quota is the windows every run counts against: Claude's
  `five_hour` and `seven_day`, and every Codex window. `pause_at` applies to these only.
- **Windows of one model.** Other windows, such as one model's weekly allowance, never pause runs
  at `pause_at`, whatever their share: each new model can bring its own window, and the main
  quota decides. Such a window holds runs only once the provider refuses work on it
  (`status: rejected`, or a refusal that names it), and then only the runs that would use that
  model (the run's model, picked as in "Runtimes"); runs of other models go on. Claude Code's
  `rate_limit_event` names no model, so swarmupd maps window names to a word of the model's name:
  a name that ends in `_opus`, `_sonnet`, `_haiku` or `_fable` applies to that model, and
  `seven_day_overage_included` applies to `fable`. A refused window of no known model holds every
  run of the provider. A run with no model at any level uses the provider's default model, so a
  refused window holds it. `runtimes.<name>.model_windows` adds to or overrides that map, such as
  `{ seven_day_overage_included: fable }`; an empty value makes a window part of the main quota.
  The text names the model (`refused work at 100% of the seven_day_overage_included window
(fable runs only)`), `swarmup usage` shows each such window with its model, and `GET
/api/usage` lists the main quota's windows in `main_windows`.
- **Signed out.** The first run that cannot sign in (an expired OAuth session, no login, a bad
  API key) puts its provider in the signed-out state. swarmupd starts no run of that provider until it
  is signed in again: no task, review, inbox or schedule run, no helper and no chat turn. Runs
  already live go on.
  - You get one notice, in your inbox (the desktop app shows it as a notification) and as a
    banner at the top of the app. It names the provider, how to sign in again (Claude: run
    `claude`, then `/login`; Codex: run `codex login`), how swarmupd resumes, and which reviews wait
    for that provider. There is no second notice while the provider stays signed out, also across
    swarmupd restarts.
  - swarmupd checks the sign-in with the CLI's own status command, which sends no prompt: `claude
auth status` and `codex login status` (`runtimes.<name>.sign_in_check`, the arguments after
    `command` and `args`; `false` for none). It checks right after the failed run, then every 3 minutes,
    and starts the provider's runs again once the check says you signed in. A check that is
    missing, fails, or says "signed in" while runs still cannot sign in is not used: swarmupd then
    starts one run of the provider an hour instead, to try the sign-in.
  - A run that works clears the state, as do **Resume** in the app's banner, `swarmup daemon resume`,
    and pausing and resuming the provider in **Settings**.
  - When swarmupd starts, it checks the sign-in of each provider an agent runs on, and starts no run
    of a provider until its check answers, so a restart with an expired session does not start a
    burst of failing runs.
  - Work owned by `*:<role>` goes to the next provider in `roles.<role>.providers` meanwhile, as
    for a usage limit. Work owned by an agent of the signed-out provider by name, such as a
    change request sent back to `claude:engineer`, waits `signed_out_handoff_minutes` (default
    15; `0` never hands it over) from the later of the sign-out and the moment the task became
    `todo` for that agent, then swarmupd hands it to the same role on the next provider, with a
    handoff event that names the task's branch and worktree. It skips the provider of the
    reviewer the task expects (the delegation's, else the one its plan item names in `review` of
    `task.md`), and a wake never starts an agent of that provider on the task, so the author and
    the reviewer stay on different providers. Codex gets such work too: a writing
    Codex run commits in a worktree (AO-0155, AO-0234). Reviews that need the signed-out provider
    wait for it.
  - The state is kept in `signin.json` in the state folder. `swarmup usage`, `swarmup waits`, the
    **Agents** view and the **Board** show "signed out" as the reason work waits.
  - The chat answers a message it cannot send with how to sign in; your messages wait and go out
    once the provider is signed in again.
- **Failed starts.** A run that ends with an error within 10 seconds, without a sign-in error,
  is a failed start of its provider. swarmupd waits 1, 5 and then 15 minutes before the next run of
  that provider. After the fourth failed start in a row, it posts one message to you in
  `#general` and starts a run of that provider once an hour until one works. A run that works
  clears the count. To try again sooner, pause and resume the provider in **Settings**, use
  **Resume** or `swarmup daemon resume`, restart swarmupd, or send a chat message: chat turns skip the
  wait and never count. Usage limits have their own pause and do not count. The count lives in
  memory only.
- **Stuck tasks.** A run that ends without finishing frees its task, and the release note quotes
  the run log: its error lines and the agent's last message. When `stuck_runs` runs of a task in
  a row (default 3; `0` turns it off) end without finishing and with no work on the task between
  them (no progress, comment, ask, review or person; the lease renewals swarmupd writes while a
  run lives don't count as work), swarmupd stops starting it. It blocks the task for a waking,
  active PM of another provider than the stuck run's, and not signed out, else for you; never for
  a PM of the stuck run's own provider, which may be the broken one. It quotes the log with
  secret-looking lines removed, and files a `p1` finding owned by that PM. The same failure on
  other tasks is added to the open finding, so a broken sandbox is one finding. Unblock the task
  after the fix. This catches runs that fail in a way the failed-start count misses: codex:engineer
  ran 171 times on AO-0173, each run about a minute long and ending with exit 0 while its sandbox
  refused every shell call (AO-0173). Runs a person stopped, and providers paused for a sign-in, a
  usage limit or failed starts, do not trip it.
- **Review rounds.** When a task gets `review_rounds` `changes` verdicts in a row (default 3; `0`
  turns it off) with no approval between them, swarmupd does not wake its author for another
  round. At the next tick it blocks the task, as `opsd:watch`, for a waking, active PM that is
  not signed out, else for you. The block gives the count and the text of the last
  `review_rounds` verdicts, each cut to 600 characters. The PM narrows the task, splits it,
  changes the reviewer or escalates, then answers the block; the count starts again from there,
  and also after an approval or a reopen. Notes on the task do not reset it, and a task a person
  owns is left alone. swarmupd logs each stop as a `warn` line that starts with `review-rounds:`
  and names the task, the count, the limit, the author and the reviewers, so you can tune the
  limit from the log. Before, nothing acted on repeated change requests: AO-0110, a docs-only
  proposal, took at least six.
- **Plan checks.** When agents wrote new `swarmup start` plans or checkpoint `--next` steps on
  open tasks that have a decision in force, swarmupd starts one run of a waking, active PM that
  is not signed out, at most once per `plan_check_minutes` (default 30; `0` turns it off). The
  run's prompt lists each plan with its event id and author, and the decisions in force for its
  task; 40 plans at most, the rest wait for the next check. The PM compares them and, for a
  plan that conflicts, comments to the worker and to you: `contradiction with D-NNNN (date):
<line>` with `keep` and `change` options and a recommendation. It cannot block the task, which
  the worker holds. Plans of a person or a PM, of a closed task, and of a task without a
  decision in force start no run, and neither do plans written before swarmupd first ran with
  this check. A check that a limit holds back starts once there is room. The state is
  `plan-check.json` in swarmupd's state folder.
- Limits are per PC. A provider account spans PCs: with swarmupd on two PCs, set `usage_pause_at` or
  `max_live` on each to share it.
- `swarmup usage` and `GET /api/usage` show each provider's windows, live runs and whether it is
  paused. `swarmup waits` and `GET /api/waits` list the wake plan: what waking agents could start, in
  order, with why each waits (the first limit in the way for each agent, or a review backlog).
  `swarmup runs` ends with what waits, the desktop **Board** shows the reason on each waiting task,
  and the **Agents** view shows the plan and each provider's usage.

## Config

The `swarmupd` section of the user config (`%APPDATA%\swarmup\config.yml`,
`~/.config/swarmup/config.yml` or `SWARMUP_CONFIG`). A config from an earlier version names
the section by its earlier key; swarmupd reads and edits that section as it is while the file has
no `swarmupd` key. To move to the new name, rename the key in the file. When a file has both,
swarmupd uses `swarmupd` alone.

A task store's `swarm.yaml` can hold `runtimes.<rt>.{model, effort}` and `roles` for the whole
team; a key set here wins over the same key there. See [docs/definitions.md](definitions.md).

```yaml
me: human:dawid
swarmupd:
  port: 4747 # 0 picks a free port
  tick_seconds: 15
  proc_seconds: 5 # how often the processes of live runs are looked at
  max_runs: 24 # default: the number of CPU cores
  min_free_gb: 4 # no new run below this much free memory
  usage_pause_at: 0.9 # no new runs on a provider past 90% of a main-quota window
  usage_cooldown_minutes: 30 # pause after a usage-limit error that names no reset
  signed_out_handoff_minutes: 15 # hand named work of a signed-out provider to another; 0: never
  budget_minutes: 180
  wake_cooldown_minutes: 10
  outside_session_minutes: 30 # no run on a task a session outside swarmupd just worked on; 0: never
  stuck_runs: 3 # block a task for a PM after this many unfinished runs in a row; 0: never
  review_rounds: 3 # block a task for a PM after this many changes verdicts in a row; 0: never
  plan_check_minutes: 30 # a PM checks new plans against the decisions at most this often; 0: never
  sync: true # commit, pull and push each root when its sync policy says so
  reclaim_worktrees: true # remove a closed task's clean worktree; its branch stays
  reclaim_after_minutes: 60 # how long a task stays closed before that
  scratch_days: 2 # how long a run's scratch folder stays after the run
  artifacts: # what swarmupd keeps of each run's artifacts (#run-artifacts)
    max_files: 20 # files per run
    max_mb: 25 # megabytes per run, all files together
    keep_days: 30 # how long they stay after the run ends
  log_days: 14 # how long a run's log and process ledger, and a merge's log, stay
  repair_stores: true # Windows: make what a Codex sandbox session left in a store writable again
  review_checks: false # true: run the merge checks for a Codex reviewer, whose sandbox cannot
  remove_stale_temp: false # delete temp files older than an hour from each root's .ops/tmp
  resume_on_changes: true # a task back with changes resumes its last run's session
  resume_max_hours: 24 # how long after its run ended a session may be resumed
  experiments: true # false: runs started here ignore swarm.yaml experiments and run the base
  seeded: 1 # the defaults were written once; from then on runtimes lists every provider
  runtimes:
    claude: { command: claude, model: opus, effort: medium } # effort: --effort for Claude
    codex: { command: codex, pause_at: 0.95, effort: high } # -c model_reasoning_effort=high
    # model_windows: usage windows that hold only one model's runs; '' counts a window for all
    # claude: { command: claude, model_windows: { seven_day_overage_included: fable } }
    hermes: { command: hermes, args: [run, --json, '-'], unset_env: [GH_TOKEN], paused: true } # paused: no new runs
    # sign_in_check: the status command's arguments after `command` and `args`; false: none, try a run hourly
    other: { command: other, sign_in_check: [whoami] }
  # Without `seeded`, entries merge into the default claude and codex key by key, as before.
  review_backlog: 3 # reviews waiting in a project that hold new work there
  review_fallback_hours: 2 # move reviews of a paused or signed-out provider to the author's; 0: never
  roles:
    engineer: { per_project: 1, providers: [claude, codex], overflow: true, max_children: 2 }
    qa: { per_project: 3, burst: 6 } # qa and reviewer only read
  agents:
    codex:engineer: { wake: true, budget: 2h, model: gpt-5-codex, effort: medium }
    claude:qa: { wake: true, cwd: 'C:\dev\my-project' }
    claude:pm: {} # an agent with no settings of its own
  schedules:
    - name: digest
      at: '09:00' # daily, local time; or every: 30m
      agent: claude:pm
      prompt: Write the daily digest of open tasks and post it to the swarmup channel.
      paused: false # true keeps it without starting runs
  triggers: # per root: run the root's git triggers (triggers/*.yaml) on this machine; off by default
    v2: true
  hooks: # the inbound webhook listener (see "Inbound webhook triggers"); off by default
    enabled: false
    port: 4748
    host: 127.0.0.1 # loopback; the public URL comes from your own tunnel
    direct: { v2: { linear-issue: true } } # per root and trigger: run the action, not a finding
  repeats: true # create the tasks of due repeats; false on every PC but one that shares a store
  test_changes: # per root: the test and check configuration files a review prompt lists changes of
    v2: { tests: ['**/test/**', '*.test.*'], checks: [package.json, 'vitest.config.*'] }
  bench: # benchmarks the desktop app lists, beyond each root's .swarmup/benchmarks/ (docs/benchmarks.md)
    sets: ['C:\work\benchmarks\tally.yaml'] # set files, or folders of them
    results: ['C:\work\bench-results'] # more folders of run folders, beyond <state>/bench/
    prices: # USD per million tokens, over the built-in prices, for Codex costs estimated from tokens
      gpt-5.6-sol: { input: 5, cached_input: 0.5, output: 30 }
  judge: # the LLM judge of rubric criteria (docs/protocol.md#rubric-files)
    runtime: claude # or codex
    model: sonnet # default: sonnet for Claude, the runtime's own model for Codex
    effort: low
    budget_min: 5 # minutes one judgment may take before swarmupd stops it
    at_merge: false # true: judge rubric criteria at merge; spends tokens on every merge that has one
    scorers: false # true: judge with the rubric scorers of the roots this machine merges, or [root, ...]
    # daily_tokens: 100000 # the most tokens rubric scorers spend a day here; lowers each store's cap
  mcp: # MCP servers role files may name; values from secrets.yml (see "MCP servers")
    servers:
      search:
        { command: search-mcp, env: { API_KEY: { secret: SEARCH_KEY } }, agents: [researcher] }
```

- **Wake:** each tick, swarmupd carries out the wake plan (see "Limits"): one run per review request,
  per task in the waking agents' queues that has no live run, and per agent with new inbox items
  and no run, as long as the limits have room. An inbox item counts as seen once an inbox run
  reads it, or once a run works on the task it is about.
- **Schedules** start their agent when due and the limits have room. The desktop **Schedules**
  view and `/api/schedules` add, change, pause, run and delete them in the user config.
- **Git triggers** (`triggers/<name>.yaml` in a task store, see
  [Triggers](definitions.md#triggers)) fire in the same step as schedules, on a machine whose
  `swarmupd.triggers.<root>` is true, that trusts the store's exact trigger set
  (`swarmupd.trusted_defs.<root>.triggers`, written by `swarmup defs trust`) and that their
  `runs_on` names; a `run` trigger also needs the agent's `wake: true`. `triggers.json` records when
  each last fired here, so each fire time starts once, across restarts.
- **Repeats** (repeating tasks, see [the protocol](protocol.md#repeating-tasks)) create their
  task each tick when a slot is due or a condition holds, before the wake plan, so the new task
  can start in the same tick. A schedule starts an agent run; a repeat creates a task. Paused
  swarmupd creates none; on resume or the next start each repeat fires once for the latest slot it
  missed. Repeats live in the task store (`repeats/<name>.md`), not in the user config; the
  desktop **Repeating** view and `/api/repeats` manage them.
- **Changes from the app:** `POST /api/settings` and `/api/schedules` edit the user config in
  place (comments kept, written through a temporary file), validate the result before writing, and
  reload it: roots, limits, agents and schedules apply from the next tick; `port` and
  `tick_seconds` at the next start.
- **Sync** runs `swarmup sync --auto` logic for each root only when a pull or push is due, so commits
  happen at sync times, not every tick.

## Chat

The desktop **Chat** view is one conversation with the PM (`swarmupd.chat.agent`, default `claude:pm`,
which every new config seeds).

- **Each message is a run.** swarmupd starts a run of the chat agent with no task, under every limit
  in [Limits](#limits). The `pm` role is read-only (`writes: false`, no `Edit` or
  `Write`, claims only `question` tasks unless its role file sets `can_claim`), so a chat turn
  never waits for an engineer run or a merge on the same checkout. One agent runs once at a time:
  a message sent while another run of the chat agent is live waits, and the view says why. Messages sent while a turn runs wait for the next turn,
  which reads them all.
- **One session.** The first turn starts a Claude session with `--session-id`; later turns pass
  `--resume`, so the context carries from message to message. The first turn's prompt holds the
  role file and the chat rules; later turns get a short reminder. A turn that fails without a
  reply drops the session, and the next message starts a new one. The chat runs on Claude only:
  only Claude runs get a session to resume and a streamed reply, so `swarmupd.chat.agent` refuses an
  agent on any other runtime.
- **What it may do.** A chat turn's tools are the role file's `tools`, else `Read`, `Grep`,
  `Glob`, `git log` and `git show`, plus `swarmup`. `Edit`, `Write`, `swarmup verdict` and `swarmup decide`
  are always denied. Its prompt allows creating tasks, comments, assigning, retyping, priority,
  parking, channel posts, findings and answering agents' asks; never a verdict, a vote decision,
  an answer for the human, or claiming and working a task.
- **Decisions.** Each message a person wrote in the app carries its id in the prompt. When the
  person states a decision, the prompt tells the agent to record it in the same turn with
  `swarmup decision "one line" --source chat:<message id>` and to give the new id and the one
  line in its reply; see [Sources](protocol.md#sources).
- **Streaming.** swarmupd reads a live turn's log (`--include-partial-messages`) every 300 ms and
  sends the reply so far as a `chat` event. When the turn ends, the reply is saved with what the
  agent did in SwarmUp during the turn (task events, new tasks and channel posts by the agent
  between the run's start and end), shown as links.
- **Mentions.** With `swarmupd.chat.mentions` (default `true`), each tick reads channel posts that
  mention the chat agent (`@claude:pm` or `@*:pm`) and adds them to the chat.
  The turn answers in the channel with `swarmup channel post` and sums up in the chat. Those mentions
  never wake an inbox run of the chat agent. The first time, swarmupd reads mentions of the last 24
  hours.
- **Stop.** **Stop** ends the live turn and drops the messages no turn read yet. With no turn live,
  it ends the chat agent's other live run that queued messages wait for.
- **New conversation** starts a new session with no messages, refused while a turn runs. The old
  conversation stays in `chat-<id>.json` in the state folder.

The conversation lives in `chat.json` in the state folder, on this machine only.

```yaml
swarmupd:
  chat:
    agent: claude:pm # one Claude agent, no wildcard
    mentions: true # channel posts that mention it join the chat
    budget: 20m # one turn; default: the agent's budget
```

## Projects

A project is a data root that `roots` in the user config lists. Its options sit beside `roots`
under `root_options`, keyed by the folder as `roots` lists it, so `roots` stays a list of folders
for every reader, older builds included:

```yaml
roots:
  - C:/dev/shop
  - C:/dev/blog
root_options:
  C:/dev/shop:
    archived: true # off the board; swarmupd starts no run on its tasks
    name: shop # the root's own name, recorded on archive
    label: Web shop # the name the app shows; the root's own name stays its id
```

- **Archive** leaves the root in `roots`, but no reader loads it: not swarmupd, the app or
  `swarmup`, not from inside its repo, and not through its Master Repo copy. swarmupd wakes no
  agent on its tasks. A run that started before the archive finishes, since swarmupd hands each
  run its roots in `SWARMUP_ROOTS`, which the archive flag does not filter. Archive records the
  root's own `name` too: the Master Repo copy is found by that name, so it stays hidden when the
  folder later goes missing or cannot be read. **Unarchive** clears the flag and the name.
- **Label** sets the name the app shows. The root's own `name` in its `config.yml` stays the id
  that task references use.
- **Relocate** points the entry at another folder, keeping its place in `roots` and its options.
  The folder must hold a data root, and no other entry may list it. Nothing on disk moves.
- **Remove** drops the entry and its options from the user config. Nothing on disk changes: the
  folder, its tasks and its history stay, and adding the folder again brings the project back.
  `swarmupd.code.<name>` and `swarmupd.merge.<name>` stay too.

Each change edits the user config, keeping comments and other keys, and swarmupd reads it again at
once, as after **Add project**:

| Call                           | Body                                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `GET /api/projects`            | Every listed root, archived ones included: `root`, `name`, `label`, `archived`, `found` |
| `POST /api/projects/archive`   | `{ "root": "C:/dev/shop", "archived": true }` (`archived` defaults to `true`)           |
| `POST /api/projects/unarchive` | `{ "root": "C:/dev/shop" }`                                                             |
| `POST /api/projects/label`     | `{ "root": "C:/dev/shop", "label": "Web shop" }` (`null` or `""` clears it)             |
| `POST /api/projects/relocate`  | `{ "root": "C:/dev/shop", "to": "D:/shop" }`                                            |
| `POST /api/projects/remove`    | `{ "root": "C:/dev/shop" }`                                                             |

Each `POST` answers with the project list after the change; runs cannot make these calls. The
desktop app's page may make every call but `relocate`, whose folder only the main process's folder
dialog may pick.

## Scores

Scorers grade runs, tasks and agents from what SwarmUp already records: task events and run
records. Each scorer measures one narrow failure mode and names the definition to change when it
fails, such as a role file, a task's `done_when` or the merge checks. The built-in scorers are
deterministic and call no model. A store's [rubric scorers](definitions.md#rubric-scorers) add
scores an LLM judge gives, on a machine that turns them on.

```bash
swarmup scores                          # per agent: each scorer's mean, pass rate and worst tasks
swarmup scores --agent claude:engineer  # one agent, with its 10 worst tasks per scorer
swarmup scores --task AO-0300           # one task's scores, each with its evidence
swarmup scores --since 2026-11-01       # tasks and runs from that date; agent scores too
swarmup scores --by-variant             # each agent's task and run scores per variant, base first
swarmup scores --refresh                # compute again and keep them in state.db
```

A task or run score carries the definitions its work started with, when swarmupd ran it:
`defs_hash` (the short hash), `variant` and `experiment`, from the run record or, for a task,
the newest `run-start` of the agent the score counts for. `--by-variant` groups by `variant`, which
is how you read an [experiment](definitions.md#experiments).

| Scorer                      | Level | Value                                                                                                                                                          | Pass by default |
| --------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `criteria-pass-rate`        | task  | share of criteria marked `pass` in the `criteria` map of the approving verdict; no score without one                                                           | 100%            |
| `verdict-completeness`      | task  | for the agent reviewer that approved, the share of the task's prose criteria its verdict marks `pass`, `fail` or `na`; unmarked ones are named                 | 100%            |
| `review-rounds`             | task  | reviewers' `changes` verdicts before the approval                                                                                                              | at most 1       |
| `merge-failures`            | task  | `changes` verdicts of `opsd:merge`: merges that failed and sent the task back                                                                                  | 0               |
| `cost-per-merged-task`      | task  | tokens of every run of a merged task up to its merge, review runs included; minutes and runs as extras                                                         | none            |
| `human-touches`             | task  | on a done task: agents' asks to a person, and a person's answers, verdicts and comments                                                                        | 0               |
| `escalation-correctness`    | task  | per asking agent, the share of its asks to a person on a task whose type or label is on the escalation list (`HUMAN_REVIEW_LABELS`), or with an `ask --reason` | 100%            |
| `recommendation-acceptance` | agent | share of the agent's recommendations (`ask --recommend`, review requests) the answer or verdict took (`accepted`)                                              | at least 70%    |
| `stuck-runs`                | agent | share of ended runs that failed: no work event before an unfinished release, a stuck block, a non-zero exit, budget, tokens, lost                              | at most 10%     |
| `orientation`               | run   | tool calls of a writing run before its first edit, from its log; the share of tool-result bytes read by then as an extra                                       | at most 30      |
| `post-approval-edits`       | task  | on a published task: the share of words the person changed between each approved file and what was published (the `publish` event's `edits`), for the writer   | at most 10%     |

- A task score counts for the task's author: the last agent to ask for review, else the last to
  claim it. `escalation-correctness` counts for the agent that asked. `post-approval-edits`
  counts for the author of the approved task the published file came from, such as the draft a
  publish task waits on; its lever is that writer's role file.
- `swarmup published`, `swarmup publish` and **Mark published** record `edits` on the `publish`
  event: per published text file, words taken out plus words put in (from a longest common
  subsequence of the words) between its approved blob and its blob at the published commit, over
  the words of both. 0 is published as approved; 1 is rewritten. A run score counts for the
  run's agent.
- Task and run scores fall in a window by the time of their subject: the approval, the merge, the
  closing event, the last ask or the run's start. Agent scores count the events and runs in the
  window.
- `escalation-correctness` counts an ask to a person off the escalation list as right only when
  it names why with `--reason` (`direction`, `access`, `irreversible` or `external`). Edits made through a shell command
  do not count as the first edit for `orientation`. Run logs stay `log_days`, so `orientation`
  covers the runs whose log swarmupd read while it was there.
- Thresholds and switches live in the user config:

  ```yaml
  swarmupd:
    scorers:
      review-rounds: { pass: 2 } # pass with up to 2 rounds
      orientation: { enabled: false }
      copy-quality: { sample: 0.1 } # a rubric scorer in git: judge at most 10% here
  ```

- A task store can set a scorer's threshold and filters for its own work in
  `scorers/<id>.yaml` (see [Scorers in git](definitions.md#scorers-in-git)). The user config
  still wins: its `pass` over the store's, and its `enabled: false` everywhere.

swarmupd computes the scores a minute after it starts and then at most once a minute, only when a
task or run changed, such as a run end, a verdict or a merge. It reads only the events of tasks
that changed, reads each ended run's log once, and writes a row only for a score whose value
changed. `swarmup scores` computes them from the files, as `swarmup report` does; `--refresh` asks
swarmupd to compute and keep them, or writes `state.db` itself when swarmupd is not running.
`swarmup report` and the desktop **Reports** view show each agent's scores for the report's window,
rubric scorers' scores after the built-in ones, and the desktop **Agents** view shows each agent's scores with a trend. See
[Scores in the app](desktop.md#scores-in-the-app).

The desktop reads three shapes of the API:

- `GET /api/scores` gives each scorer line a `description` and a `lever`, and lists every active
  scorer in `scorers` with its threshold. With `task=root/ID`, `results` holds the task's scores
  and the run scores (`orientation`) of its runs, each with its evidence: what the task panel
  shows.
- `GET /api/scores/history` answers `{ since, until, bucket, series }`: per agent and scorer, one
  point (`at`, `value`, `n`) per hour for a window of two days or less, else per day. A task or
  run score counts in the bucket of its subject's time, as the mean of the bucket. An agent score
  is its last row of the bucket in `state.db`, and the last row before `since` opens the trend.
- `GET /api/runs?limit=` adds `orientation`: per ended run on the page, what the score keeper read
  of its log (`calls` before the first edit, `share` of tool-result bytes read by then, `edited`,
  `pass`), from memory, with no log read. `resumed=1` keeps runs that resumed a session and
  `model` runs of one model; `models` lists the models of the range.

## Self-improvement

Scorer failures turn into reviewed changes to agent definitions, never into learn notes; learn
notes that keep mattering turn into rules in a role file the same way. The loop has four steps, and
only the last one changes a definition file:

1. **Trigger.** At most every `check_hours`, swarmupd counts each agent's distinct failing task and
   run scores of the last `max_age_days` days. An agent at or over `threshold`, with no open
   improvement task and no open proposal, gets one: a `task` labeled `improve`, owned by the
   improver (`agent`) and created by `opsd:improve`. Its body lists the failing scorers with their
   values, levers and evidence, and the `Agent:`, `Scorers:` and `Evidence:` lines
   `swarmup defs propose` reads. The trigger is off by default.

   With `notes: true`, the trigger also files one for each agent with learn-note promotion
   candidates (`swarmup kb --promote`, on its defaults), on the same conditions, titled
   `Improve <agent>: fold N learn note(s) into the role`. Its body lists the notes with why, and
   the `Agent:` and `Notes:` lines. A note that an earlier improvement task of the agent named,
   open or closed, is not filed again on its own: it was folded in, or a person turned the
   change down. `notes` works without `enabled`.

2. **Proposal.** The improver (`packages/core/templates/agents/claude-improver.md`) reads the
   scores, the evidence tasks' threads and the agent's role file, finds one pattern, writes the
   smallest overlay that addresses it in its scratch folder, checks it with `swarmup validate`, and
   records it with [`swarmup defs propose`](definitions.md#proposals). For a learn-note task, it
   folds each lesson that still holds into the role file as one short rule and ends the
   proposal's message with a `Notes:` line naming the notes it folds in. swarmupd runs the improver
   read-only: a Claude run may edit only in its scratch folder, and no run may edit `agents/` or
   `variants/`. No run may edit the store's `rubrics/`, `workflows/` or `triggers/` either (W8):
   they are the yardsticks work is judged by and what starts runs.
3. **Benchmark gate.** With `benchmark` set, swarmupd starts two detached bench runs for each new
   proposal, as the app's **Run benchmark** does: the base and the variant, each with the agent's
   role file in the prompt (`--role-file`, `--variant`). When both end, it comments the
   `bench compare` table on the proposal's task with a verdict: **better**, **worse** or **same**,
   on the pass rate, then the hidden pass rate, and records the result in the proposal's
   `proposal.json`, where `defs promote` checks
   [`improvement.requires`](definitions.md#improvement-policy). The gate is off without
   `benchmark`: it spends tokens.
4. **Decision.** A person promotes the proposal (`swarmup defs promote`, or **Promote** in the
   app) or rejects it with a note. When the proposal's task or message names notes on a `Notes:`
   line that still exist, `defs promote` prints the `swarmup kb archive` command for them; it never
   archives them itself.

```yaml
swarmupd:
  improve:
    enabled: false # file improvement tasks on its own
    notes: false # also file one for an agent's learn-note promotion candidates
    threshold: 10 # distinct failing task and run scores of one agent
    max_age_days: 7 # only scores of the last 7 days count
    agent: claude:improver # who works the task
    check_hours: 3 # how often swarmupd looks at the scores
    benchmark: # the gate; off without it
      set: C:\dev\swarmup-store\tally\.swarmup\benchmarks\tally.yaml # a set swarmupd lists
      repo: C:\dev\swarmup-testbed
      hidden_dir: C:\dev\swarmup-store\tally\hidden
      entries: [TB-02, TB-08] # all entries by default
      repeat: 1
      budget_min: 20
```

- The set must be one swarmupd lists: in a root's `.swarmup/benchmarks/` or under
  `swarmupd.bench.sets`. The runs go to `<state>/bench/` and show in the **Benchmarks** view.
- swarmupd keeps each proposal's benchmark in `improve.json` in its state folder, by variant and
  hash: a proposal benchmarks once, and again only when its hash changes.
- **Propose an improvement** on an agent's failing scorer in the app files the improvement task
  now, with every kept failing score of the agent, whatever the trigger's settings. **Fold into
  role** on a promote candidate in the **Knowledge** view files the learn-note task for that agent
  now, with every candidate for it, named before or not. When `agent` is not a configured agent
  here, so no run would pick the task up, either one goes to the person who asked, with a line
  that says so; they fold the change in with **Propose a change** or assign the task on.
- The API: `GET /api/defs/variants` lists each variant with its diff against the base (`diffs`)
  and its benchmark (`benchmark`); `POST /api/defs/variants/<name>/promote` and `.../reject`
  (`{ root?, message }`) and `POST /api/improve` (`{ agent, kind? }`, where `kind: 'notes'` files the learn-note task)
  are for a person: a run's token gets 403. Promote takes `force: true` for the override
  `defs promote --force` makes. `GET /api/defs/promoted` lists the recorded promotes of each
  store, newest first, with the files each changed and those changed since (`changed`);
  `POST /api/defs/promoted/<name>/rollback` (`{ root?, message, force? }`) does what
  `defs rollback` does, for a person only.

## Merging approved work

With `swarmupd.merge.<root name>` set, swarmupd merges a task's work into a base branch once a review
approves it. The setting lives in the user config, not in the task store's `config.yml`, so the
commands swarmupd runs are set on each machine and never arrive through a sync.

```yaml
swarmupd:
  merge:
    v2: # the root's name
      base: v2 # the branch approved work goes into
      checkout: 'C:\dev\my-project' # where the base is built; default: the root's git top
      checks: # run on the rebased work, in swarmupd's own worktree
        - npm run leaks # a bare command runs on every merge
        - run: npm ci --no-audit --no-fund # runs only when the work changes one of `paths`
          paths: ['**', '!**/*.md', '!changelog.d/**', '!assets/**']
        - run: npm run typecheck
          paths: ['**', '!**/*.md', '!changelog.d/**', '!assets/**']
        - run: npm run lint
          paths: ['**', '!**/*.md', '!changelog.d/**', '!assets/**']
        - run: npm test -- --changed v2 # only the tests the change reaches; name the `base`
          paths: ['**', '!**/*.md', '!changelog.d/**', '!assets/**']
      build: [npm run build] # run in `checkout` after the base moved
      install: [npm install --no-save --no-audit --no-fund] # before `build`, when a lockfile changed
      timeout_minutes: 30 # per command
      batch: 8 # most approved tasks merged together with one run of `checks`; 1 merges each alone
```

- **Checks in git.** A store's `swarm.yaml` can keep the merge checks too (`checks.<name>`, see
  [Merge checks in git](definitions.md#merge-checks-in-git)). They run only on a machine where a
  person ran `swarmup defs trust`, which keeps the hash of the exact set in
  `swarmupd.trusted_defs.<root>.checks`; any change to a command or its paths skips them again until a
  person trusts the new set, and each merge says so in `opsd.log`. A machine that sets
  `swarmupd.merge.<root>.checks` runs its own list instead. `base`, `checkout`, `build` and
  `install` stay in the user config.
- **Rubric criteria.** With `swarmupd.judge.at_merge: true`, after the task's `command` and
  `check` criteria pass, swarmupd judges its `rubric` criteria against the diff of the rebased
  work from the base, with the judge of `swarmupd.judge`. A score below a criterion's `pass` sends
  the task back like a failed check; the results land on the `merge` event or the send-back. A
  judgment that gives no score (a timeout, a signed-out runtime, an answer it cannot read) is `na`
  with why, and the merge goes on. A task with rubric criteria to judge merges alone. Off by
  default: each judgment spends tokens.
- **Project map.** A repo with a project map (`.swarmup/map/`, see [map.md](map.md)) can gate
  merges on it with a plain check entry, `swarmup map check --base <base>` (for this example,
  `--base v2`): it fails when the work changes a path no node covers, breaks a link or leaves
  `_INDEX.md` stale, and prints its warnings in the check output. It runs in swarmupd's worktree
  like any other check, with `swarmup` from the `PATH` swarmupd runs with; use
  `node packages/cli/dist/main.js map check --base <base>` in a repo that builds SwarmUp itself.
  Map files sit in a `.swarmup/` folder, but swarmupd counts `.swarmup/map/` as code: a branch
  that changes them merges with the work instead of going back as a task store change.
- **Where the work is (AO-0384).** `swarmup review` records the HEAD commit, the branch and the
  repo kind (`code` or `store`) of the git checkout it runs in as the fields `commit`, `branch` and
  `repo` of the review event (no commit or branch on a base branch or a detached HEAD);
  `--commit` with `--branch` overrides the checkout, and a `<commit> on branch <name>` in the
  message that is not the checkout's HEAD wins over it, with a note. The merge reads these fields
  before the review's text, so the wording no longer decides what is merged. A checkout counts as
  the store's repo when a root's task store is in it and either that root's code is a checkout of
  its own (`swarmupd.code.<root>`, as for a store repo that holds several roots beside notes and
  docs) or its HEAD holds nothing at the top but store folders and dotfiles. From the store's repo,
  a commit named in the message that the store repo does not have, or one named by `--commit` that
  only a root's code checkout has, is recorded as `repo: code`, with a note, so code work named
  from the store folder is still merged; a `--commit` neither has is refused. An approved review with `repo: store`
  is store work that `swarmup sync` already pushed: swarmupd records "nothing to merge: store work,
  synced" (a `no_merge` comment), files no finding, and the tasks blocked on it go on; the
  approval itself does not hold them for a merge. An approved `publish` task (W8) has nothing to
  merge either: swarmupd records "nothing to merge: a publish task changes no files", and its
  approval holds no task back. Reviews without the fields (older ones, or sent
  from outside a checkout, or from a detached HEAD) are read from their text, as below.
- **What it merges.** A task whose last verdict approves it, when the review that verdict answers
  names `<commit> on branch <name>` (the form `swarmup review` asks for, and the one swarmupd's own
  leftover reviews use) or `branch <name>`, which merges the branch tip. The commit wins over the
  tip: swarmupd merges what the reviewer approved. A `branch <name>` counts only when `<name>` is a
  branch in the repo, since prose such as "this branch does not touch it" has the same shape.
  When that review names neither, swarmupd takes the newest earlier review that names a branch the
  repo has, and merges that branch's tip. The commit may be in code font or bold
  (`` `abc1234` on branch `x` ``), and so may the name; a name in code font is read as written, so
  `` `__wip__` `` is the branch `__wip__`, while a bold `__wip__` is `wip`. A code span that a
  longer word runs on from, as in `` `feature`-old `` or `` `feature`/next ``, names no branch; that holds for `` `feature`_ `` too,
  where the underscore closes no emphasis that opened before the span. A commit the repo lacks gets a note to the human, never an
  earlier review's work. Only verdicts after swarmupd first saw the root's
  setting count (`merge.json` in the state folder), so turning it on merges no old work.
- **Nothing to merge.** Work that is already in the base gets a merge event that says so, and
  the tasks blocked on it go on. Not when swarmupd took the work from an earlier review or a loose
  `branch <name>`, and the approved review mentions a commit that the base lacks (a commit that
  is not in the repo, or not an ancestor of the base or of the work taken): then the branch is
  likely an empty one and the approved commit never reached the repo. swarmupd records no merge,
  files a `p1` finding for the PM that is linked from the task and names the commits, and the
  task and the tasks blocked on it keep waiting for the merge. A word counts as a commit there
  when it is 7 to 40 hex digits and has both a digit and a letter, or when the text says it is a
  commit: it follows `commit`, `sha`, `hash` or `rev`, or it is in code font or bold. That covers
  a commit id of digits only or letters only (`commit 1234567`). Capitals count as well
  (`commit ABCDEFA`, `023F19E on branch x`): git reads them as the same commit.
- **Uncommitted changes in the task's worktree.** Before it merges, swarmupd looks at the worktree
  that has the review's branch checked out and at the task's own (`out/wt-<ID>`). The repo's own
  checkout counts when it has the review's branch checked out (a run without a task worktree
  works there), unless that branch is the `base` of this root's merge; the `base` of another
  root does not count. When one has
  uncommitted changes, the commit the review names lacks part of the work. If the run that asked
  for the approved review ended with a `run-end` that says swarmupd could not commit what it left
  (the `review` event names its run, and only that run's `run-end` counts: an earlier run of the
  same author does not, even when its `run-end` arrives after a later review, and a review made
  outside a run ties to none),
  and the worktree is still on the commit to merge, swarmupd commits the changes on a branch of
  their own (`<runtime>/<task>-<run>-merge`), restores the worktree and merges that commit; the
  `merge` event says so. A merge that starts again after that commit (the PC slept, a check
  timed out, swarmupd restarted) finds the branch by its name and merges it, as long as it sits
  on the commit to merge. When a file changes again while swarmupd commits (or has a staged
  version the commit lacks), the commit is not all of what the run left: the file stays in the
  worktree, nothing is merged, and the task goes back to its author with a `changes` verdict
  that names the file and the branch. swarmupd reads the worktree again after the commit, and
  after a commit that found nothing to commit (a staged version of a file that was changed back,
  a change inside a submodule): changes still there send the task back the same way, and only a
  clean worktree lets the merge go on. Any other changes send the task back to its author with a `changes`
  verdict that names the files, and nothing is merged. A listed worktree whose folder is deleted
  holds nothing and is skipped. When git cannot list the worktrees, read
  one of them or read that branch, or swarmupd cannot look at the folder of one (no access, a
  drive that does not answer), swarmupd merges nothing and looks again on the next tick;
  after 3 failed looks in a row it comments to the human and waits for the task to change. A run
  that asks for review while swarmupd cannot commit what it left gets a comment to the reviewer
  that says where the changes are.
- **How.** One merge at a time, started when no writing run is live in `checkout`. In its
  worktree (`<state>/merge/<root>`, kept between merges so installed packages stay), swarmupd rebases
  the commit onto the base and runs `checks`; writing runs in `checkout` start as usual
  meanwhile. Once the checks pass, swarmupd holds `checkout`: no writing run starts there until the
  build is over (`swarmup waits` says `swarmupd merges <task> into <base>`), and a writing run that
  started during the checks ends first. Then swarmupd fast-forwards the base: with
  `git merge --ff-only` where the base is checked out, so the work tree follows and local
  changes are never overwritten, else by moving the ref only if it did not move. When the base
  moved meanwhile (a task store sync, another merge), swarmupd rebases again, and runs the checks
  again only if code changed. Then it runs `build` in `checkout` and adds a `merge` event
  (`opsd:merge`) with the new commit to the task.
- **Several approved tasks at once.** When more approved tasks of the root wait as a merge starts
  (up to `batch`, default 8), swarmupd merges them together (AO-0381): it rebases them in turn,
  oldest approval first, onto one candidate off the base, runs `checks` once on the candidate,
  moves the base there and runs `build` once. Each task gets its own `merge` event with the
  commit that holds its work and the other tasks of the batch; the last task's event has the
  build's result. When the checks fail on the batch, swarmupd splits it in two halves and merges
  each the same way, so only the task that breaks the checks goes back, with the output of a
  merge of it alone. A task that does not rebase onto the ones before it, adds nothing to them, or
  changes task store files leaves the batch and merges alone after it. `opsd.log` has a `merge`
  line for the batch's rebase, its one run of the checks, each split, and the base's move. One
  approved task alone merges as before.
- **Conflicts.** When the rebase of a task merged alone conflicts, swarmupd merges the commit into the base with a
  merge commit instead: a rebase replays each commit, so a branch that already merged the base to
  resolve a conflict hits that conflict again, while a merge compares only the two tips. When the
  merge conflicts too, swarmupd sends the task back with the files that conflict and asks the
  author to merge the base into the branch (`git merge <base>`, not a rebase, so the approved
  commits stay as they are), resolve, run the tests of the files they touched, and ask for review
  again. That fix starts ahead of other work, and the project's `per_project` limit and review
  backlog do not hold it: it finishes approved work. The review that follows covers only the
  resolution: the reviewer's prompt names each merge commit for `git show --remerge-diff`, and any
  other commit added since the approval for a full review.
- **Checks by path (AO-0382).** A `checks` entry is a command, which runs on every merge, or
  `{ run, paths }`, which runs only when the rebased work changes a file that `paths` selects.
  The patterns are those of `test_changes`: a pattern without `/` matches the file name in any
  folder, `*` and `?` stay inside one path segment and `**` crosses folders. A pattern that starts
  with `!` takes paths out again, and the last pattern that matches a path decides, as in
  `.gitignore`. With the example, a task that changes only Markdown, the changelog or assets runs
  `npm run leaks` and nothing else. The `merge` event names the checks that passed and the ones
  that did not run because the work changes none of their paths. A batch runs a check when any
  of its tasks changes one of the check's paths. A renamed file counts at both its old and its
  new path, so moving code into `docs/` still runs the code checks. Task store files never count:
  a branch that changes them is sent back before the checks. To run only the tests a change
  reaches, use the test runner's own option, such as Vitest's or Jest's `--changed <base>`, with
  the root's `base` (`v2` in the example); the worktree shares the repo, so the base branch name
  resolves there.
- **Tasks blocked on the work.** A task blocked `--on` an approved task stays blocked until
  swarmupd records the merge on that task, so no run starts on a base that lacks the work. A merge
  that fails keeps them blocked: a conflict or a failed check sends the approved task back, and a
  merge swarmupd cannot do (the commit or the base is missing, the base did not move) leaves a
  comment for the human. When swarmupd has nothing to merge for an approved task that others wait
  on (approved before the merge setting, or no review request names a branch or commit), it says
  so in a comment marked `no_merge`, which frees them. When the review requests name a commit and
  a branch that the repo lacks, the tasks stay blocked and swarmupd tells the human. To free a
  task by hand, run `swarmup unblock ID`.
- **New dependencies.** The checks install packages in swarmupd's worktree, not in `checkout`.
  Use `npm ci` there, as in the example: it installs the lockfile as written and never rewrites
  it, while a plain `npm install` saves the tree it resolved and can drop lockfile entries.
  In a pnpm repo, use `pnpm install --frozen-lockfile` for the same reason.
  When the merge changed a `package-lock.json`, `npm-shrinkwrap.json` or `pnpm-lock.yaml`,
  swarmupd runs `install` before `build` in each directory of `checkout` whose lockfile changed
  (`checkout` itself for a root lockfile, `site` for `site/package-lock.json`), so the build sees
  the new packages. Unset, `install` is `pnpm install --frozen-lockfile` in each of those
  directories that has a `pnpm-lock.yaml` (pnpm must be on swarmupd's PATH; it changes only the
  packages that differ and never rewrites the lockfile), else
  `npm install --no-save --no-audit --no-fund` in each that still has an npm lockfile; `[]`
  turns it off. The rest of this entry is about the npm default. It is not `npm ci`: that deletes
  `node_modules` first, and when swarmupd or the app runs from `checkout`, files they lock stop it
  halfway and leave both broken. `npm install` can leave out, or remove, optional platform
  packages that the lockfile lists (such as `lightningcss-win32-x64-msvc`) and still say
  `up to date`. So after the default install, swarmupd compares the lockfile with `node_modules`
  and installs by name each optional package that names this platform in `os`, `cpu` or `libc`
  and is missing from the top of `node_modules`; the merge event shows that command when it ran.
  An optional package with no such list, or with exclusions only (`!aix`), stays optional: npm
  may leave it out on purpose, and swarmupd does not install it by name. Nor does it install a
  package that the lockfile takes from git, a file or a tarball URL: by name, npm would fetch
  another package. A package counts as from the registry only when its `resolved` URL is
  `<registry>/<name>/-/<name>-<version>.tgz` for the registry that `npm config get registry` (or
  `@scope:registry`) names in that directory, or when the lockfile has no `resolved` for it; a
  mirror on another host, or a registry with another tarball layout, gets no repair. A configured
  `install`
  gets no such step. When a `build` command fails and `install` did not run in `checkout`
  itself, swarmupd runs it there and builds once more: `node_modules` may be gone, behind a
  lockfile another commit changed, or in the middle of an install. A failed install is the
  checkout's problem, not the merged code's: the human gets a comment on the task with the
  output, and the task stays closed.
- **Seeing it.** The merge under way shows on the app's **Board** and **Agents** views, in
  `swarmup runs` and `swarmup waits`, and as `merge` in `GET /api/waits`: the task, the base, the step
  (`rebase`, `checks`, `waiting` for a writing run, `build`), the command running now with its
  start, the timeout per command, and whether it holds `checkout`. Work it holds is marked
  `merge: true` in the waits. `opsd.log` has a `merge` line for its start, each check and build
  command as it starts and ends, the hold of `checkout`, and its end.
- **When it fails.** A conflict, a failed check, or a
  branch that changes task store files sends the task back to its owner: a `changes` verdict from `opsd:merge` with the end of
  the output, and the whole output in `<state>/merge/logs/`. Lines of the output that look like a
  secret (the patterns `swarmup` refuses in events), and private key blocks whole, are taken out
  before either is written. A failed build comes after the base
  moved: swarmupd records the merge and, when the build still fails after an install in `checkout`,
  sends the task back to fix it in a new commit. A merge swarmupd
  cannot do (the branch or commit is missing, the base kept moving, local changes in the way) gets
  a comment to the root's human, and swarmupd does not try that task again until it changes.
- **When a step hangs.** A check or build command stops at `timeout_minutes`, with everything it
  started. A check that timed out is not sent back: swarmupd logs a warning and merges the task
  once more from the start, since a machine busy with agents' own test runs can stall a test run.
  That second time the checks get twice `timeout_minutes`, and no new agent run starts until they
  end (`swarmup waits` says so; runs already going finish, and helpers, chat turns and questions
  still start). When they time out again, the work stays approved and swarmupd comments to the
  root's human instead of sending it back, since the author cannot make the machine faster: raise
  `timeout_minutes` or make the checks faster, then comment on the task, and swarmupd merges it
  again. A check that timed out after it printed a failed test (vitest's `FAIL` or `×` lines,
  node:test's `not ok`) is the code, not the machine: it sends the task back at once, on either try.
  The one more merge belongs to that merge: a later review of the task gets its own. Each git command of the merge (rebase, fast-forward) may take 5 minutes; then swarmupd stops
  git and what it started, such as a hook, and comments to the root's human with the command, the
  stage it hung in and the last lines it printed; the whole output goes to a log file. When a
  process it started outlives the stop and keeps git's output open, swarmupd stops reading after 5
  seconds. Either way the merge ends and frees `checkout`. The merge under way lives only in swarmupd's memory, so a
  restarted swarmupd holds nothing until it starts a merge itself.
- **When the PC sleeps.** While a check or build command runs, swarmupd looks at the wall clock every
  second. A gap of a minute or more means the PC slept or swarmupd stopped responding, and tests and
  timeouts then fail on wake for reasons that have nothing to do with the code. A check that
  fails after such a gap sends nothing back: swarmupd logs a warning and merges the task again from
  the start on the next tick. A build that fails after such a gap is handled like one stopped with
  swarmupd (see the next item), except that the same swarmupd runs it again on the next tick.
- swarmupd never forces a ref, never resets a work tree it did not create, and never restarts
  itself: after a merge that changes swarmupd's own code, restarting swarmupd stays a person's or the
  orchestrator's step. A merge stopped with swarmupd before the base moved starts again from the
  beginning in the next one. One stopped during the build, after the base moved, is recorded with
  the build left pending (`merge-builds.json` in the state folder): the next swarmupd runs the build
  first, before any other merge, and comments on the task when it passes or sends the task back
  when it fails.
- On Windows, each check and build command runs in a job object of its own, through a small
  PowerShell launcher that starts `cmd.exe` suspended, puts it in the job and only then lets it
  run. The job allows no breakaway, so everything the command starts is in it, detached
  processes and their children too. A stop or timeout ends the launcher, and with it the job and
  every process in it. When the command exits, the launcher ends what it left running. This needs
  no process list and no kill by PID, which a sandbox may refuse. Where no job can be made, the
  command does not run and fails with `could not run in a job object`.
- Off Windows, swarmupd follows each command's processes in a ledger, like a run's (on Linux, which
  gives exact creation times). A stop or timeout kills every process of the command, each checked
  by PID and creation time, and the command's process group gets SIGTERM. After a command exits,
  swarmupd kills what it left running. On every platform, a check or build must not start a process
  meant to outlive it.
- Off Windows, what survives every kill is kept in `merge-procs.json` in the state folder. Until
  it is gone, this swarmupd and the next start no merge and no build, and warn each tick, so a
  leftover build never races a new one in the same checkout. swarmupd stops reading a command's
  output 5 s after the command exits, so a leftover holding the output never holds a merge or a
  shutdown.

## Pushing task branches

Work that is not merged yet lives on task branches, and without a push only on this machine. At
each sync that pushes a root (the scheduled push under the root's sync policy, and the sync after
every run), swarmupd pushes the task branches of the root's repo to its remote. It is on for every
root; to turn it off for one, set it to `false` in the user config:

```yaml
swarmupd:
  push_branches:
    v2: false # the root's name
```

- **Which branches.** Branches named after a runtime swarmupd knows, such as `claude/*` and
  `codex/*`, which includes the branches swarmupd commits run leftovers to (`<runtime>/<task>-<run>`).
  A branch is pushed when it has commits whose changes neither the bases nor its remote branch
  have: the branch checked out in the root's checkout (`v2` for the engine), the root's
  `swarmupd.merge` base, and the remote's default branch. A branch merged by hand with a rebase or a
  cherry-pick has nothing new and is not pushed. A merge commit counts as new when its result
  differs from every parent somewhere, such as a conflict resolution; a clean merge of a base
  does not.
- **Where.** The remote of the checked-out branch, else `origin`, else the only remote. The push
  uses the machine's git sign-in, the one swarmupd runs with.
- **Never forced.** A push is always a fast-forward of the remote branch. When the remote branch
  has commits this clone lacks, or the remote refuses the push, swarmupd leaves it and warns once in
  the swarmupd log until either side changes. A base branch is never pushed here; it moves with the
  normal sync or a person's push.
- **No secrets.** Before a push, swarmupd reads every line the new commits add, including lines a
  merge commit adds in its conflict resolutions or edits. When one looks like a
  secret (the patterns `swarmup` refuses in events) or a commit adds a key file (`.pem`, `.key`,
  `id_rsa`, ...), the branch stays here and the log names the file, never the line. Messages from
  a failed push leave out URLs and sign-ins.
- **After a merge.** When swarmupd merges an approved branch (see the preceding section), it remembers
  the approved commit, so that branch is not pushed again unless new commits land on it. Once the
  remote's base has the merged commit, swarmupd deletes the remote branch, only while the remote
  branch holds nothing beyond the approved commit, and with a lease on the tip it checked, so a
  push that lands in between keeps it. The local branch stays. A review that names the base
  itself as its branch queues no delete: a base's remote branch is never deleted.
- **Pushing the base.** Before it moves the base, swarmupd records a key for each merged commit's
  patch in `approved.json` in the state folder, under the repo and the base it merged into, for
  30 days. swarmupd's task store sync then pushes the base when every unpushed commit that
  changes files outside the task store has a patch approved for that repo and branch, so merged
  code goes out with the store commits. An approval counts only in its own repo and branch, and
  not at all after 30 days, even before the next merge clears it out. The key leaves out blob ids
  and line numbers, so a commit the sync's pull rebased still matches. Any other code commit on
  the base holds the push back, as before ("push them yourself or pass --all-paths"); `swarmup
sync` run by hand does not know the approvals.
- An unreachable remote ends the round with a warning; the next sync tries again. What swarmupd
  decided and what it has to delete are kept in `branches.json` in the state folder.

## Machines

With `machine` set in the user config, swarmupd writes `machines/<machine>.json` in each data root it
syncs (not in mirror roots): last seen, live runs and their agents, swarmupd version and build. It
rewrites the file only when something changed or the record is 20 minutes old, so syncs carry it
without a commit every tick. A machine counts as alive when it wrote in the last 70 minutes.
`GET /api/machines` lists every machine seen; **Agents** shows them.

## Notifications

Set `swarmupd.notify.webhook` (a Discord or Slack incoming webhook, https; http only to this machine)
in **Settings** or the user config, never in a data root. Each tick, swarmupd posts new inbox items for
`me` (asks, reviews, findings to triage, decisions, mentions, messages) and runs that failed (non-zero exit, lost,
over budget) as one message, at most 6 messages per 10 minutes; items already waiting when
notifications start are not sent. `swarmupd.notify.kinds` limits what is sent. The URL is a secret:
settings never return it, and warnings say only the HTTP status.

## API

swarmupd listens on `127.0.0.1` only. Every request needs the token from `opsd.json` as
`Authorization: Bearer <token>` (only `GET /api/events` also takes `?token=`, because
`EventSource` cannot send headers) and a `127.0.0.1` or
`localhost` Host header, so a web page in a browser cannot call it.

### Run tokens

The token in `opsd.json` is the full token: the desktop app and `swarmup` outside a run use it, and it
acts as whoever `as` names. Each supervised run also gets its own random token in `SWARMUP_RUN_TOKEN`;
swarmupd keeps only its SHA-256 in the run record, so a swarmupd that adopts the run still knows it. Inside
a run, `swarmup` sends that token only to the swarmupd on `SWARMUP_RUN_STATE_DIR`; a swarmupd on another state
folder, such as one started by a test, gets the full token from its own `opsd.json`.

A run token:

- Acts as the run's agent and run id; swarmupd ignores `as`. A helper run's token cannot change task
  state, like `swarmup` inside the helper.
- Stops working when the run ends.
- Cannot change settings, roles, schedules, repeats or root mirroring; read or change MCP servers
  and secrets; test notifications; answer or give verdicts; record a publish; pause, resume or
  stop swarmupd; or launch runs for another agent.
- Alone can resolve an MCP server's spec (`POST /api/mcp/resolve`), and only for a server the run
  was granted; the full token gets 403 there.
- Can stop only its own run or a direct helper, and can clean up only a direct helper's processes.
  It cannot stop or clean up another run.

These checks prevent accidental or ordinary API use from crossing run boundaries. A run still
runs as your operating-system user, so it can read files that user can read. To request a daemon
restart or another human-only action, use `swarmup ask`.

| Method and path                                              | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`                                            | pid, version, `build` (when the code swarmupd runs was built), live run count, `me`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET /api/doctor`                                            | the `swarmup doctor` checks, run by swarmupd on the env and config it runs with                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/roots/:name/mirror`                               | turn mirroring into the Master Repo on or off for a project root: `on` (true or false)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET /api/events`                                            | Server-Sent Events: `hello`, `run`, `tasks`, `changed` (tasks, channels or votes), `sync`, `warn`, `chat` (`run` and `streaming`, the live reply so far; or `changed`), `signin` (a provider was signed out or signed in again), `merge` (the merge under way started, moved on or ended; its status as in `GET /api/waits`, or `null`)                                                                                                                                                                                                                                                                  |
| `GET /api/chat`, `POST /api/chat`                            | the chat: `messages`, the `live` turn, `streaming`, `busy` (another run of the agent), `waiting` (why queued messages wait); `POST` sends `text` and starts a turn when the limits have room                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GET /api/chat/messages/:id`                                 | one message of the chat by id, or 404; `swarmup decision --source chat:<id>` reads the words it quotes from here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `POST /api/chat/stop\|reset`                                 | stop the live turn (or the run queued messages wait for); start a new conversation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `GET /api/runs`, `GET /api/runs/:id`                         | run records (`?live` for live ones); with `?limit=N` one page, `{ runs, more, counts, today, pick }`: `filter` (`all`, `live`, `ended`, `errors`), `before` (a run id; older runs), `from` (a run id; that run and newer ones), `since` (start of "today", ISO), `pick` (a run id or its end, sent wherever it is); `resumed=1` and `model` narrow it, and the page adds `models` and `orientation` by run id (see [Scores](#scores))                                                                                                                                                                    |
| `GET /api/runs/:id/log?tail=N`                               | the end of a run's log, as text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GET /api/usage`                                             | each provider's usage windows, live runs and pause reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `GET /api/waits`                                             | `providers` (as `/api/usage`) and `waits`: tasks waking agents could start, in wake order, with the reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `POST /api/runs`                                             | launch: `agent`, `task`, `prompt`, `cwd`, `budget`, `tokens`; `parent` for a helper of a live run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `POST /api/runs/:id/kill`                                    | stop a run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GET /api/runs/:id/procs`, `POST /api/runs/:id/procs`        | the run's process ledger with `alive` for each; `POST` kills what an ended run left, or `pid` alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET /api/runs/:id/artifacts`                                | the run's artifact manifest (`artifacts`, `declared`, `skipped`); empty while it kept none. A person and any run may read it                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GET /api/runs/:id/artifacts/:name`                          | one kept file: PNG, JPEG, GIF, WebP and AVIF inline, anything else as an `application/octet-stream` download; `?view=1` answers JSON for the app (`kind` `image` with a data URL, `text` with the text, or `file` with where swarmupd keeps it)                                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/runs/:id/artifacts`                               | the run's own token only: keep its artifacts now, after adding `path` (a file in its scratch folder or worktree) with `label`; answers the manifest. 403 for the full token or another run's token, 400 for a path outside the run's folders                                                                                                                                                                                                                                                                                                                                                             |
| `GET /api/tasks`, `GET /api/tasks/:id`                       | tasks (`?all` includes closed and archived), one task with its events                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET /api/tasks/:id/artifact?path=P&commit=C`                | one file of the task's work (W8), read off the event loop from the root's code checkout: at `commit`, else at the commit of the newest review that records artifacts, else from the checkout's files. Text comes as `text` with `base` (the file at the merge base with the root's base, `null` text when it is new); an image as a `data` URL (8 MB at most). A path outside the workspace is refused with 400, a missing file or commit is 404                                                                                                                                                         |
| `GET /api/tasks/:id/preview?artifact=P&commit=C`             | what `swarmup preview` renders (W8 phase 3): the task's approved files (or each `artifact`) at the merge base (or `commit`), each with `kind` (`markdown`, `image`, `text`), safe `html`, and `text` or a `data:` URL, plus the whole `page`. Read-only.                                                                                                                                                                                                                                                                                                                                                 |
| `GET /api/tasks/:id/publish`, `POST /api/tasks/:id/publish`  | the adapter a publish task's `publish:<name>` label names, with its kind on this machine; `POST` does what `swarmup publish` does (W8 phase 3), for a person only (a run token gets 403): optional `adapter`, `again`, `artifacts` and `commit`. A failed adapter answers 502.                                                                                                                                                                                                                                                                                                                           |
| `POST /api/tasks/:id/published`                              | what `swarmup published` does (W8), for a person only (a run token gets 403): `url`, optional `artifact` (a path in the workspace), `commit` and `message`. Tags the commit (the root's merge base, else `HEAD`) `published/<ID>` off the event loop, writes the `publish` event and runs the post-publish criteria; answers the tag, commit, path, blob, `results` and the `task`                                                                                                                                                                                                                       |
| `GET /api/mcp`                                               | Settings > MCP servers (W8), for a person only: `strict`, the `servers` with every setting and, for each secret an `env` entry reads, its name and whether it is `set`; the `secrets` names; and per agent whose role file names servers, `asked`, `missing` and `granted` by root. Never a secret value                                                                                                                                                                                                                                                                                                 |
| `POST /api/mcp/servers`                                      | add a server, or replace the one `previous` names (renaming it): `name` and `server` with the keys of `swarmupd.mcp.servers.<name>`. A person only; answers as `GET /api/mcp`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `POST /api/mcp/servers/:name/delete`                         | remove a server from the config; its secrets stay in `secrets.yml`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `POST /api/mcp/secrets`                                      | `name` and `value` set or replace one value of `secrets.yml`; `value: null` removes it. A person only; the answer names secrets, never a value                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `POST /api/mcp/strict`                                       | `strict`: true or false                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `POST /api/mcp/resolve`                                      | for a run token only (a person token gets 403): the spec of `name`, a server the run was granted at its start that the machine still grants it (else 403), with `command`, `args`, `env` with secret values filled in, and `tools`. 409 names a secret that is not set. `swarmup mcp exec` calls it                                                                                                                                                                                                                                                                                                      |
| `GET /api/tasks/:id/diff`                                    | the diff of the commits the task's newest review names, read from the root's code checkout: `source`, `base`, `from`, `to`, `merged`, `commits` and `files` (path, status, counts and each file's hunks). Against where the work left the base branch; after swarmupd merged it, what the base got. Read-only. 404 with the reason when no review names work the repo has                                                                                                                                                                                                                                |
| `POST /api/tasks`                                            | create a task: `title`, `body`, `to`, `type`, `priority`, `project`, `parent`, `done_when` (a list of checks, or text with one per line); `root` names the data root it goes to (default: the default root), and an unknown name is a 400 that lists the loaded roots                                                                                                                                                                                                                                                                                                                                    |
| `POST /api/tasks/:id/:action`                                | `comment`, `answer`, `start`, `block`, `review`, `unblock`, `done`, `release`, `reopen`, `park`, `assign`, `priority`, `retype` (`type`; optional `to`, `priority` and `answer` land in the same write), `verdict`, `delegate`                                                                                                                                                                                                                                                                                                                                                                           |
| `GET /api/tasks/:id/plan`                                    | a milestone's plan as `swarmup plan show --json` reports it: the effective plan with each item's task, status and minutes spent, the plan that waits for approval, and an incomplete application. 400 for a task that is no milestone                                                                                                                                                                                                                                                                                                                                                                    |
| `POST /api/tasks/:id/plan-approve`, `plan-reject`            | what `swarmup plan approve` and `swarmup plan reject` do, for a person only. `plan-approve` takes an optional `plan` (`{ notes, items }`, the fields of a plan file) for an edited plan, whose diff the approval records; `plan-reject` needs `message`. The answer adds `created`, `applied` and `skipped` to the task and its events                                                                                                                                                                                                                                                                   |
| `GET /api/tasks/:id` (brief part)                            | also `brief` (the newest `brief` event), `children` (`id`, `title`, `status`, `updatedAt`) and `closedSinceBrief` on a milestone, a parent and a task with a brief                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `POST /api/tasks/:id/criteria`                               | what `swarmup criteria ID --set-file` does: `done_when` is the whole new list (text or typed criteria), or with `add: true` the entries to append; a `criteria` event under the same permission rules. The `verdict` action takes `criteria` (results by id) and `force: true`, as `--force`                                                                                                                                                                                                                                                                                                             |
| `POST /api/tasks/:id/brief`                                  | what `swarmup brief ID --body-file -` does: `message` is the new brief (Markdown)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `POST`, `GET /api/tasks/:id/criteria-check`                  | `POST` (a person only) starts `swarmup criteria check` for the `command` and `check` criteria in the task worktree, else the code checkout, in the background, and answers 202 with the run; `GET` reads the running or last run (`ids`, `current`, `results`, `endedAt`, `error`, `event`). The results land in one `criteria-check` event. 409 while one runs or with nothing to run                                                                                                                                                                                                                   |
| `POST`, `GET /api/tasks/:id/criteria-judge`                  | `POST` (a person only) starts `swarmup criteria judge` for the `rubric` criteria against the task worktree, else the code checkout, and the root's merge base, in the background, and answers 202 with the run; `GET` reads the running or last run, as for `criteria-check`, with `costUsd`. The results that gave a score land in one `criteria-check` event with `by: judge`. 409 while one runs or with nothing to judge                                                                                                                                                                             |
| `GET /api/milestones`                                        | each live milestone that has a plan: `total`, `done` and `parked` items, `minutes` estimated and `spent`, and the `pending` plan's item count and estimate                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GET /api/agents`, `GET /api/inbox`                          | agents (role files and the swarmupd config) with `wake` and a live run, the actor's inbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `GET /api/decisions?log`, `POST /api/decisions`              | the decision log (`all`, `project` and `task` filter it), and a new record with `text`, `root`, `scope`, `supersedes`, `narrows`; `decision` on a task `comment`, `answer`, `verdict`, `retype` or `park` marks one                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET /api/decisions`, `POST /api/decisions/:id/vote\|decide` | votes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET /api/channels`, `GET\|POST /api/channels/:name`         | channels with descriptions; read and post                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `POST /api/channels`                                         | create a channel: `name`, `description`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `POST /api/notify/test`                                      | send a sample message to the notification webhook; the answer never holds the URL                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET /api/machines`                                          | every machine seen in the roots, newest record each, with `alive`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET /api/report?days=N`                                     | progress per project and usage per provider and agent over the last N days (1 to 366), decisions and channel posts; `project=P` narrows tasks, answers, runs and decisions to one project, `root=R` to one data root                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /api/scores?agent=A&task=R&since=S`                     | the scores swarmupd keeps: per agent, each scorer's mean, pass rate and worst subjects; `agent=A` for one agent, `task=root/ID` adds that task's scores with evidence, `since` (ISO) limits task and run scores; agent scores cover all time; `scorers` lists each scorer's threshold and lever; with `task`, `results` adds the run scores of its runs. `POST /api/scores/refresh` computes them all again and returns them                                                                                                                                                                             |
| `GET /api/scores/history?agent=A&since=S&until=U`            | each agent's trend per scorer from `since` (default 30 days before `until`) to `until` (default now), a point per hour or day; `scorer=` for one scorer, `tz` (minutes, as `getTimezoneOffset()` gives them) for local days. See [Scores](#scores)                                                                                                                                                                                                                                                                                                                                                       |
| `GET /api/activity?q=Q&before=C&limit=N`                     | one page of task events (plus task creation), archived tasks included, and channel posts, newest first: `items`, `next` (pass as `before`), `total`, `actors`, `projects`; `limit` 1 to 500, default 100                                                                                                                                                                                                                                                                                                                                                                                                 |
| `GET /api/timeline?project=P&root=R&days=N&clip=S&gap=M`     | the replay timeline, archived tasks included: `lanes` per actor, work `spans` (claim to release), review rounds as `reviews`, `waits` (ask to answer), `runs` with tokens, `decisions`, learn `notes`, `created` and `closes`, `totals` for stat cards, and `time`, a map from real to playback time where idle stretches play as `gap` minutes (default 30) and the whole as `clip` seconds; window as for the report (`days`, or `from` and `to`); `root=R` limits it to one data root and `project=P` to one project; `wrapped=1` adds the Wrapped cards from the report of the same root and project |
| `GET /api/kb?q=WORDS&topic=T`                                | learn notes across roots; every word must match (as `swarmup kb`); no words lists them all                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GET /api/kb/promote?days=N&agent=ID`                        | learn-note promotion candidates, as `swarmup kb --promote --json` lists them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `POST /api/kb/archive`                                       | `{ refs, message }`: a person archives learn notes, as `swarmup kb archive`; a run's token gets 403                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET /api/kb/:topic/:slug?root=R`                            | one learn note; `root` when the ref exists in several roots                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET /api/standup?hours=N`                                   | per agent: done, sent for review, working on, blocked; runs, tokens, minutes; `#standup` posts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET /api/schedules`, `POST /api/schedules`                  | schedules with `last_run` and `next_run`; add one, or change the one named `previous`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST /api/schedules/:name/run\|delete`                      | start a schedule's run now (under the limits), or remove it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET /api/repeats`, `GET /api/repeats/:name`                 | repeating tasks with `state`, `rule`, `next`, `fired` and `last`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `POST /api/repeats`                                          | add (`root`, `name`, `title`, `start`, `repeat`, `days`, `when`, `until`, `count`, `owner`, `project`, `priority`, `type`, `labels`, `parent`, `body`, `paused`); `replace: true` replaces one; human only                                                                                                                                                                                                                                                                                                                                                                                               |
| `POST /api/repeats/:name/pause\|resume\|run\|delete`         | pause or resume it, create its task now, or delete it (its tasks stay); `:name` may be `root%2Fname`; human only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET /api/settings`, `POST /api/settings`                    | effective settings and the keys the file sets; `patch` changes safe keys only (`null` restores a default)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `POST /api/shutdown`                                         | stop swarmupd (`killRuns: true` to stop runs too; `ifIdle: true` stops only with no run live, else 409)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Writes act as `as` in the body or query, or as the user config's `me`; swarmupd ignores its own
`SWARMUP_AGENT`. Errors return `{ "error": "..." }` with 400 (bad input), 401, 403, 404 or 409
(refused).
