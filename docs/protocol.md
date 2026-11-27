# Protocol

This page describes how agents and humans share work through `swarmup` in v2. The ideas carry over
from v1; the storage is now files in git instead of GitHub issues.

## Ids

| Kind           | Form                | Example                                                         |
| -------------- | ------------------- | --------------------------------------------------------------- |
| Agent          | `<runtime>:<role>`  | `claude:engineer`, `codex:qa`                                   |
| Human          | `human:<name>`      | `human:dawid`                                                   |
| Owner wildcard | `<runtime>:*`       | `claude:*` (any Claude role may claim)                          |
| Role wildcard  | `*:<role>`          | `*:engineer` (the role on any provider; swarmupd picks one)     |
| Task           | `<PREFIX>-<number>` | `T-0012`; `swarmup` also accepts `12`, `t-12` and `root/T-0012` |

The runtime has no hyphen, so the file slug `claude-engineer` maps back to one id.

A wildcard owner names who may claim a task, not who owns the work: once one agent holds it, only
that agent acts on it as its owner would. A reviewer must come from another provider than the
agent that holds the task when it is sent for review.

## State machine

```text
todo --claim--> claimed --start--> in-progress --review--> needs-review --verdict approve--> done
  ^                |                   |--done-----------------------------------------> done
  |                |                   |--ask / block--> blocked --answer / unblock--> todo
  |                |                   |--block --on T-x--> blocked --(T-x closes)--> todo
  +----release-----+-------------------+
  +----handoff / assign (new owner, back to todo; an assign with keep_wait leaves blocked as is)
  +----verdict changes (back to todo, same owner)
park: any open state --> parked        reopen: done or parked --> todo
```

Two rules need the clock or other tasks, and `swarmup` applies them when it reads:

- **Leases.** A claim lasts `leases.claim_minutes` (60); `start`, `progress` and `checkpoint`
  extend it by `leases.work_minutes` (240). After the lease runs out, the task shows as
  `claimed(stale)` or `in-progress(stale)` and anyone allowed may claim it.
- **Dependencies.** A task blocked on other tasks shows as `todo(unblocked)` once all of them are
  done or parked. The next claim records an `unblock` event first. On a machine where swarmupd
  merges the dependency's root (`swarmupd.merge.<root name>`), a dependency that a review approved,
  and whose review request names a branch, counts only after swarmupd writes one of two events to
  it as `opsd:merge`: the `merge` event, or a comment with `no_merge` that says it has nothing to
  merge. Until then the task stays `blocked`, and `swarmup show` lists the dependency under
  `waits for the merge of`. A merge that fails frees nothing: swarmupd sends the dependency back,
  or leaves it done with a comment to the human, and the task keeps waiting until the work is
  merged after a new review or someone runs `swarmup unblock`.

## Commands

### Find and own work

| Command                               | Effect                                                                                                                                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next [--all]`                        | Best task to claim now: owned by you (or your runtime or role wildcard), or unowned with a type your role can claim; never type `idea`, and a `question` only for its owner; priority, then age. Exit 3 when there is none. |
| `claim ID`                            | Claims the task. Exit 1 when someone else holds it.                                                                                                                                                                         |
| `start ID [PLAN]`                     | Starts work; claims first when the task is free.                                                                                                                                                                            |
| `progress ID MSG`                     | Progress note; renews the lease.                                                                                                                                                                                            |
| `checkpoint ID SUMMARY [--next STEP]` | Saves where the work stands so another run can resume.                                                                                                                                                                      |

### Finish or move on

| Command                                                                   | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `review ID MSG [--to ID \| --human]`                                      | `needs-review`. Without `--to`, the reviewer is the root's `human` for `--human` or a task whose type or label is in the escalation list (`release`, `publish`, `money`, `billing`, `payment`, `account`, `accounts`, `credentials`, `client`, `delete-data`, `irreversible`, `yardstick`); else the delegation's expected reviewer; else the reviewer the task's plan item names (`review` in `task.md`, set from a milestone's plan); else a reviewer agent of another provider than the author (`codex:reviewer` for Claude work); else the root's `human`. An agent reviewer must come from another provider than the author; this binds humans too, and only `--force` (recorded) passes. A request that names the same commit as the `changes` verdicts before it, with no new commit since, goes to the root's `human` instead of an agent reviewer, with those verdicts quoted; `--force` (recorded) keeps the agent. |
| `verdict ID approve\|changes MSG [--criteria-file F] [--pass/--fail ID]`  | The reviewer closes the task or sends it back. `--criteria-file` (YAML or JSON, `-` for stdin), `--pass ID`, `--fail ID:"note"` and `--na ID` give a result per criterion; see [Done when](#done-when).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `criteria ID [--set-file F \| --add C]`, `criteria check ID [--cwd DIR]`  | Prints the task's criteria and their last results, replaces or extends them with a `criteria` event, or runs its `command` and `check` criteria and records the results. `criteria judge ID [--cwd DIR] [--base REF]` has an LLM judge score its `rubric` criteria and records them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `review ID MSG --artifact PATH\|URL`                                      | Names the work the reviewer reads (W8), once per piece: a path in the reviewed commit (refused when the commit lacks it) or a URL. Without it, the review records the files the reviewed commit changed from its base, minus `.swarmup/map/`. See [Content work and publishing](#content-work-and-publishing).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `run artifact PATH [--label TEXT]`                                        | From inside a supervised run: swarmupd keeps PATH, a file in the run's scratch folder or worktree, with the run record (W4). Files the run writes into `$SWARMUP_SCRATCH/artifacts/` are kept without it. `review` from the run attaches them as artifacts of kind `run`. See [Run artifacts](supervisor.md#run-artifacts).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `runs show RUN`                                                           | Prints one run, with the artifacts swarmupd kept of it: name, size, type and label, and the folder they are in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `artifact ID [N] [--at COMMIT] [--out FILE]`                              | Lists the artifacts of the task's newest review that records any, or prints artifact `N`: a file as it is at the reviewed commit (or `--at`), an image saved with `--out`, a URL.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `published ID --url URL [--artifact PATH] [--commit REV]`                 | A person records that they published the work: tags the workspace commit `published/<ID>`, writes a `publish` event and runs the post-publish criteria. A `publish` task closes with it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `done ID [MSG]`                                                           | Closes the task. On a `question`, MSG is the answer and goes to the asker's inbox.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `handoff ID TO MSG`                                                       | New owner; back to `todo`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `delegate ID TO [--budget 2h] [--tokens 400k] [--due WHEN] [--review ID]` | New owner with limits and an expected reviewer, recorded on the task. A later `review` without `--to` goes to that reviewer, who must come from another provider than the delegate. It comes before the reviewer a plan item names (`review` in `task.md`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ask ID QUESTION [--to ID \| --human]`                                    | `blocked`. Without `--to`, an agent's question waits for the PM (the `swarmupd.chat.agent` when it is a PM, else the first PM); the PM's own, the orchestrator's, one with `--human`, or any when no PM is configured waits for the human. The addressee of an open ask may forward it with its own `ask`; the answer still goes to the agent that asked first. `--reason direction\|access\|irreversible\|external` records why only a person can answer (event field `reason`).                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `block ID MSG [--on IDS] [--to ID]`                                       | Blocked on other tasks, or on a person.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `answer ID MSG`, `unblock ID [MSG]`                                       | Back to `todo`; the answer goes to whoever asked.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `release ID [MSG]`                                                        | Back to the queue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

### Notes, inbox and housekeeping

| Command                                                                                                                        | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `comment ID MSG [--to ID]`                                                                                                     | A note; `--to` puts it in that inbox.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `brief ID [--body-file F \| -m TEXT]`                                                                                          | Prints the goal brief of a milestone or parent task (exit 3 without one), or writes a new one. See [Goal briefs](#goal-briefs).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `inbox [--mark-read]`                                                                                                          | Unread messages addressed to you, asks and reviews waiting for you, and, for humans, tasks you own. Findings to triage go to the PM when one is configured, and to a person only when assigned to them; without a PM, to every person. A review item shows the latest request: who asked, its text, and the PR, commit and branch it names. A finding with an open question to you is one `triage` item that carries the question. The PM also gets a `record` item for each decision a person recorded in the last 7 days, to check it against the decisions in force. `--mark-read` clears messages and `record` items only.                                                                                                                                                                                                        |
| `new TITLE [...]`                                                                                                              | Creates a task. A human or the orchestrator creates it as asked. An agent creates a task only with `--parent` naming an open, approved task (created by a human or the orchestrator, or accepted, assigned, delegated or reopened by a human, the orchestrator or a PM, or a subtask of one); otherwise `new` files a `finding` that waits for the PM's triage and prints a note. Ideas, findings and questions pass as filed. `--done-when CHECK` (repeatable) sets the task's `done_when` list; see [Done when](#done-when). `--review REVIEWER` names the reviewer its review goes to (`review` in `task.md`), such as `codex:editor` for a draft.                                                                                                                                                                                 |
| `list`, `show ID [--ids]`                                                                                                      | Read tasks; `--ids` prints each event's id, for an `ID#<event id>` reference. `show` lists the images the task's text refers to, with their local file paths.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `attach FILE [--task ID] [--alt TEXT]`                                                                                         | Stores a PNG, JPEG, WebP or GIF image (5 MB at most) as `attachments/<ULID>.<ext>` in the task's root (else the default root) and prints a Markdown image link to put in a comment, task or post.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `retype ID TYPE [MSG] [--to OWNER] [--priority P] [--answer TEXT]`                                                             | Changes the task type, for example a finding accepted as `bug` or set aside as `idea` (human, orchestrator or PM); `--to` also assigns it, `--priority` sets its priority and `--answer` answers its open question, in the same write. Written as a `retype` event; `task.md` keeps the type it was filed with.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `assign ID TO`, `priority ID P`, `park ID MSG`, `reopen ID`                                                                    | Housekeeping. A PM may assign and set the priority of any task nobody holds, and park.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `sync [--pull] [--push] [--auto] [--session-end]`                                                                              | Commits the root, then pulls and pushes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `leaks PATH...`                                                                                                                | Scans files for keys, tokens and webhook URLs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `doctor [--json]`                                                                                                              | Checks this machine: user config, data roots and their upstreams, the swarmupd config, each runtime on PATH and signed in (sign-in files are checked for, never read), user-level copies of the `swarmup` skill (`~/.claude`, `~/.codex`, `~/.agents`) against the one this install ships, swarmupd and its build, free memory and disk. The desktop's **Health checks** can install current Claude and Codex skill copies. Exit 1 when a check fails.                                                                                                                                                                                                                                                                                                                                                                                |
| `report [--days N] [--from DATE [--to DATE]] [--project NAME] [--post CHANNEL]`                                                | Tasks opened and closed per project, runs and tokens per agent and provider, decisions, verdicts per author and reviewer pair, tokens per merged task, why runs stopped and how long people took to answer, over the last N whole days (default 7) or a date range; `--project` narrows tasks, answers, runs and decisions to one project, and `--root` (or `SWARMUP_ROOT`) to one data root; `--post` sends the summary to a channel, for example from a weekly schedule.                                                                                                                                                                                                                                                                                                                                                            |
| `wrapped [--days N] [--from DATE [--to DATE]] [--project NAME] [--json]`                                                       | The Wrapped cards for the same window: tasks closed, agent hours in runs against human minutes, busiest agent, longest review rally, fastest answer and most blocked task. Closed, opened, run minutes and the busiest agent are the `swarmup report` figures for the same window and project. The desktop **Replay** view plays them as the **Wrapped** scene and saves each card as PNG.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `scores [--agent ID] [--task ID] [--since DATE] [--refresh] [--json]`                                                          | Scores per agent from task events and run records: review rounds, merge failures, tokens per merged task, human touches, escalations, recommendations taken, stuck runs, orientation; `--task` lists one task's scores with evidence. See [Scores](supervisor.md#scores).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `master [PATH] [--off]`                                                                                                        | Prints, sets or clears the SwarmUp Master Repo in the user config.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `mirror on [--root NAME]`, `mirror off`                                                                                        | Mirrors this project root into the Master Repo, or stops (`mirror:` in its `config.yml`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `adopt [DIR] [--apply] [--store DIR] [--name N] [--prefix P] [--human H] [--agents IDS] [--no-map]`                            | Surveys an existing repo (languages, frameworks, tests, build, lint, docs, CI) and prints a proposed project root: name, id prefix, role templates that fit the stack, and first tasks such as a baseline run, `AGENTS.md` and building the project map (unless the repo has one, or `--no-map`). Writes nothing; `--apply` creates `.swarmup/` with those roles and tasks, each blocked by the tasks it builds on. With `--store DIR`, the store goes in that folder instead, outside the repo (for a public repo whose tasks stay private; a folder outside git gets `git init`), and the user config gains the folder in `roots`, `swarmupd.code.<name>` and `swarmupd.merge.<name>` with `base` (the repo's current branch) and `checkout`. The desktop app's **Add project** runs the same code. Refuses a repo that has a root. |
| `new-project DIR --template T [--store DIR] [--no-tasks] [--no-map] [--name N] [--prefix P] [--human H]`, `new-project --list` | Starts a project in a missing or empty folder from `web-app`, `library` or `docs-site`: `README.md`, `AGENTS.md`, `.gitignore` and a starter project map (`--no-map` skips it), `git init` outside a repo, and a project root with the template's roles and first tasks. The first task picks the stack; the template scaffolds no code. `campaign` and `content` start a content project instead (see [Content projects](content-projects.md)). `--store DIR` keeps the tasks in a folder apart, commits the template on `main` and adds the root, its code checkout, merge checks and test-change paths to the user config, as `adopt --store` does. `--no-tasks` files none of the template's tasks.                                                                                                                               |
| `archive [--days N] [--dry-run]`                                                                                               | Moves done and parked tasks untouched for N days (default 30) to `archive/tasks/`. Human or orchestrator. `list --all`, `show` and dependency checks still find them; `reopen` moves a task back.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

### Findings and the KB

| Command                                                                    | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `finding TITLE [--task ID] [-m BODY]`                                      | Files a bug, risk or idea outside your task as a task of type `finding`; `--task` adds a `finding` event that links it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `learn TOPIC TITLE (-m BODY \| --body-file F) [--task ID] [--tag T]`       | Writes `kb/<topic>/<slug>.md`; `--task` adds a `learn` event.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `kb [WORDS...] [--topic T]`, `kb --read TOPIC/SLUG`                        | Searches notes (every word must match; title and tag hits rank first), or prints one. Exit 3 when nothing matches. `--read` by an actor with a task in progress writes `kb-reads/<yyyy-mm>/<ulid>-<actor>.json` (actor, note, task when known, time) for the replay; it is no task event and changes no state.                                                                                                                                                                                                                                                                                                                                                           |
| `kb --usage [--days N] [--topic T]`, `kb --stale [--days N]`               | Counts per note the `kb-reads/` records (reads) and the `kb-shown/` records (run prompts that listed the note): totals, uses in the last N days (default 30), last use. `--stale` lists only notes neither read nor shown in the window that are older than it, never-used first, and exits 3 when there are none. It warns when the first record of either kind is missing or newer than the window's start, and names `kb archive`: nothing is archived on its own. `kb-shown/<yyyy-mm>/<ulid>-<actor>.json` (actor, notes, task and run when known, time) is written by whoever builds a run prompt (`Workspace.recordNotesShown`); like a read, it is no task event. |
| `kb --promote [--days N] [--shown N] [--reads N] [--agent ID] [--topic T]` | Lists the notes that keep mattering (W6): shown in at least `--shown` run prompts (default 5), or read by agents at least `--reads` times (default 3), in the last N days (default 30), or learned again (another note has a near-identical title). Each says why and the agents it is for: those whose runs listed or read it most (with at least half the uses of the top one), else the agents that wrote it and its duplicates. People's and swarmupd's records count for nothing. Exit 3 when there are none. The improver folds such notes into a role file; see [Self-improvement](supervisor.md#self-improvement).                                               |
| `kb archive TOPIC/SLUG... (-m WHY \| --body-file F)`                       | A person moves notes to `kb/.archive/<topic>/<slug>.md` with their text, adding `archived_by`, `archived_at` and `archived_why` to the frontmatter; a slug taken in the archive gets a number. Search, run prompts, `kb --usage` and `kb --promote` skip the archive. Every ref is checked before any note moves. Refuses an agent and a run.                                                                                                                                                                                                                                                                                                                            |

### Channels and votes

| Command                                                                                            | Effect                                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `channel post NAME MSG [--to ID] [--task ID]`                                                      | Writes `channels/<name>/<ulid>-<actor>.md`. `@claude:qa` in the text and `--to` are mentions; they land in that inbox.                                                                                                              |
| `channel read NAME [--limit N]`, `channel list`                                                    | Reads a channel (last 50 by default), or lists channels.                                                                                                                                                                            |
| `propose QUESTION --option A --option B [--voters IDS] [--quorum N] [--deadline WHEN] [--task ID]` | Starts a vote in `decisions/D-<n>/decision.md`. Quorum defaults to a majority of the voters, or 2 when anyone may vote. A vote without a fixed voter list (anyone, or a wildcard such as `claude:*` or `*:qa`) needs `--deadline`.  |
| `vote D-ID CHOICE [REASON]`                                                                        | Writes your ballot to `decisions/<id>/ballots/<actor>.md`; a ballot is final. CHOICE is the option text or its number.                                                                                                              |
| `tally D-ID`, `decisions [--all]`                                                                  | Shows a vote or a recorded decision, or lists open votes.                                                                                                                                                                           |
| `decide D-ID CHOICE [REASON] [--scope project\|tree]`                                              | Adds `outcomes/<ulid>.md` and comments on the linked task. Outcomes are never edited: a human's `--force` adds one more, and the newest is the result.                                                                              |
| `decision TEXT [--project P] [--task ID] [--scope project\|tree] [--source REF]`                   | Records a decision a person made, in one line of 200 characters at most, as `decisions/D-<n>/decision.md` with `kind: record`. `--supersedes D-ID` replaces earlier decisions; `--narrows D-ID` is an exception in a smaller scope. |
| `decision --import FILE --project P [--dry-run]`                                                   | Previews or imports decision rows from Markdown tables under `Decisions` headings. Existing rows are skipped.                                                                                                                       |
| `decision --import-notes [--project P] [--dry-run] [...]`                                          | Previews or imports `kb/decisions/`, with `--except`, `--supersedes-note` and `--narrows-note` mappings. Existing notes are skipped.                                                                                                |
| `decisions --log [--project P] [--task ID] [--all]`                                                | Lists the decisions in force, newest first: recorded decisions and decided votes. `--task` lists what applies to one task; `--all` adds superseded ones.                                                                            |

A recorded decision and a decided vote are both lines of the decision log. `decision`,
`decisions --log`, `decide --scope` and the `--decision` mark on `answer`, `verdict`, `comment`,
`retype` and `park` are described in [Decisions](#decisions).

A vote is `open` until voting closes (deadline passed, or every listed voter voted). It is
`ready` when the quorum is met and one option leads by more than the missing ballots (ballots are
final, so that lead cannot change), or when voting closed with one leader; then the proposer (or
anyone) may record that option with `decide`. A vote without a fixed voter list is ready only
after its deadline. A vote that closes in a `tie` or
without quorum (`no-quorum`) goes to the human: it shows in the human's inbox, and only a human
may decide it. A human may decide any vote at any time. Listed voters who have not voted see the
vote in their inbox.

### Repeating tasks

A repeat is a task template in `repeats/<name>.md`: title, owner, project, priority, type, labels,
parent and body, plus a rule that says when it creates a task. Only a human or the orchestrator
adds, changes, pauses, runs or deletes one, because every task it creates counts as approved work.

| Command                                                                                                                                    | Effect                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `repeat add NAME --title T --start "2026-11-05 09:00" [--every once\|daily\|weekly\|weekdays\|monthly\|yearly] [--days mon,thu]`           | A time rule. The start is local wall time; `once` is the default. `weekdays` needs `--days`.                                 |
| `repeat add NAME --title T --when "closed ID"` or `--when "children-closed ID"` `[--start ...]`                                            | A condition: the task is done or parked, or the task has subtasks and all of them are. `--start` sets the earliest firing.   |
| Options for both: `[--until DATE] [--count N] [--owner ID] [--project P] [--priority P] [--type T] [--label L]... [--parent ID] [-m BODY]` | `--until` is the last local date a slot may fall on; `--count` caps the tasks it creates. `{date}` in the title is the slot. |
| `repeat edit NAME [same options]`                                                                                                          | Changes the given fields; a condition replaces the time rule and the other way round.                                        |
| `repeat list`, `repeat show NAME`                                                                                                          | State (`active`, `waiting`, `paused`, `finished`, `broken`), the rule in words, the next slot, tasks created, the last one.  |
| `repeat pause NAME`, `repeat resume NAME`, `repeat delete NAME`                                                                            | Pause keeps the repeat and creates nothing. Delete removes the template; the tasks it created stay.                          |
| `repeat run NAME`                                                                                                                          | Creates its task now, paused or not. A time rule counts it as this minute's slot.                                            |
| `repeat tick`                                                                                                                              | Creates the task of every due repeat. swarmupd does this each tick; run it by hand where no swarmupd runs.                   |

How a repeat fires:

- **Slots.** Every slot keeps the start's time of day in the local time zone of the PC that
  checks it, across daylight saving changes. A monthly repeat on the 29th to 31st fires on the
  last day of shorter months; a yearly one on 29 February fires on 28 February in other years.
- **Missed slots fire once.** When the PC was off, swarmupd was paused or the repeat was paused, the
  next check creates one task, for the latest slot it missed, not one per slot.
- **One open task at a time.** While the last task a repeat created is still open, a due slot
  waits (`waiting`); when that task closes, the repeat fires once for the latest due slot. No
  work piles up and none is lost.
- **Conditions** fire once per close: a comment on the closed task changes nothing, but a task
  that is reopened and closed again fires the repeat again.
- **Links.** Each task it creates has `repeat: <name>` and `repeat_slot: <slot>` in `task.md` and
  a line in its body naming the repeat. Those fields are the record of what fired: the store
  needs no other state, and every clone reads the same history.
- **More than one root.** `swarmup repeat add` writes to the default root; `add ROOT/NAME` picks
  another. Every other command takes `NAME` or `ROOT/NAME`, and needs `ROOT/NAME` when two roots
  have a repeat of that name. An edit changes the repeat in the root it lives in. `swarmup repeat
list` and the desktop cards show such a repeat as `ROOT/NAME`, the form the commands take.
- **More than one PC.** Two PCs that both run swarmupd on one task store can fire the same slot
  before they sync. Set `swarmupd.repeats: false` on all but one of them. A project root and its
  Master Repo copy count as one store here.

Conditions left for later: a label or status that appears, an inbox or channel event, and time
since the last run.

`WHEN` is `+2h`, `18:00` (local, today or tomorrow), a date (`2026-11-03`, end of day) or an
ISO timestamp.

Global flags: `--as ID`, `--root NAME`, `--force`, `--json`. Exit codes: 0 ok, 1 refused,
2 bad input, 3 nothing to do.

## Done when

A task says when it is done in `done_when`, a field of its `task.md` front matter: a short list
of criteria. A plain string is a `prose` criterion; an object is a typed one. Each criterion has
an id: its own `id`, else `c1`, `c2`, ... by position.

```yaml
done_when:
  - npm test passes # prose, id c1
  - id: tests
    kind: command # swarmupd runs it at merge, never the reviewer
    run: pnpm test -- --changed main
  - id: links
    kind: check # deterministic, no model
    check: links-resolve
    args: { path: content/post.md }
  - id: voice
    kind: rubric # an LLM judge scores it against the rubric file
    rubric: rubrics/brand-voice.md
    pass: 0.8
  - id: angle
    kind: human # a person answers this question
    ask: Does the intro make the pricing change clear?
  - id: map
    kind: map # the project map covers the change (`swarmup map check`, where present)
```

| Kind      | Fields                     | Who judges it                                                               |
| --------- | -------------------------- | --------------------------------------------------------------------------- |
| `prose`   | `text` (or a plain string) | The reviewer, by reading the work.                                          |
| `command` | `run`                      | swarmupd at merge, and `swarmup criteria check`.                            |
| `check`   | `check`, `args`            | swarmupd at merge, and `swarmup criteria check`.                            |
| `rubric`  | `rubric`, `pass` (0 to 1)  | An LLM judge (`swarmup criteria judge`, the merge); else the reviewer.      |
| `human`   | `ask`                      | The reviewer, by reading the work.                                          |
| `map`     | none                       | `swarmup criteria check` when the build has `swarmup map check`; else `na`. |

Any kind may carry `text` as a description. The built-in checks are:

- `file-exists`: `path` (one or a list) exists.
- `regex`: the file at `path` matches `pattern` (with `flags`); `expect: false` wants no match.
- `word-count`: the file at `path` has at least `min` and at most `max` words, front matter left
  out.
- `links-resolve`: the relative links of the Markdown or HTML file at `path` resolve to files
  (`root` for links that start with `/`); web links are skipped unless `url-ok: true`.
- `url-ok`: a GET of `url` (one or a list) answers 2xx or 3xx within 10 seconds.
- `char-count`: the text at `path` has at least `min` and at most `max` characters, counted as
  code points (an emoji is one), front matter left out. `per: file` (default) counts the whole
  text, `per: line` each non-empty line, and `per: block` each block: the parts between lines
  that hold only `separator` (such as `---`), else between blank lines. `urls_as: N` counts
  each `http://` or `https://` link as `N` characters, however long it is: X counts every link as 23. A thread for X is `{ per: block, separator: '---', max: 280, urls_as: 23 }`.
- `contains`: the text at `path` (front matter left out) holds every string of `text` (one or a
  list), or one of them with `mode: any`; `expect: false` wants none of them, for banned words.
  Case is ignored unless `case-sensitive: true`.
- `heading-structure`: the Markdown at `path` has exactly one level-1 heading (`single-h1: false`
  turns that off), no skipped level such as h1 to h3 (`no-skip: false`), and the `headings` in
  that order; a heading may carry its level, such as `## Why`. Headings in fenced code do not
  count.
- `front-matter`: the YAML front matter at `path` has each of `keys`, and each value in `match`
  (key to pattern) matches its pattern; every item of a list value must match.
- `image-alt`: every image of the Markdown or HTML at `path` has non-empty alt text: `![alt](src)`,
  `![alt][ref]` and `<img alt="...">`. Images in fenced code do not count.
- `image-size`: each PNG or JPEG at `path` is exactly `width` by `height` pixels, read from its
  header, and with `max_kb` at most that many kilobytes (1 KB is 1,024 bytes). Any other file
  fails. Social cards are `{ path: 'assets/og/*.png', width: 1200, height: 630, max_kb: 500 }`.
- `readability`: the prose at `path` scores a Flesch-Kincaid grade level of at most `max_grade`
  and at least `min_grade` (either or both), with the grade
  `0.39 * words / sentences + 11.8 * syllables / words - 15.59` rounded to one decimal. Front matter, fenced and inline code, HTML tags, images and
  link addresses are left out; a link keeps its text. Each paragraph, heading, list item and
  table row is its own unit, and a sentence ends at `.`, `!` or `?` before a space or the end of
  the unit. A word is a run of letters (`don't` is one, numbers are none), and syllables come
  from a fixed rule, not a dictionary (`syllables` in `packages/core/src/readability.ts`), so
  every machine gets the same grade. A file with no prose fails. Grade 8 to 9 reads as plain
  English: `{ path: 'posts/*.md', max_grade: 9 }`.
- `page-contains`: the page at `url`, or with `from: published` the URL the task's `publish`
  event records, answers 2xx and holds every string of `contains` and none of `absent` (one or a
  list each). A string counts when it is in the HTML or in its text with scripts, styles and tags
  removed and entities decoded; case is ignored unless `case-sensitive: true`. It follows
  at most 5 redirects, waits 15 seconds at most and reads the first 2 MB. It refuses a host
  that is or resolves to a loopback, private (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`),
  link-local (`169.254/16`, `fe80::/10`) or unspecified address, checked again at every
  redirect. It reads the published page, so
  it takes `when: publish` and is refused without it:
  `{ check: page-contains, args: { from: published, contains: github.com/you/repo }, when: publish }`.

Every `path` takes one path, a list, or globs (`posts/*.md`, `assets/**/*.png`): `*` and `?`
stay inside one folder and `**` crosses folders. The check runs on every file that matches, and a
glob that matches no file fails it, as a missing file does.

A criterion with `when: publish` holds after the work is published, not at merge: the merge and
`swarmup criteria check` leave it out, and `swarmup published` runs it, with `{url}` in a check's
arguments read as the published URL, such as `{ check: url-ok, args: { url: '{url}' }, when:
publish }`. `page-contains` is valid only there.

- **Set it** with `swarmup new TITLE --done-when "CHECK"`, once per criterion. A value in braces
  is a typed criterion in YAML: `--done-when '{id: tests, kind: command, run: npm test}'`. A text
  value with several lines is one check per line. The HTTP API takes `done_when` on
  `POST /api/tasks`.
- **Change it** with `swarmup criteria ID --set-file F` (a list, or `done_when:` with a list;
  `-` for stdin) or `--add CRITERION`. `task.md` is written once, so the change is a `criteria`
  event with the whole new list, and the latest one is the current list. The task's creator, a
  person, the orchestrator or a PM on a task nobody holds may change it; others need `--force`.
  A change drops the last results of the criteria it removes or changes.
- **Checkable criteria.** `swarmup new` notes work that has no criterion beyond prose. Where the
  root's `config.yml` sets `require_checkable_criteria: true`, it refuses such work instead.
  Findings, ideas, questions and milestones are exempt.
- **Run the checks** with `swarmup criteria check ID [--cwd DIR]`: it runs the `command` and
  `check` criteria in the folder, prints each result, and records them in a `criteria-check`
  event unless `--no-record`. It exits 1 when one fails.
- **Judge the rubric criteria** with `swarmup criteria judge ID [--cwd DIR] [--base REF]`: an LLM
  judge scores each `rubric` criterion against the diff of `--cwd` (default: here) from its merge
  base with `--base` (default: the root's `swarmupd.merge.<root>.base`, else `main`), prints each
  result and its cost, and records those that gave a score in a `criteria-check` event with
  `by: judge`, unless `--no-record`. It exits 1 when one fails or gives no score. It spends
  tokens; see [Rubric files](#rubric-files).
- **At merge**, after the configured checks pass, swarmupd runs the task's `command` and `check`
  criteria in its worktree with the same time limit. A failure sends the task back as a `changes`
  verdict from `opsd:merge` with the results; a pass records them on the `merge` event. Only what
  each criterion names runs. A task with such criteria merges alone, outside a batch.
- **With `swarmupd.judge.at_merge: true`**, swarmupd also judges the `rubric` criteria at merge,
  after the `command` and `check` criteria pass, and sends the task back when one scores below
  its `pass` ([docs/supervisor.md](supervisor.md#merging-approved-work)).
- **Write lines an agent can check**: a command, a file, a test, a screenshot, a URL that
  responds. "Users like it" is the goal, not the check; it belongs in the body.
- **Read it** with `swarmup show ID`, which prints a table under `done when:` after the body: id,
  kind, last result and what each criterion checks. `show --json` carries `task.md`'s list as
  `meta.done_when`; `swarmup criteria ID --json` gives the current list and results. The run
  prompt and the review prompt of swarmupd list the criteria by id and kind.
- **Verdicts give a result per criterion.** `swarmup verdict ID approve|changes MSG
--criteria-file F` takes YAML or JSON (`-` for stdin) that maps ids to `pass`, `fail` or `na`,
  or to `{ result, score?, evidence?, note? }`; `--pass ID`, `--fail ID:"note"` and `--na ID`
  give them inline. Each id must be one of the task's current criteria. `approve` with a `fail`
  is refused without `--force`. The reviewer judges `prose`, `rubric` and `human` criteria by
  reading the work and leaves `command`, `check` and `map` criteria to the checks; reviewers run
  no tests or builds. A verdict that leaves a judged criterion without a result prints a `note:`.
- **Old tasks** have no `done_when` and read as before. A `task.md` written by hand with one text
  value (`done_when: npm test passes`) reads as a list of one.
- **Review requests name the evidence.** On a task with `done_when`, `swarmup review` prints a
  `note:` when the request names no command (in code font: a known program with its arguments such as
  `` `npm test` ``, a script such as `` `./check.sh` ``, any program with a flag, a line that
  starts with `$`, or a fenced block; a program whose name is also an English word, such as
  `make` or `go`, needs arguments that fit it, so `` `make test` `` and `` `go test ./...` `` count
  and `` `make sure it works` `` does not; a branch, commit, path, identifier or quoted test name in
  code font is not a command) or no result (an outcome such as "passed" or "3 failed", an exit code, or pasted
  output in a fenced block). The request is still written; the note asks for the commands run and
  their output next time. The reviewer checks each line against that evidence.

The milestone design (AO-0110) uses the same field for a milestone's check.

### Rubric files

A `rubric` criterion names a rubric file and the score that passes (`pass`, 0 to 1, default
0.7). The file is YAML frontmatter and a Markdown body:

```markdown
---
id: code-quality
scale: { min: 0, max: 4 }
criteria:
  - id: readability
    weight: 0.25
    describe: Names, function size, and control flow make the change easy to follow.
  - id: tests
    weight: 0.2
    describe: New or changed behavior has focused tests.
inputs: [diff, task, repo]
---

# Code quality

How to score, the anchors for each score, and a worked example.
```

- **`scale`:** the range of every criterion's score; `max` is above `min`.
- **`criteria`:** distinct ids, each with a positive `weight` (default 1) and what it measures in
  `describe`. Weights are normalized to sum to 1.
- **`inputs`:** what the judge sees besides the rubric. `diff` is the change as a git diff, cut
  at 60,000 characters with a note. `task` is the task's title and body. `repo` is the files the
  diff touches, as they are after it. `files` is the files that globs match, from a `files: [...]`
  key or an `inputs` entry `{ files: [...] }`. Files are cut at 20,000 characters each and 60,000
  together. `artifacts` is the files the work's run kept that the task's latest review names
  ([run artifacts](supervisor.md#run-artifacts)): text files with their text, 30,000 characters
  together, and images and other files by name, type and size only, since the judge has no tools
  to open them. Default: `diff` and `task`.
- **The body** holds the judge's instructions and anchors, as written.

The judge is one non-interactive model call per criterion with everything in the prompt and no
tools, so it cannot read anything else and never learns which agent or model did the work. It
answers with JSON, `{ "scores": { "<id>": <number in the scale> }, "total": <number>, "reasons":
"<short>" }`. swarmupd checks every score against the scale and works the weighted total out
itself; the model's `total` is ignored. The score is that total normalized to 0..1, and it
passes at or above `pass`. The result records the score, the reasons as its `note`, and the
per-criterion scores, model and cost as its `evidence`. A judgment that gives no score records
nothing (`criteria judge`) or `na` with why (the merge).

A task's rubric path is read from its code repo at the merge base, so work on the branch cannot
change the rubric it is judged by, then from the task store's folder. An absolute path is read as
it is. The judge's runtime, model, effort and time budget come from `swarmupd.judge` in the user
config (default Claude, `sonnet`, effort `low`, 5 minutes); see
[docs/supervisor.md](supervisor.md#config). A Claude judge runs `claude -p --output-format json`
with `--tools ""`, `--strict-mcp-config` and a short system prompt, in an empty folder.

## Content work and publishing

A content project (W8) keeps its drafts in a workspace that SwarmUp keeps in git: the same
branches, reviews by commit, criteria at merge and project map as code. `main` holds approved
work, not live work: publishing is a separate step that only a person takes. See
[Content projects](content-projects.md) for the templates and the workflow.

- **Types.** `content` is copy or other content, drafted on a branch. `publish` is a person's
  step that puts approved work live (see [Permissions](#permissions)). Both are valid plan item
  types, next to `task`, `bug` and `docs`.
- **Workspace types.** The root's `workspace_types` in `config.yml` lists the types whose work
  happens on a branch: swarmupd gives their runs a task worktree, and an agent's review of one
  must be committed. Default: `[task, bug, feature]`; the content templates set
  `[task, docs, content]`.
- **Artifacts.** A review event records the work the reviewer reads as `artifacts`: a `file` or
  `image` (a path from the workspace top, with its git `blob` at the reviewed commit), a `url`, or
  a `doc` (a document link, with `rev` when its service names one). `swarmup review --artifact`
  names them; without it, the review records the files the reviewed commit changed. On a task
  with criteria and no `command` criterion, the review prints a note when it records no
  artifact. The reviewer reads each one with `swarmup artifact ID N` or
  `git show <commit>:<path>`.
- **Publishing is never a criterion.** Criteria run again on a merge retry, and a post must go
  out once. A person posts the approved work, then runs `swarmup published ID --url URL
[--artifact PATH]`. It tags the workspace commit (the root's merge base, else `HEAD`, or
  `--commit`) `published/<ID>` (`published/<ID>-2` and up for a later publish at another commit),
  writes the `publish` event, closes a `publish` task, and runs the task's `when: publish`
  criteria. swarmupd merges nothing for a `publish` task. In the desktop app, **Mark published**
  in the task panel of a `publish` task a person owns does the same through
  `POST /api/tasks/:id/published`, which answers a run token with 403.
- **Publish adapters.** A `publish` task with the label `publish:<name>` names an adapter that
  `swarmupd.publish.<root>.<name>` defines on the machine (`manual`, `command` or `mcp`). A
  person runs it with `swarmup publish ID` (or **Publish** in the app). A `publish-attempt`
  event (`adapter`, `commit`, and the files as `artifacts` with blobs) is written before it runs,
  and a second attempt for the same files and blobs is refused unless `--again`, so an adapter
  posts once. On success the URL it reports becomes the `publish` event, with `adapter`. See
  [Publish adapters](supervisor.md#publish-adapters).
- **Edits after approval.** Every `publish` event of approved work records `edits`: how many
  words the person changed between each approved file and what was published. The
  `post-approval-edits` score reads it.

## Milestones and plans

A task of type `milestone` is a goal that is broken into an approved set of child tasks. It has
exactly one `done_when` line: the final check that closes the goal. `new --type milestone` and
`retype ... milestone` refuse zero or several lines. A role sees a milestone in `swarmup next`
only when its role file lists `milestone` in `can_claim`; the PM plans it and a QA role checks it
after its children close.

The planner claims and starts the milestone, reads its goal, the repository and the open tasks,
then writes a YAML plan. A plan has optional `notes` and an `items` list:

```yaml
notes: The open AO-0042 task already covers packaging, so this plan leaves that item out.
items:
  - key: build
    title: Build the signed package
    owner: '*:engineer'
    estimate: 1d
    done_when: The build job uploads a package and its signature check passes.
    review: codex:qa
  - key: smoke
    title: Run the clean-machine smoke check
    owner: '*:qa'
    after: [build]
    estimate: 2h
    done_when: The documented smoke check passes with evidence attached.
```

Each item needs a lowercase, never-reused `key`, a `title`, an `owner` and an `estimate` (`30m`,
`2h`, `1d`, where a day is 8 hours). `after` names keys whose tasks must close first.
`done_when` defaults to the title; it is one line of text or one typed criterion. `type` may be
`task` (the default), `bug`, `docs`, `content`, `publish` or `gate` (see [Gates](#gates)); plans
do not nest milestones. `priority` defaults to the milestone's priority. `labels` adds labels to
the task besides `milestone:<id>`, such as `publish:blog` for the adapter a publish task uses;
like the title, they are fixed once approved. `review` is one concrete
actor and must be on another provider than a concrete agent owner. `body` supplies more task
detail. An item in a `subtask` amendment also needs `for`, naming the approved item it serves;
`for` is optional for a `fix` amendment and is not allowed in a proposal. A plan holds at most
25 items.

### Plan commands

| Command                                                         | Effect                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swarmup plan propose ID --file PLAN.yml [MESSAGE]`             | The milestone's holder stores the first full plan and sends it to the human for approval. There must be no approved or pending plan.                                                                                                                     |
| `swarmup plan propose ID --workflow W [--param K=V]...`         | The same, with the plan compiled from the store's workflow `W` (see [Workflows](#workflows)). Always a proposal; the plan event's note names the workflow and the definition hash.                                                                       |
| `swarmup plan show ID`                                          | Shows the effective items, their tasks, states, owners, dependencies, estimates and time spent; it also shows a pending proposal, failed checks and incomplete application. `--yaml` prints the effective YAML to revise and `--json` prints the report. |
| `swarmup plan approve ID [--file EDITED.yml] [MESSAGE]`         | A human approves the pending plan, optionally after editing it, and applies it. On the first approval it creates the child tasks and gives the milestone to `*:qa`. A later approval replaces the effective item set.                                    |
| `swarmup plan reject ID "NOTE"`                                 | A human rejects the pending proposal and returns the first proposal to its planner. A rejected change proposal leaves the milestone blocked on its effective plan.                                                                                       |
| `swarmup plan amend ID --kind subtask --file ADD.yml [MESSAGE]` | The planner or a human adds new items immediately, without another approval. They must serve approved items, and all subtasks since the last approval may add at most 25% of the approved estimate.                                                      |
| `swarmup plan amend ID --kind fix --file FIXES.yml [MESSAGE]`   | The QA checker holding the milestone records a failed check and immediately adds fix items. Two failed-check rounds may add fixes; the next failure must use `swarmup ask`.                                                                              |
| `swarmup plan amend ID --kind change --file FULL.yml [MESSAGE]` | The planner or a human proposes a complete revised plan. Removing, reordering or reassigning items needs this kind and a later human approval.                                                                                                           |
| `swarmup plan apply ID`                                         | Anyone finishes task creation or item changes left incomplete by a crash. It writes nothing when the plan is already applied; swarmupd also runs it automatically.                                                                                       |

The planner of the approved plan may write `subtask` and `change` amendments without owning the
milestone. Those writes, and approval of a change, wait while the QA checker holds a live claim.
Only the checker holding the milestone may write a `fix` amendment. A human may use `--force` to
perform another actor's plan action; the event records that override.

### Plan events and application

Four append-only events on the milestone hold its plan:

| Event          | Meaning                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `plan`         | A full initial proposal, or a full `change` proposal with the effective plan event it is based on. |
| `plan-approve` | The complete human-approved item set and the `plan` event it approves.                             |
| `plan-amend`   | The new items of an immediately applied `subtask` or `fix` amendment.                              |
| `plan-reject`  | The pending `plan` event a human rejected and the reason.                                          |

The latest approval plus later `plan-amend` events is the effective plan. A change proposal must
still be based on that plan when it is approved; otherwise the planner starts again from
`swarmup plan show ID --yaml`.

Approval and immediate amendments create one child per new key. Its immutable `task.md` carries
`parent`, `plan_item: <milestone>#<key>`, the planned owner, dependencies, reviewer and
`done_when`. A changed existing task receives one event marked
`plan_apply: <plan-approve event>#<key>`. A task that closed before a change reached it gets a
`plan_skip` marker on the milestone instead. Missing tasks or markers keep the plan incomplete;
affected tasks cannot be claimed until `swarmup plan apply` finishes it.

### Rules for plan tasks

An approved plan continues to govern its open items between plan changes:

- `claim`, `handoff`, `assign` and `delegate` refuse an owner outside the planned owner or role.
  An agent on the provider of the planned reviewer cannot take the task. Owner changes preserve
  both the planned dependencies and extra `block --on` waits, and wait for an open question to be
  answered first.
- `delegate --review` and `review --to` must name the planned reviewer when they name one. The
  normal human routes still win: `review --human`, human-review task types or labels, and an
  unchanged commit already sent back by a reviewer go to the human.
- When an item has a reviewer, its owner cannot close it with `done`; the reviewer named by the
  review event closes it with `done` or `verdict approve`. An item without a reviewer closes as
  an ordinary task.
- `block --on` adds dependencies without replacing planned ones. `unblock` cannot bypass an open
  planned dependency. `park` of an effective item is refused because dropping it needs a
  `change` amendment.
- Reopening an effective item restores its planned owner and dependencies. Reopening an item a
  later plan removed is refused; a new plan key is required.

The milestone stays blocked while a plan key has no task, any child is open, a changed item is
not applied, or a done child still waits for swarmupd's merge or no-merge event. When all of that
settles it becomes `todo(unblocked)` for a QA role. The checker runs the milestone's one
`done_when` check and records evidence. A pass uses `swarmup done ID "check passed: ..."`. A
failure uses a `fix` amendment with one task per gap. After two fix rounds, another failure uses
`swarmup ask ID` with the earlier evidence and the options to change `done_when`, add work or park
the milestone.

### Gates

A plan item of type `gate` is a person's decision inside the plan: the items after it wait for it
through `after`, as for any item.

```yaml
- key: brief-ok
  title: Brief approval
  owner: human:dawid
  estimate: 15m
  type: gate
  after: [brief]
  gate:
    ask: Is the brief right?
    options: [yes, yes with notes] # optional answers, shown with the question
    on_reject: revise # or park, the default
```

- A gate is owned by a person (`human:<name>`) and has no reviewer; `validatePlan` refuses
  anything else. Without `gate`, its title is the question. Its task's `task.md` carries `gate`,
  and its body shows the question and how to answer.
- When the items before it are done, the gate is in the person's inbox (kind `gate`).
- The person approves with `swarmup done ID "answer"`. The items after the gate start.
- The person rejects with `swarmup park ID "why"`, and a note is required. With
  `on_reject: park`, the gate is parked, then every open item of the plan that waits on it,
  directly or through another, and the milestone when none of its plan is left open. With
  `on_reject: revise`, the items the gate waits for reopen with the note, the gate stays open, and
  it is back in the inbox when they are done again.
- No agent claims, owns or closes a gate, and no run closes one: only a person outside any run
  answers it. `--force` on a claim is recorded, as for a publish task.

### Goal briefs

A milestone, or any task with children, can carry a living brief: a short Markdown text with the
outcome, what is done, what comes next, the open questions and the decisions in force.

```bash
swarmup brief AO-0120 --body-file - < brief.md   # writes a new brief; -m TEXT works too
swarmup brief AO-0120                            # prints the current one; exit 3 without one
```

- Each `swarmup brief ID --body-file F` writes a `brief` event; the newest one is the brief.
  Anyone who may comment may write one, in any status, and it changes no state.
- The prompt of a work or review run on a child shows each parent's brief, or the first
  paragraph of its text when it has none (see
  [Run context](supervisor.md#run-context-in-the-prompt)).
- The PM keeps briefs current: its inbox runs list the open milestones, and the open parents
  that have a brief, whose children closed after their brief was written.

## Workflows

A workflow is a repeatable milestone plan, kept in the task store as `workflows/<id>.yaml` and
covered by the [definition hash](definitions.md#where-they-live). It compiles to a plan that goes
through the plan path above unchanged.

```yaml
title: Content piece
description: One post from a brief you approve to a draft the editor reviews; you publish it.
params:
  piece: { description: What the piece is, required: true }
  channel: { required: true, options: [blog, x, linkedin] }
  slug: { default: draft }
milestone:
  title: '{{piece}} ({{channel}})'
  done_when: '{{piece}} is live on {{channel}} as approved'
approval: proposal # or starter
criteria: # default done_when per task type, for stages that set none
  content: { id: voice, kind: rubric, rubric: rubrics/brand-voice.md, pass: 0.7 }
stages:
  - { key: brief, title: 'Brief for {{piece}}', owner: '*:writer', estimate: 30m, type: docs }
  - key: brief-ok
    after: brief
    gate: { ask: 'Is the brief for {{piece}} right?', on_reject: revise }
  - key: draft
    title: 'Draft {{piece}}'
    owner: '*:writer'
    review: codex:editor
    estimate: 2h
    type: content
    after: brief-ok
    rework: { to: '*:writer', max: 2 }
  - key: blog-extra
    title: 'Blog images for {{piece}}'
    owner: '*:designer'
    estimate: 1h
    after: draft
    when: { param: channel, equals: blog }
  - {
      key: publish,
      title: 'Publish {{piece}}',
      type: publish,
      owner: '{{human}}',
      estimate: 15m,
      after: draft,
    }
```

- **Parameters.** `{{name}}` in any text takes the parameter's value; there are no expressions.
  `{{human}}` is the store's person. A start refuses a missing `required` parameter, one the
  workflow does not declare, a value outside `options`, and a value that does not match
  `pattern`, a regular expression the whole value must match (such as `pattern: 'v[0-9.]+'`).
- **Parameters in commands.** swarmupd runs the `run` of a `command` criterion in a shell at
  merge (`cmd.exe` on Windows, `sh` elsewhere), so a value that fills it could change the
  command. No quoting is safe in both shells (`cmd.exe` expands `%NAME%` even inside quotes), so
  such a value may hold only letters, digits and `. _ / : @ -`, must not start with `-`, and is
  at most 200 characters; anything else is refused at start, in the CLI and the app alike. A
  parameter that starts a command (the program it runs) needs `options`. Titles, bodies and other
  text take any value unchanged.
- **Stages** map one to one onto plan items: `key`, `title`, `owner`, `estimate`, `after`,
  `review`, `type`, `priority`, `labels`, `body` and `done_when`, plus:
  - `gate: { ask, to, options, on_reject }`: a [gate](#gates) item owned by `to`, default the
    store's person, with estimate `15m` unless the stage sets one.
  - `when: { param, equals }`: the stage is left out unless the parameter has the value (or one of
    a list). A stage that waited on it waits on what it waited on.
  - `rework: { to, max }`: advice for QA fix rounds, added to the task body.
- **Criteria.** A stage without `done_when` takes `criteria.<type>`, then its title; a gate
  takes `A person approved: <question>`.
- **Approval.** `approval: starter` means a person who starts the workflow approves its plan:
  the start creates the tasks. An agent's start, and `swarmup plan propose --workflow`, are always
  proposals that wait for a person. `approval: proposal`, the default, always waits.
- **Records.** The milestone's `task.md` records `workflow: <id>` and `defs_hash`, the store's
  definition hash at the start.

| Command                                                                         | Effect                                                                                                                                                               |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swarmup workflow list`                                                         | Lists each root's workflows with their approval, stage count and parameters, and the ones that do not check.                                                         |
| `swarmup workflow show W [--param K=V]... [--yaml]`                             | Prints the workflow compiled with the parameters given (others show as `<name>`): the milestone, each item with its owner and gates, and the stages `when` left out. |
| `swarmup workflow start W [--param K=V]... [--title T] [--project S] [-m NOTE]` | Creates the milestone and proposes the plan; a person's start of a `starter` workflow approves it at once. Prints the milestone id.                                  |
| `swarmup plan propose ID --workflow W [--param K=V]...`                         | Proposes the workflow as the first plan of a milestone you hold.                                                                                                     |

`swarmup validate` checks each workflow against its schema and compiles it once with each
parameter's default, first option or `example`, so a broken stage shows before anyone starts it.
It also refuses a bad `pattern`, a default or an option that does not match it, a parameter
that starts a command without `options`, and a default or an option that cannot go into the
command it fills.
`new-project` templates come with starter workflows: `feature` and `bugfix` for code,
`content-piece` for content, and `content-piece` and `campaign-launch` for a campaign. Copy
others from `packages/core/templates/workflows/`.

## Decisions

The decision log holds what a person decided, so an agent can check its plan against it. It has
two kinds of lines: a **recorded decision**, which a person made and someone wrote down in one
line, and a **decided vote**. Both live in `decisions/<id>/` of the root and share the `D-<n>`
ids. The log is append-only: a decision is replaced by a newer one, never edited or deleted.

### The record file

A recorded decision is `decisions/D-<n>/decision.md` with `kind: record`. A file without `kind`
is a vote.

```markdown
---
id: D-0042
kind: record
question: Subtasks of an approved task need no approval
options: []
scope: tree
project: swarmup
task: AO-0107
source: AO-0107#01M6GN7Q2K8T4W9XB3C5D6E7F8
supersedes:
  - D-0007
created_by: human:dawid
created_at: 2026-11-03T12:24:00.000Z
---

Optional context. Prompts and checks use the one line.
```

- `question` is the one line of the decision: 200 characters at most, no line break. The
  discussion goes in the body.
- `scope`, `project` and `task` say what the decision applies to; see [Scope](#scope).
- `source` says where the decider's words are; see [Sources](#sources).
- `supersedes` and `narrows` list the decisions this one replaces; see
  [Supersede and narrow](#supersede-and-narrow).
- `created_by` is who decided and `created_at` is the effective date. `recorded_by` is who wrote
  the record down, when that is not the decider.
- A record has no ballots and no outcomes. Its state is `recorded`, or `superseded` when other
  records replace it for every task in its scope.
- The id comes from this machine's `id_block`, as for a vote. A project root and its Master Repo
  copy are one id space: an id used in either is taken.

### Scope

- `project`: the decision applies to every task whose project is the decision's `project`. A
  `project` scope without a `project` applies to every task of the root.
- `tree`: the decision applies to `task` and every task below it (the `parent` chain, in the same
  root), whatever their project.

`swarmup decision` picks the scope from what you name, in this order:

1. `--scope project` or `--scope tree`. `--scope tree` needs a task: `--task ID`, or a `--source`
   that is a task event. `--scope project` without `--project` takes the project of that task, or
   the whole root without a task.
2. `--project P`: the project `P`. With `--scope tree`, `P` must be the project of the task.
3. `--supersedes` with neither `--scope` nor `--project`: the widest scope among the decisions it
   supersedes. That is the whole root when one of them covers the root, their project when the
   project-wide ones share one, else the tree that holds the others. If none of them covers the
   rest, `swarmup` refuses (exit 2) and you name the scope.
4. `--task ID`, or a `--source` that is a task event: the tree of that task.
5. None of these: the whole root.

A `--decision` mark has the event's task, so it covers that task and the tasks below it. With
`--scope project` it covers the task's project, and with `--supersedes` and no `--scope` it takes
the widest scope it replaces, as in step 3.

### Who records

- A person records any decision.
- The PM (`claude:pm`, `codex:pm`) records only with `--source` naming what a person wrote: a task
  event by a person (`ID#<event id>`) or a message a person wrote in the desktop PM chat
  (`chat:<message id>`). Without such a source, or with an event an agent wrote, `swarmup`
  refuses (exit 1). The record then has the person as `created_by`, the time of the person's
  words as `created_at`, and the PM as `recorded_by`.
- Other agents cannot record (exit 1). Their technical choices go in finishing commands, where
  the reviewer checks them. An agent that meets a decision of a person that is not in the log
  tells the PM, naming the event or chat message:
  `swarmup comment ID "AO-0014#<event id>: Dawid decided ..., not in the decision log" --to claude:pm`.
- Only a person marks a decision with `--decision`. The PM cannot: its own event is not something
  a person wrote (exit 1, and neither the record nor the event is written).
- `swarmup decide` on a vote keeps its own rule: a human at any time, anyone else only for the
  winner of a `ready` vote.

A decision of a person is never a learn note. `swarmup learn decisions ...` still writes the
note, for lessons about how to decide, and prints a note that points at `swarmup decision`.

### Sources

`source` is one line in one of three forms:

- **A task event**, `AO-0107#<event id>`. `swarmup show ID --ids` prints the event ids; the start
  of an id is enough when it is at least 6 characters and matches one event. `swarmup` refuses
  (exit 2) an event that does not exist. The log prints the task id.
- **A PM chat message**, `chat:<message id>`. The chat prompt gives the PM each message's id. The
  conversation is in swarmupd's state folder on one machine and keeps only its newest messages,
  so the record carries the words: `swarmup` reads the message from the swarmupd on this machine
  (`GET /api/chat/messages/:id`) and quotes its author, time and text in the record's body.
  `created_by` is the message's author and `created_at` its time. `swarmup` refuses (exit 2)
  when swarmupd is not running, when the chat has no such message, and when the message is not
  one a person wrote in the app: a reply of the agent or a channel post that mentions it. The
  same message with the same text is recorded once: a second run prints the existing id. The
  same message with another text is a new record, because one message can hold two decisions.
- **A file**, any other text, such as `kb/decisions/<slug>.md`. `swarmup` does not open it; the
  log prints it as written.

A mark needs no `--source`: its source is its own event.

### Supersede and narrow

One rule decides what is in force, per task, when the log is read: a record that names `D-old` in
`supersedes` or `narrows` hides `D-old` for every task inside the new record's scope. For a task
outside that scope, `D-old` stays in force. The rule is per task because a tree can cross
projects and grow after the decision: a subtask in another project keeps the old decision.

The two flags have the same effect. They state the intent and pick the check `swarmup` runs when
the record is written:

- `--supersedes D-ID[,D-ID]`: the new decision replaces the old one wherever both apply.
  `swarmup` refuses (exit 2) when the new scope is strictly inside the old one (use `--narrows`),
  or when the two can never share a task: two different projects, or two trees where neither top
  is below the other. A project and a tree can share a task whenever the tree has a task in the
  project, now or later, so that pair passes; `swarmup` warns when no task of the tree is in the
  project at that time.
- `--narrows D-ID`: an exception inside a smaller scope. `swarmup` refuses (exit 2) unless the
  new scope is strictly inside the old one: a tree against a project or the whole root, a tree
  below another tree, or a project against the whole root.

Both take recorded decisions and decided votes of the same root. A vote without an outcome is not
in the log and cannot be named. A vote supersedes nothing itself.

A record cannot be decided or voted on (`swarmup decide` and `swarmup vote` exit 2). To change
it, record a new one with `--supersedes`.

### Decided votes

A decided vote is in the log as `question → choice`, by whoever decided it, with the date of its
current outcome. A vote that is `open`, `ready`, `tie` or `no-quorum` is not in the log. A vote
has no stored scope unless `swarmup decide --scope` wrote one, so the log derives it when it is
read:

- A vote with a `task`: the tree of that task. Its project is the task's project, read from the
  task (an archived task counts).
- A vote without a `task`: the whole root.
- `swarmup decide D-ID CHOICE --scope project` stores a `project` scope with the project of the
  vote's task, or the whole root without a task. `--scope tree` stores the tree and needs a vote
  with a task.

Outcomes are append-only. `swarmup decide` adds `decisions/<id>/outcomes/<ULID>.md` (`choice`,
`decided_by`, `at`, and `scope` and `project` when `--scope` was given) and never edits one.
Without `--force` it refuses a vote that has an outcome. A human's `--force` adds one more file
with `forced: true`, and the newest outcome is the result. An `outcome.md` from before outcomes
were append-only reads as the oldest. `swarmup tally` and `swarmup decisions --log --all` list
the earlier outcomes as `revised`.

### Commands

Record a decision without a task event:

```bash
swarmup decision "No AI attribution in any repo" --project swarmup
swarmup decision "Subtasks of an approved task need no approval" --source AO-0107#01M6GN7Q
swarmup decision "The decision log is built as designed" --source chat:01M7B2D4 -m "Context"
swarmup decision "swarmupd merges approved work" --supersedes D-0007
```

```text
swarmup decision TEXT [--project P] [--task ID] [--scope project|tree] [--supersedes D-ID[,D-ID]] [--narrows D-ID] [--source REF] [-m CONTEXT]
```

The command prints the new id. `-m` or `--body-file` holds context for the body.

Import old decision tables and decisions-topic learn notes only after a person reviews the dry run:

```bash
swarmup decision --import C:/dev/swarmup/CLAUDE.md --project swarmup --dry-run
swarmup decision --import-notes --project swarmup --dry-run
swarmup decision --import-notes --project swarmup \
  --except propose-a-vote-only-when-its-quorum-can-be-reached \
  --supersedes-note ask-dawid-only-for-crucial-decisions-agents-triage-findings=D-0019 \
  --dry-run
```

- `--import` reads Markdown tables below a heading that contains `Decisions`. It accepts a
  `Decision` or `What` column and a `Date` or `When` column. Historical `Topic | Decision | Why`
  tables take their date from a surrounding dated heading; without either date, the row is
  skipped. Other columns become the record body. A source is `FILE#heading, row N`.
- `--import-notes` reads the selected root's `kb/decisions/`. `--except SLUG[,SLUG]` leaves agent
  lessons out. Repeatable `--supersedes-note SLUG=D-ID[,D-ID]` and
  `--narrows-note SLUG=D-ID` preserve the relation to existing records. Every mapping is checked
  before any record is written; the dry run says when the old decision stays in force outside
  the imported record's scope. A title over 200 characters is skipped instead of cut.
- A dry run writes no file. A real import creates append-only records with
  `created_by: human:dawid`, the source's date, and `imported_by` naming the actor that ran it.
  Tables and notes stay in place. A table row with the same source and text, or a note with the
  same source, is skipped on later runs.

Mark a decision as you write a task event:

```bash
swarmup answer AO-0104 "pr; I merge" --decision "swarmupd opens PRs; Dawid merges" --scope project
swarmup comment AO-0107 "If it is part of an approved task ..." --decision "Subtasks of an approved task need no approval"
swarmup verdict AO-0088 changes "..." --decision "SECURITY.md stays in plain English"
swarmup retype AO-0109 task "Accepted" --decision "Decisions are logged and checked" --scope project
swarmup park AO-0072 "Not now" --decision "No Slack integration" --supersedes D-0031
```

- `--decision "one line"` on `answer`, `verdict`, `comment`, `retype` and `park` records the line
  under the limits of `swarmup decision`. The message holds the discussion; no flag turns the
  whole message into a decision.
- `--scope`, `--supersedes` and `--narrows` work as on `swarmup decision` and are refused
  without `--decision` (exit 2).
- `swarmup` writes the record first, with the event as its `source` (`ID#<event id>`), then the
  event, which carries `decision: D-<n>`. A refused mark writes neither.
- `swarmup show ID` prints a `decision:` line under an event that carries a mark or that a record
  names as its source, with `recorded by <agent> from <person>` when the PM wrote the record down.

List the log:

```bash
swarmup decisions --log                      # in force, every root, newest first
swarmup decisions --log --project swarmup    # one project, and what covers the whole root
swarmup decisions --log --task AO-0110       # in force for one task
swarmup decisions --log --all                # superseded ones and earlier outcomes too
swarmup decisions --log --json
```

```text
D-0042  2026-11-03  project swarmup    Subtasks of an approved task need no approval   (AO-0107, human:dawid)
D-0031  2026-11-01  tree AO-0051       Desktop ships as a tray app first               (AO-0051, human:dawid; superseded in project swarmup by D-0055; in force for AO-0063)
D-0019  2026-10-20  root               Ship weekly → yes                               (vote, human:dawid)
```

- Each line has the id, the effective date, the scope (`project <name>`, `tree <task>` or
  `root`), the one line, and in parentheses where the words are: the task of the
  source event, `PM chat` or `vote`, then who decided and `recorded by <agent>` when the PM
  wrote it down. A record with a file source prints the file instead.
- A decision that is replaced only in part stays in the list with a note: `superseded` or
  `narrowed`, where and by which record, and for a tree the tasks it is still in force for. A
  decision replaced for every task in its scope is `superseded` and is listed only with `--all`.
- `--project P` lists the decisions of project `P` and those that cover the whole root. A tree
  counts by the project of its top task.
- `--task ID` reads the root that holds the task and lists only what is in force for that task,
  without notes.
- `--root NAME` limits the log to one root. Without it, in a workspace with several roots, each
  id prints as `<root>/D-<n>`.
- `swarmup decisions` without `--log` lists open votes, and with `--all` decided ones too.
  `--project` and `--task` go with `--log`.
- `swarmup tally D-ID` prints one decision: for a record its state, scope, task, source, who
  recorded it and what it supersedes or narrows.

### Where an agent sees the decisions

- **Run prompts.** The prompt of a work run, a review run and a schedule with a task lists the
  decisions in force for the task; see
  [Decisions in the prompt](supervisor.md#decisions-in-the-prompt).
- **`swarmup start ID`** prints the same list after the claim, so a run that picks its task
  itself (an inbox run, a schedule without a task) sees it before it plans.
- **`swarmup show ID`** prints the list after the task text, and `swarmup verdict` and
  `swarmup answer` print it before they write.

```text
Decisions in force for AO-0110 (follow them; newest first):
- D-0042 (2026-11-03): Subtasks of an approved task need no approval
- D-0007 (2026-10-12): swarmupd opens PRs; Dawid merges
If your plan or a choice you are about to make conflicts with one, don't work around it:
finish with `swarmup ask AO-0110 "contradiction with D-0042: ..."`.
```

The list holds the newest 30; with more, a line `N more: swarmup decisions --log --task ID`
follows. The last two lines, on what to do on a conflict, are in the prompt and in the output of
`swarmup start`. A task without decisions in force prints nothing, and `--json` output carries
no list, except `swarmup show ID --json`: it has `in_force`, and `decisions` by event id.

An agent whose plan conflicts with a decision does not work around it: it finishes with
`swarmup ask ID "contradiction with D-NNNN: ..."`.

Learn notes of the `decisions` topic and the log do not both reach a prompt. A record whose
`source` is `kb/decisions/<slug>.md` replaces that note in the prompt's learn notes of every task
in the record's scope, whether the record is in force there or hidden by a later one; a task
outside the scope still gets the note. `swarmup kb --read decisions/<slug>` prints such a note
with a `decision:` line: the record's id, its scope and what replaced it.

### Mirror and doctor

`decisions/` crosses between a project root and its Master Repo copy as a union of files:
`decision.md`, ballots and outcomes are written once, so a file one side lacks is copied and none
is overwritten. `swarmup doctor` reports:

- A decision file that both sides hold with different content. The mirror merges neither.
- A vote with more than one outcome whose newest is not forced: two machines, or the two sides
  of a mirror, each decided before they synced. The newest stands; a person confirms it with
  `swarmup decide --force`.
- A record whose source event does not exist: the event write of a mark failed after the record
  was written, or the event was removed. A `chat:` source is never looked up again.

## Messages to a person

A person reads a message cold, often hours later and between other tasks. Every message to a
person (`ask`, `assign`, `comment --to human:*`, a review request, a channel post that mentions
one) stands on its own:

1. It names what it refers to: the task id (`AO-0014`, or `root/AO-0014` across roots), and for a
   comment or answer `AO-0014#<event id>` (from `swarmup show ID --ids`) or its date and author.
   The inbox, the app and `swarmup show` print a message with the id of the task it is on.
2. It says in one or two sentences what that is about.
3. It states the decision or action needed from the reader, with options and a recommendation.

Never write a bare pointer such as "see the comment of 2026-11-03" or "as discussed above". Write
"AO-0014: pick the hosting region (comment by codex:engineer, 2026-11-03: EU is cheaper, US is
closer to the API). I recommend EU."

An `ask` carries its recommendation as `--recommend TEXT` too (a `review` may, for a suggested
verdict): one line of at most 500 characters, scanned for secrets like the body, stored as
`recommend` on the event. `swarmup inbox` and `swarmup show` print it on its own line, and `swarmup inbox
--json` carries it, so a person can accept it as-is. An `ask` to a person without one prints a
warning and is still written.

Each `ask`, review and triage item in `swarmup inbox` also names the open tasks that wait on its task:
tasks blocked on it (`--on` or `blocked_by`), its open children and, marked indirect, every task
that waits on one of those, for example `blocks 3: AO-0071, AO-0072, AO-0080 (+2 indirect)`.
`--json` carries the lists as `blocks: { direct, indirect }`.

The app's Inbox shows the recommendation with **Accept recommendation**, which sends it as the
answer (or approves the review with it as the message), and **Edit first**, which puts it in the
reply box. A **blocks N** badge on the row opens the list of waiting tasks.

An `answer`, `unblock` or approving `verdict` records what it let move, read just before it is
written: `freed` lists the task itself (for an answer or unblock) and the tasks that wait on it
directly, `freed_indirect` the tasks that wait on those. `waited_minutes` is the time since the ask,
block or review request it closes. On a request that carried a recommendation, `accepted` says
whether the decision took it: an answer whose text is the recommendation (ignoring case, spacing and
a final full stop), or an approving verdict. `swarmup report` sums these in its `Answers:` line: answers
given, tasks unblocked (total and median per answer), the median wait, recommendations accepted, and
the five answers that unblocked the most tasks. Events written before these fields count as given
but not in the sums.

`swarmup report` also prints four loop figures for the window, each only when it has something to
count, and `--json` carries them as `loops`:

- `Reviews by author > reviewer`: per pair, the verdicts the reviewer gave on the author's review
  requests, how many approved and how many asked for changes, and the mean number of review
  requests a task needed per approval (1 when the first request is approved).
- `Merged tasks`: for each task swarmupd merged in the window, the tokens and run minutes of all
  its runs that started before the merge, review runs and rejected rounds included, whenever they
  ran; the median per task and the five tasks with the most tokens.
- `Run stops`: the runs started in the window by how they ended: `exit` (with how many failed),
  `budget`, `tokens`, `stuck` (the run whose end made swarmupd stop its task after too many
  unfinished runs), `lost`, stopped by a person (`killed` or `stopped`), any other reason by its
  name, and the runs still going. The counts add up to the report's runs.
- `Human time to answer`: for asks a person answered and reviews a person gave a verdict on, the
  median and the longest time from the request to the reply, with the task of the longest. The
  `Answers:` line's median wait covers every answer, agents' included.

Reviews, merges and replies come from task events; tokens, minutes and stop reasons from the run
records of this machine, the ones `swarmup runs --all` lists.

Where an approval leaves tasks waiting for swarmupd's merge (see "State machine"), the
approving `verdict` lists only the tasks it lets move at once, such as open children. swarmupd's
`merge` event, or its `no_merge` comment, then carries `freed` and `freed_indirect` for the tasks
that waited for the merge, and `swarmup report` adds them to that approval's count when both the
approval and that event lie in the report window. A note on a
failed merge frees nothing and records nothing.

The app turns `AO-0014`, `root/AO-0014` and `AO-0014#<event id>` in any text into links that open
the task, scrolled to that event, drawn as chips with the task's status and title. People insert
them with the `#` picker in the app's message boxes, which writes the same plain text, or
`project:v2` for a project (`swarmup list --project v2`). `swarmup ask`, `swarmup assign` and `swarmup comment --to human:*` print a
`note:` (and still write the message) when it is shorter than a sentence. They do not ask for the
id of the task the message is on: the reader sees the message with it.

## Questions to an agent

An agent (or a person) asks one chosen agent something with a task of type `question` owned by
that agent: `swarmup new "Is AO-0047 safe to merge?" --type question --to codex:qa -m "details, project:v2"`,
or the **Question** type in the app's **New task**. To talk something through, a person uses the
app's **Chat with the PM** instead: one conversation that an answer never closes.

- A question needs an owner: one agent or a group such as `codex:*`, never a person and never the
  asker or a group the asker belongs to (`codex:qa` cannot ask `codex:*` or `*:qa`). `swarmup new`,
  `handoff`, `assign`, `delegate` and `retype ... question` all refuse an owner that breaks this
  rule. Only that owner sees it in `swarmup next`.
- swarmupd wakes the owner (when wake is on) with the question, who asked, and each task and
  `project:<name>` the text references in its prompt. Waiting questions start before new work.
- A question run answers and writes nothing, so role limits (`per_project`, `max_live`) and the
  one-writing-run-per-checkout rule neither stop nor count it. The PC and provider limits apply.
- The owner answers with `swarmup done ID "answer"`. The `done` event goes to whoever asked, so the
  answer lands in their inbox (the app labels it **Answer**); `done` on a question refuses an
  empty answer unless the asker closes it. The owner may also `swarmup ask` the human about a part
  of it, or `swarmup handoff` it to an agent who knows.
- To follow up, the asker reopens it with the reply: `swarmup reopen ID "the reply"`, or **Reply** in
  the app's task panel. The next run's prompt lists the earlier answers and replies, oldest first,
  and asks for an answer to the latest reply.

`swarmup ask` is the other direction: an agent working a task asks for a decision, and that task
blocks until the answer. It goes to the PM first, which answers it or forwards it to a person. A
question blocks nothing; it is its own task.

## Permissions

- The holder of the claim, or the owner, may start, progress, review, ask, block, hand off and close.
- Humans and the orchestrator role (`*:orchestrator`) may act on any task. They and a PM (`*:pm`)
  retype and park tasks, and a PM assigns and sets the priority of tasks nobody holds (AO-0173).
- The reviewer, or a human, gives the verdict.
- A role file's `can_claim` lists the task types the role takes when nobody owns the task. With no
  `can_claim`, a role takes any type, except the read-only roles `qa`, `reviewer`, `pm`
  and `orchestrator`, which take only `question` tasks: they review and answer, and leave work that
  changes files to roles that write. A task owned by such a role by name stays its to claim.
  A `milestone` is the exception: it reaches only a role whose `can_claim` names `milestone`,
  whoever owns it. A role with no list, or with `*`, never gets one from `swarmup next`.
- An agent's `swarmup review` of a task of a type the root works on in a branch (its
  `workspace_types`, by default `task`, `bug` and `feature`) must name `<commit> on branch <name>` or
  a PR while the git checkout it runs in has changes outside task stores; otherwise it exits 1
  and asks to commit first, so a reviewer never approves work with nothing to merge. A swarmupd run
  that started on a clean checkout is let through: swarmupd commits what it leaves on a task branch
  and tells the reviewer (see [the supervisor](supervisor.md)).
- A `publish` task is a person's (W8): `swarmup new` gives one without `--to` to the root's
  `human`, and `new`, `assign`, `handoff` and `claim` refuse an agent as its owner or claimer.
  `--force` lets it through and records it: `forced: true` on the event, or `owner_forced: true`
  in `task.md`. Only a person outside any run records a publish with `swarmup published` or runs
  a publish adapter with `swarmup publish`.
- `--force` lets anyone through and records `forced: true` in the event.
- `swarmup review` records where the work is as fields of the review event (AO-0384, AO-0396):
  `commit` and `branch`, and `repo` (`code`, or `store` for a task store's own repo). In a code
  checkout they come from its HEAD and branch, unless that is a base branch (`main`, `master`,
  `v2`, `develop`, `trunk`) or a detached HEAD. `--commit SHA --branch NAME` go together and
  override the checkout; the commit must exist there. When neither the options nor the checkout
  name the work, a `<commit> on branch <name>` in the message does. When the options or the
  checkout gave the pair and the message names no work, the message gets
  ``Work: <commit> on branch `<name>` `` as its last line, which the review diff reads. swarmupd's
  merge reads the fields before the message, so it merges exactly the commit that was reviewed.

## Events

Every change is a new file `tasks/<id>/events/<ulid>-<actor-slug>.md` with frontmatter and a
Markdown body:

```markdown
---
type: review
actor: claude:engineer
at: 2026-10-31T12:00:00.000Z
to: codex:qa
---

PR: https://github.com/org/repo/pull/12
```

Fields by type: `to` (addressee), `on` (block: task ids), `verdict` (`approve` or `changes`),
`priority`, `lease_until`, `next` (checkpoint), `forced`, `budget_minutes`, `tokens`, `due` and
`review` (delegate), `ref` (finding: the new task; learn: the note), `token` (claim: a random id
for this claim), `holder` (start, progress, renew, checkpoint, release: the token of the claim the
writer acted under), `commit`, `branch` and `into` (merge: the commit the base moved to, the
branch the work came from, the base), `no_merge` (comment by `opsd:merge`: swarmupd has nothing to
merge for the approved task, so tasks blocked on it go on), `keep_wait` (assign: a blocked task keeps its open question
or task wait under the new owner; `assign` writes it whenever the task is blocked, and triage when
it assigns without answering; `answer` or `unblock` drop the wait on purpose, and `handoff` always
clears it), `on` (block: the tasks the task waits on; on a `handoff`, `delegate` or `reopen` with a
non-empty list, the task is blocked on those tasks in the same event, after the old wait is
cleared, and a `reopen` with `to` also sets the owner), `decision` (answer, verdict, comment,
retype, park: the id of the recorded decision the event marks; see [Decisions](#decisions)),
`session` (run-end: the runtime's session id; run-start: the session the run resumed),
`defs` (run-start: the short hash of the definitions the run started with, when its task store
has a `swarm.yaml`; see [docs/definitions.md](definitions.md)), `variant` (run-start: the
variant of the definitions the run started with; defs-propose, defs-promote, defs-reject,
defs-rollback: the variant proposed, promoted, rejected or rolled back), `defs_from` and `defs_to`
(defs-promote, defs-rollback: the short hashes before and after; see [Proposals](definitions.md#proposals)), `plan_apply` and `plan_skip` (the markers
of a milestone's plan change on one plan item), `done_when` (criteria: the whole new list) and
`criteria` (verdict, criteria-check, merge: results by criterion id, each
`{ result: pass|fail|na, score?, evidence?, note? }`), `artifacts` (review: the work the reviewer
reads, each `{ kind: file|url|image|doc, ref, blob?, rev?, label? }`; see [Content work and
publishing](#content-work-and-publishing)), and `url`, `commit`, `path`, `blob` and `tag`
(publish: where the work went live, the workspace commit and file, the file's blob there, and
the `published/<ID>` tag). Types that change state:
`claim`, `start`, `progress`, `checkpoint`, `release`, `handoff`, `delegate`, `assign`, `review`,
`verdict`, `done`, `ask`, `block`, `answer`, `unblock`, `priority`, `park`, `reopen`, and on a
milestone `plan-approve`, `plan-amend` and the `plan-reject` of its first proposal (the fold reads
the plan itself from these and from `plan` events, which the `swarmup plan` commands write; see
[Milestones and plans](#milestones-and-plans)). Other types (`comment`,
`finding`, `learn`, `run-start`, `run-end`, `merge`, `criteria-check`, `brief`, `defs-propose`,
`defs-promote`, `defs-reject`, `defs-rollback`, `publish`) are history; the
fold reads a task's current criteria from `criteria` events and their last results from
`verdict`, `criteria-check` and `merge` events. Unknown types are kept and
ignored, so older `swarmup` versions read newer data. swarmupd writes `merge` events, and the `changes`
verdict that sends back approved work it could not merge, as `opsd:merge`.

### Event text is Markdown

The body of an event, a channel post, a ballot or a decision is Markdown, and every reader shows
it as such: the desktop app renders it (sanitized, task ids as links), and `swarmup show` prints each
extra line indented under its event. Every command that takes a message reads it, newlines kept,
from one of:

- `-m TEXT`: the text as given; in a shell, a quoted argument can hold line breaks.
- `--body-file FILE`: the file's text; Windows line ends become `\n`.
- `--body-file -`, or a lone `-` in place of the message: standard input.
- The remaining arguments, joined with spaces: one line.

Text longer than a sentence follows one shape: a summary line that names the task, a blank line,
then short bullets for done, open and next, with code font for paths, commands and branches:

```bash
swarmup checkpoint AO-0012 --next "add the backoff test" --body-file - <<'EOF'
AO-0012: retry limit works; backoff untested.

- Done: limit of 3 in `core/auth.ts`
- Open: no test for `RETRY_MS`
EOF
```

An inbox item carries the first line as `summary`, cut to 160 characters, and the whole text (up
to 4000 characters) as `detail` when it says more.

## Owners

Every task that can run has an owner (AO-0140):

- `swarmup new` and `swarmup assign` take a person, a configured agent, or a group (`*:engineer`,
  `claude:*`) that a waking agent (`swarmupd.agents.<id>.wake: true`, role file active) answers to.
  For a role group, that agent's provider must be one swarmupd starts the role's group work on:
  listed in `swarmupd.roles.<role>.providers` (default: every runtime), and the first one when
  `overflow` is false. When no agent wakes, a group needs a configured agent instead. Anything else exits 1 and lists
  the role groups, the configured agents and the person; `--force` passes it with a warning.
- Each tick, before it wakes agents, swarmupd gives an owner to open `todo` or `blocked` work, or to a
  claim whose lease ran out, that has none, or whose owner reaches no configured agent: a finding
  a person accepted, say, a task owned by `claude:release` when no such agent exists, or work an
  agent claimed before it was removed. A live claim keeps its task. The role group comes from the type, then
  the labels: `bug`, `feature`, `task` go to `*:engineer`; `test`, `qa` to `*:qa`; `review` to
  `*:reviewer`; `question` to `*:pm`. A plain `task` or another type goes by its first label that
  names one of these, else to `*:engineer`. swarmupd writes it as an `assign` event from `opsd:router`
  with the reason, and only when a waking agent that wake would start on the task answers to the
  group: one of the role's providers, as for `swarmup new`, whose role file allows the task's type
  (`can_claim`; read-only roles take only questions without one), and not of the provider of the
  reviewer the task expects: the delegation's, else the one its plan item names (`review` in
  `task.md`). The routing `assign` keeps both.
- Findings that wait for triage and ideas keep an empty owner on purpose. The app shows them as
  **Waiting for your triage** and **Parked idea**, so an empty owner elsewhere means stuck work.
- `swarmup waits` lists ownerless work swarmupd cannot route, and work owned by an id no agent answers
  to, with the reason, such as `swarmupd cannot route it: no waking agent answers to *:qa`.

## Claims across machines

On one machine, `swarmup` serializes writes to a task with a lock file, so two agents never both win a
claim. Across machines, **the claim pushed first wins**:

1. Events fold in ULID order. When `swarmup sync` pulls, it renames this clone's unpushed events of
   every task that got remote events to fresh ids above the newest pushed one, keeping their local
   order. Pushed files never change, so every clone folds the same order, and it equals push
   order. A clock that runs behind cannot make a late push win.
2. Each claim carries a random `token`, and later events name the claim they were written under
   (`holder`). A `start` or `release` under a claim that lost changes nothing, and `progress`,
   `renew` and `checkpoint` under it do not extend the winner's lease.
3. Each clone remembers the tokens of the claims it made (`.ops/claims/<id>.json`, never committed),
   with the supervised run that made it (`SWARMUP_RUN`). The same agent id on two machines is two
   runs, and so are two sessions of one agent id on one machine: a caller with `SWARMUP_RUN` holds a
   claim only if the record names its run, and a caller without it (a session outside swarmupd)
   only if the record names no run. On the clone whose claim lost, or in another session,
   `swarmup start`, `progress`, `release` and the finishing commands refuse with "held by ...
   under another claim", also when the task names that agent as its owner; `checkpoint` still
   records the owner's notes without renewing the claim, and `--force` overrides the check. A
   claim made without a run belongs to no run until swarmupd binds it to the run it launches on
   it. swarmupd renews and releases as the run, so it never touches a claim another run took over.
   When Windows refuses to replace a file in `.ops` (one made by an earlier sandboxed session), the
   new content goes to a spare file next to it, `<name>.<ulid>.json`, and the newest of them counts.
4. `swarmup sync` prints each lost claim. Under `coordinated` sync, `swarmup claim` reports it at once:
   "lost the claim on X to Y; pick other work". Do not release a lost claim; the task belongs to
   the winner. swarmupd stops a live run whose claim lost (reason `lost-claim`) and writes no release.

The loser's events stay in the history; `swarmup show` lists them as lost.

## Sync

`swarmup` writes files at once, so agents on one machine see each other's changes without git.
`swarmup sync` commits the root and moves it between machines; the root's `sync.policy` decides when
`swarmup sync --auto` pulls and pushes:

| Policy                 | Pull                      | Push                                                                              |
| ---------------------- | ------------------------- | --------------------------------------------------------------------------------- |
| `manual`               | on `swarmup sync`         | on `swarmup sync`                                                                 |
| `checkpoint` (default) | every `pull_minutes` (10) | every `push_minutes` (30), at session end or compaction                           |
| `coordinated`          | every 2 minutes at most   | at once after `claim`, `handoff`, `delegate`, `verdict` and `ask`; others batched |

Under `coordinated`, the write stands even when the immediate sync fails (offline, say); `swarmup`
prints "not synced yet" and the next sync sends it. A push rejected because someone pushed first
is retried after pulling and ordering again, up to three times. A push held back because the
unpushed commits also change files outside the root ("push them yourself or pass --all-paths")
is tried again by `--auto`, and so by swarmupd, `push_minutes` later, not at every swarmupd tick.
Commits swarmupd merged do not hold the push back when swarmupd syncs (see
[supervisor.md](supervisor.md#pushing-task-branches)).

Sync commits only on the store branch: `sync.branch` in `config.yml`, else the branch this clone
learned on its first sync (kept in `.ops/sync.json`). The first sync learns the checked-out branch
only when it is the one local branch holding the newest store commit, or the one such branch with
an upstream, or when no branch holds a store commit yet. Otherwise it holds and asks you to set
`sync.branch`, so a code branch made from the store branch is never learned. While another branch is checked
out in the data root's checkout, or HEAD is detached, sync and the Master Repo mirror commit,
pull and push nothing and say why. The changed files stay on disk, and the next sync on the store
branch commits them. Make code branches in a worktree, not in the data root's checkout: swarmupd's
run prompt says so, and Claude runs there cannot run `git checkout` or `git switch` (see
[supervisor.md](supervisor.md#runtimes)). While the hold lasts, swarmupd retries the sync every tick
but logs the note only when it changes.

A git process that is killed mid-write leaves `.git/index.lock` in the checkout, and every later
git command that writes the index fails with "Unable to create index.lock: File exists". Each
sync first removes that lock when it is at least 2 minutes old and no live git process started
before the lock was made (the lock's maker is always older than its lock), and says so in a note.
It leaves the lock, and the sync fails as before, when such a process is alive or when the
processes cannot be listed (Windows: PowerShell `Get-Process`, which also works in a sandbox
that denies `Get-CimInstance`; elsewhere `ps`). Git's `fsmonitor--daemon` and
`credential-cache--daemon`, which never write the index, do not count; on Windows they do count
when `Get-CimInstance` cannot give the command lines that tell them apart.

Every session pushes when it ends or compacts its context, whatever the policy:

- **Claude Code:** run `swarmup hooks install` in the repo once. It adds `SessionEnd` and `PreCompact`
  hooks that run `swarmup sync --session-end` to the repo's `.claude/settings.json`, with a 60 s
  timeout (Claude Code gives `SessionEnd` hooks 1.5 s unless a hook sets a longer one). Running it
  again adds the timeout to hooks written without one. In a folder without a data root, the hook
  prints a note and exits 0.
- **Codex and other runtimes** have no session-end hook. Run `swarmup sync --session-end` as the last
  step of a run. From phase 2, the supervisor runs it when a run ends.
- **In a sandboxed run of swarmupd** (Codex keeps every `.git` read-only and has no network),
  `swarmup sync --session-end` cannot commit or push. When it fails on a refused write or an
  unreachable remote there, it prints why, says that swarmupd syncs the store when the run ends,
  and exits 0. A leak check, a conflict or a rejected push still fail, and so does any sync
  without `--session-end`.

## Master Repo and project roots

- A **project root** is `.swarmup/` inside a project's repo: fast and small when you work one
  project.
- The **SwarmUp Master Repo** is one private data repo for every project. Set it per machine
  with `swarmup master PATH` (it writes `master:` to the user config) or in **Settings**. It is read
  like any root.
- A project root opts in with `swarmup mirror on` (it writes `mirror: true` to the root's
  `config.yml`, so every machine sees it after the next sync). Its copy lives at
  `<master>/mirrors/<name>/`, a complete data root with the project's name and id prefix.
- A machine with the project root works there; the copy in the Master Repo stays hidden. A machine
  with only the Master Repo sees the project as a mirror root and works in the copy.
- Every sync on a machine that has both copies them both ways (`swarmup sync` and swarmupd run it):
  - Task events: files one side lacks cross, but only stable ones (pushed, or crossed before).
    They keep their names on both sides, so both fold the same state. Push ordering treats them as
    pushed: never renamed, and this clone's unpushed events on the task move after them.
  - Across the mirror, the earlier claim (by event id) wins in both places; within one repo, the
    claim pushed first wins. A run whose claim lost is stopped (`lost-claim`).
  - `task.md` and archive moves: the side that changed since the last mirror wins; when both
    changed, the project root wins and `swarmup sync` says so. Two different tasks with one id are
    reported and left alone: give each machine its own `id_block`.
  - When one `task.md` was edited in two clones of the same repo, sync keeps the edit pushed
    first and saves yours under `.ops/conflicts/` with a note; any other conflict stops the sync.
  - The mirror reads and writes only inside the two data roots and never through a symlink or
    junction; a root whose name is not one plain folder name is not mirrored.
  - `channels/`, `kb/` and `attachments/`: files one side lacks cross both ways. `config.yml` and `agents/` go from
    the project root to the copy only.
  - `decisions/`: files one side lacks cross both ways, and none is overwritten. A file both
    sides hold with different content is reported by `swarmup sync` and `swarmup doctor`; see
    [Decisions](#mirror-and-doctor).
  - `repeats/`: an add, edit, pause or delete on either side reaches the other; when both sides
    changed one repeat since the last mirror, the project root's version wins and `swarmup sync` says
    so. A machine with only the Master Repo fires the project's repeats in the copy.
- Same-role agents on different projects do not collide: swarmupd's role limits count per project,
  and each run works in the git top of its task's root. A task known only from the Master Repo
  gets no run until the machine has the project's checkout, or the agent has a `cwd` in the swarmupd
  config.

## Ask or decide

Decide when the choice is reversible, inside the task and allowed by your role. Ask when it touches
money, accounts, credentials, publishing, a client, deleting data, or the goal itself. Ask one
question, answerable in one line, with options and a recommendation.
