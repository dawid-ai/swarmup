import type { ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { freemem, homedir, tmpdir } from 'node:os';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { readdir as readdirAsync, rm as rmAsync, stat as statAsync } from 'node:fs/promises';
import { StringDecoder } from 'node:string_decoder';
import { basename, delimiter, dirname, join, relative, resolve } from 'node:path';
import type {
  AgentDef,
  CriteriaResults,
  DefinitionSet,
  DefsRefSnapshot,
  ExperimentPick,
  JudgeArtifact,
  Criterion,
  OpsEvent,
  Priority,
  Root,
  Route,
  SwarmExperiment,
  TaskView,
  UserConfig,
} from '@swarmup/core';
import type { PublishTarget, SyncResult } from '@swarmup/core';
import type { TaskArtifact } from './artifact-api.js';
import { NoArtifact, readArtifact } from './artifact-api.js';
import type { PublishOptions, PublishOutcome, TaskPreview } from './publish.js';
import { editsOfPublish, publishWithAdapter, taskAdapter, taskPreview } from './publish.js';
import {
  actorSlug,
  agentRuntimeValues,
  agentText,
  ALWAYS_FROZEN_KEYS,
  assertActor,
  checkDefsRef,
  loadDefinitions,
  loadDefinitionsAtRef,
  pickExperiment,
  SCRATCH_WRITER_ROLES,
  TRIGGER_ACTOR,
  untrustedTriggersText,
  VARIANTS_DIR,
  canClaimType,
  editUserConfig,
  formatMinutes,
  OpsError,
  parseDuration,
  redactSecrets,
  parseTokens,
  isHuman,
  isWildcard,
  needsHumanReview,
  ownerMatches,
  readUserConfig,
  roleInactive,
  roleOf,
  runtimeOf,
  mirrorPartners,
  presenceSlug,
  projectRefs,
  findRootUp,
  rootNameOf,
  ROOTS_ONLY_ENV,
  shortHash,
  QUESTION_TYPE,
  MILESTONE_TYPE,
  PLAN_CHECKER,
  READ_ONLY_CAN_CLAIM,
  takesGroupWork,
  taskRefs,
  writePresence,
  syncAllAsync,
  syncDue,
  storeBranch,
  ulid,
  ulidTimePrefix,
  userConfigPath,
  Workspace,
  execOffThread,
  OPEN_STATUSES,
  MERGE_ACTOR,
  workspaceTypes,
  publishTarget,
} from '@swarmup/core';
import { Checkout, leftoverBranch } from './checkout.js';
import type { DefsRoot, DefsView } from './defs-state.js';
import type { DefsChecks } from './defs-config.js';
import { DefsState, keepRefVariants, readDefsAtRefAsync } from './defs-state.js';
import { StateDb } from './state-db.js';
import { logOrientation } from './orientation.js';
import { ScoreKeeper } from './score-keeper.js';
import type { BenchHost } from './bench-runs.js';
import { BenchRuns } from './bench-runs.js';
import type { ImproveState } from './improve.js';
import { Improver } from './improve.js';
import type { ScoreResult, ScorerSetting } from './scores.js';
import { runRubricScorers } from './rubric-scorers.js';
import { scorerSettings } from './scores.js';
import type { DueTrigger } from './triggers.js';
import { dueTriggers, TRIGGERS_STATE } from './triggers.js';
import { Merger } from './merger.js';
import type { MergeAttempt, MergeCount, RunRow } from './state-db.js';
import { isMergeConflictBack, resolutionNote } from './merge-conflict.js';
import type { GitDirs } from './checkout.js';
import type { MergeConfig, OpsdConfig, ScheduleConfig } from './config.js';
import type { CommandWatch, MergeGitTimeout, MergeSource, OpsdSelf } from './merge.js';
import { CommandRunner, insideDir, MergeRepo } from './merge.js';
import { checkCommand } from './merge-checks.js';
import type { NotifyItem } from './notify.js';
import { BranchPusher, gitError } from './push.js';
import { ELECTRON_DIST_ENV, shareElectronDist, withElectronDist } from './electron-dist.js';
import { dropEnv, runEnv } from './runenv.js';
import { deleteEnvVars, envPairs, OLD_ENV_PREFIX, ROOTS_ONLY_NAME } from '@swarmup/core';
import { Notifier } from './notify.js';
import { DEFAULT_MERGE_BATCH, opsdConfig, roleLimits, stateDir } from './config.js';
import type { ProviderUsage, UsageState } from './quota.js';
import {
  claudeUsage,
  clock,
  codexHome,
  codexUsage,
  findRollout,
  lastCodexLimits,
  mergeUsage,
  modelWindows,
  pauseReport,
  usageHold,
  usagePause,
} from './quota.js';
import type { Launch, Spawned } from './proc.js';
import {
  isAlive,
  killTree,
  processStart,
  processStartSync,
  resolveCommand,
  RUNS_OUTLIVE_OPSD,
  spawnHidden,
} from './proc.js';
import type { KillResult, ProcEntry, ProcInfo, ProcLedger, ProcLister, ProcView } from './procs.js';
import { applyKills, startMs, survivors, systemLister, track, viewLedger } from './procs.js';
import type { Leftovers, RunDefs, RunRecord } from './runs.js';
import { RunStore } from './runs.js';
import type { RunArtifact, RunArtifactManifest, RunArtifactView } from './run-artifacts.js';
import {
  ARTIFACTS_FOLDER,
  artifactBriefs,
  keepRunArtifacts,
  pruneRunArtifacts,
  artifactView,
  judgeArtifactsOf,
  readManifest,
  readRunArtifact,
  runReviewArtifacts,
} from './run-artifacts.js';
import type { RunFailure } from './stuck.js';
import {
  changesRounds,
  failureKey,
  failureNote,
  roundNote,
  runFailure,
  stuckNote,
  unfinishedRuns,
} from './stuck.js';
import { Chat } from './chat.js';
import type {
  ChatInvocation,
  MilestoneCheckPrompt,
  PlanCheckTask,
  QuestionPrompt,
} from './runtimes.js';
import {
  CODEX_GIT_DIRS,
  invocation,
  ownModel,
  planCheckPrompt,
  runPrompt,
  withStoreCheckoutRule,
} from './runtimes.js';
import type { ReviewChecks } from './review-checks.js';
import type { BriefRefresh, RunContext } from './run-context.js';
import { briefsToRefresh, runContext } from './run-context.js';
import type { Invocation, ReviewArtifactsPrompt } from './runtimes.js';
import { resumeDecision, resumeInvocation, resumePrompt } from './resume.js';
import { prepareMcpRun } from './mcp-api.js';
import { needsReviewChecks, reviewChecksLog, reviewChecksNote } from './review-checks.js';
import { UsageMeter } from './usage.js';
import type { InstallResult, TaskWorktree, WorktreeEntry } from './worktree.js';
import {
  clearStaleIndexLock,
  deleteWorktree,
  installWorktreeSync,
  isLink,
  MAKING_LOCK,
  makeTaskWorktree,
  makeTaskWorktreeSync,
  parseWorktreeList,
  taskBranch,
  taskIdOfWorktree,
  taskWorktreePath,
  worktreeAt,
  worktreeBranch,
  WORKTREE_INSTALL_TIMEOUT_MS,
  worktreeInstallCommand,
} from './worktree.js';
import { repairRoot, type SandboxLister, staleTempFiles } from './store-repair.js';
import { gitAsync } from './git.js';
import { gitIn, NoDiff, reviewRange, taskDiff } from './diff.js';
import { readTestChanges, testChangesNote } from './test-changes.js';
import { readReleases, RELEASES_TTL_MS, type ReleaseSnapshot, releasesNote } from './releases.js';
import type { JudgeRunner } from './judge.js';
import type { TaskDiff } from './diff.js';
import type { SignInAnswer } from './signin.js';
import { taskMapPrompt } from './map-prompt.js';
import { msysTmpDir } from './msys-tmp.js';
import { runSignInCheck, SIGN_IN_CHECK_TIMEOUT_MS, SIGN_IN_CHECKS, signInSteps } from './signin.js';

/** Most referenced tasks a question's prompt lists; the agent reads more with `swarmup show`. */
const QUESTION_REFS = 20;

/** Most learn notes a task run's prompt lists; the agent finds more with `swarmup kb`. */
const TASK_NOTES = 3;

/**
 * What a question run's prompt carries (AO-0063): who asked, the question, and each task and
 * project the text references, so the agent starts with the context the asker pointed at.
 * References that resolve to no task are left out; the question text still has them.
 */
export function questionPrompt(ws: Workspace, ref: string, v: TaskView): QuestionPrompt {
  const shown = ws.showEvents(ref);
  const body = shown.body.trim();
  // Earlier rounds (AO-0134): each answer (`done`) and each reply the asker reopened it with.
  const rounds: QuestionPrompt['rounds'] = [];
  for (const e of shown.events) {
    const said = e.body.trim();
    if (!said) continue;
    if (e.type === 'done') rounds.push({ from: e.actor, kind: 'answer', text: said });
    else if (e.type === 'reopen') rounds.push({ from: e.actor, kind: 'reply', text: said });
  }
  const text = [
    v.meta.title,
    body,
    ...rounds.filter((r) => r.kind === 'reply').map((r) => r.text),
  ].join('\n');
  const tasks: QuestionPrompt['tasks'] = [];
  for (const r of taskRefs(text)) {
    if (tasks.length >= QUESTION_REFS) break;
    try {
      const t = ws.view(r);
      if (t.root === v.root && t.meta.id === v.meta.id) continue;
      tasks.push({ ref: r, status: t.status, title: t.meta.title });
    } catch {
      // Not a task this workspace can see: the question text keeps the reference.
    }
  }
  return {
    from: v.meta.created_by,
    title: v.meta.title,
    body,
    tasks,
    projects: projectRefs(text),
    ...(rounds.length > 0 ? { rounds } : {}),
  };
}

/**
 * What the check run of a milestone carries in its prompt (AO-0110, "Closing"), or undefined for
 * a task that is not a milestone in its check: a milestone belongs to the checker from its first
 * approved plan on, and swarmupd starts a run on it when its plan tasks are closed and merged.
 * The failed checks come from the milestone's own events, so the run knows whether a failure
 * adds fix tasks or asks.
 */
export function milestoneCheckPrompt(
  ws: Workspace,
  ref: string,
  v: TaskView,
): MilestoneCheckPrompt | undefined {
  if (v.meta.type !== MILESTONE_TYPE || !v.plan?.approval || v.owner !== PLAN_CHECKER) {
    return undefined;
  }
  const report = ws.planShow(ref);
  return {
    ...(report.doneWhen ? { doneWhen: report.doneWhen } : {}),
    failed: report.failedChecks,
    fixRounds: report.fixRounds,
    parked: report.items.flatMap((r) =>
      r.status === 'parked' && r.task ? [{ key: r.key, task: r.task }] : [],
    ),
  };
}

/** Why nothing starts while swarmupd is paused. */
export const PAUSED =
  'swarmupd is paused: resume it in Settings, from the tray icon or with `swarmup daemon resume`';

/** Why no run starts on a provider the config does not list, such as one removed in Settings. */
/** The artifacts and commit of a task's latest review request, for the review prompt (W8). */
export function reviewArtifactsOf(ws: Workspace, ref: string): ReviewArtifactsPrompt | undefined {
  const review = [...ws.showEvents(ref).events].reverse().find((e) => e.type === 'review');
  if (!review?.artifacts?.length) return undefined;
  return { ...(review.commit ? { commit: review.commit } : {}), items: review.artifacts };
}

/**
 * The folders of a task store that no run may edit: role files and variants (W6), which change
 * only through `swarmup defs propose`, and rubrics, workflows, triggers and scorers (W8, W5), the
 * yardsticks a run is judged by and what starts runs.
 */
export const RUN_DENIED_STORE_DIRS = [
  'agents',
  VARIANTS_DIR,
  'rubrics',
  'workflows',
  'triggers',
  'scorers',
];

/** The folders under the store `dir` that a run may not edit. */
export function runDeniedDirs(dir: string): string[] {
  return RUN_DENIED_STORE_DIRS.map((d) => join(dir, d));
}

export function noProvider(provider: string): string {
  return `no provider '${provider}' in Settings > Providers: add it back, or hand the work to an agent of another provider`;
}

/** Why a stop that keeps runs is refused where runs end with swarmupd. */
export function liveRunsEndMessage(live: number): string {
  const runs = live === 1 ? '1 live run' : `${live} live runs`;
  return `${runs} would end with swarmupd on this system: stop with --kill-runs to end them, or pause new runs and stop after they finish`;
}

export interface SupervisorOptions {
  env?: NodeJS.ProcessEnv;
  /** Folder the roots are discovered from. */
  cwd?: string;
  user?: UserConfig;
  config?: OpsdConfig;
  stateDir?: string;
  now?: () => number;
  /** Lists the machine's processes for the run ledgers; defaults to the system lister. */
  procs?: ProcLister;
  /** Free memory in bytes; defaults to the OS figure. */
  freeMem?: () => number;
  /** The build swarmupd runs, for machine presence. */
  build?: string;
  version?: string;
  /** Whether runs outlive this swarmupd; defaults to the platform's `RUNS_OUTLIVE_OPSD`. */
  runsOutlive?: boolean;
  /**
   * Where swarmupd's own code is and how to read its build stamp now, for the notice after a merge
   * changes that code (AO-0156). Without it, the notice cannot tell what makes the change live.
   */
  self?: OpsdSelf;
  /**
   * How long one git command of a merge may take, or a function of its arguments that says it;
   * defaults to `MERGE_GIT_TIMEOUT_MS`.
   */
  mergeGitTimeoutMs?: MergeGitTimeout;
  /**
   * Lists what a Codex sandbox user owns in the task stores, for the store repair (AO-0287).
   * Without it swarmupd repairs nothing; `startDaemon` passes `listSandboxOwned`.
   */
  sandboxOwned?: SandboxLister;
  /** Reads the releases and tags of a code checkout (AO-0350); defaults to `readReleases`. */
  readReleases?: (top: string) => Promise<ReleaseSnapshot>;
  /** Runs the LLM judge's process (`judge.ts`); defaults to `defaultJudgeRunner`. Tests replace it. */
  judgeRunner?: JudgeRunner;
}

/** Kill rounds for what an ended run left behind before swarmupd gives up and warns. */
const REAP_ROUNDS = 3;
/** How long an ended run waits for its killed helpers to end before its wrap-up goes on. */
const HELPER_END_MS = 30_000;
/** How far back the startup sweep looks for ended runs with processes left. */
const SWEEP_DAYS = 7;
/** Reads of an adopted run's creation time, after one at adoption failed, and the wait between. */
const ADOPT_RECHECKS = 5;
const ADOPT_RECHECK_MS = 10_000;

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** `sleep` that ends early, without leaving a timer behind, when `signal` aborts. */
function sleepUnless(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((r) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      r();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

/** The actor swarmupd writes merge events, send-backs and notes as. */
export { MERGE_ACTOR };
/** Who tells the human that a checkout's changes hold writing runs (AO-0137), and where. */
export const DIRTY_ACTOR = 'opsd:checkout';
/** Who gives ownerless work a role group as its owner (AO-0140). */
export const ROUTE_ACTOR = 'opsd:router';
/** Who finishes a plan application that a crash left incomplete (AO-0110). */
export const PLAN_ACTOR = 'opsd:plan';
/** Who files the finding on a task whose runs keep ending without finishing. */
export const WATCH_ACTOR = 'opsd:watch';
export const DIRTY_CHANNEL = 'general';
/** Who tells the human that a runtime's runs keep failing at once, such as on a sign-in (AO-0150). */
export const RUNTIME_ACTOR = 'opsd:runtime';
/** A run that ends with an error this soon after it started counts as a failed start. */
export const FAST_FAIL_MS = 10_000;
/** Minutes before the next run of a runtime after 1, 2 and 3 failed starts in a row. */
export const BACKOFF_MINUTES = [1, 5, 15] as const;
/**
 * After this many failed starts in a row, swarmupd tells the human once and starts a run of that
 * runtime only once an hour, until a run works again.
 */
export const BACKOFF_STOP = BACKOFF_MINUTES.length + 1;
export const BACKOFF_STOPPED_MINUTES = 60;

/** Failed starts in a row of one runtime, and when its next run may start. */
interface RuntimeBackoff {
  failures: number;
  until: number;
  /** The human was told this runtime stopped. */
  told: boolean;
}

/** Minutes between sign-in checks of a signed-out provider (AO-0154). */
export const SIGN_IN_CHECK_MINUTES = 3;
/** Without a sign-in check swarmupd can use, a signed-out provider gets one run this often. */
export const SIGNED_OUT_TRY_MINUTES = 60;
/**
 * A run that cannot sign in this soon after a sign-in check said "signed in" makes swarmupd stop
 * trusting that check: it may only look for stored credentials, not whether they still work.
 */
const CHECK_DOUBT_MS = 30 * 60_000;
/** After failing to make a task worktree, swarmupd tries again this much later (AO-0168). */
const WORKTREE_RETRY_MS = 10 * 60_000;
/** A checkout no run was planned or launched in for this long is no longer read each tick. */
const WANTED_CHECKOUT_MS = 10 * 60_000;
/** How often swarmupd reclaims closed tasks' worktrees and old scratch folders (AO-0230). */
export const HOUSEKEEPING_MS = 10 * 60_000;
/** The actor swarmupd notes a reclaimed worktree on its task as. */
export const WORKTREE_ACTOR = 'opsd:worktree';
/** The file in the state folder that keeps each reclaimed worktree's branch, by task ref. */
const RECLAIMED_FILE = 'reclaimed-worktrees.json';

/** What swarmupd kept of a task worktree it removed: where its work is. */
interface ReclaimedWorktree {
  path: string;
  branch: string;
  head: string;
  at: string;
  /** The checks passed and the folder is being deleted; the next sweep finishes it. */
  removing?: boolean;
}
/** A closed task's worktree that the last housekeeping sweep left in place, and why (AO-0298). */
export interface KeptWorktree {
  /** The task, as `root/ID`. */
  task: string;
  path: string;
  reason: string;
}
/** The file in the state folder that keeps each provider's `SignInState`. */
export const SIGN_IN_FILE = 'signin.json';

/** Per provider that cannot run now, when swarmupd first saw it (AO-0341). */
export const HOLDS_FILE = 'holds.json';

/** `1 review`, `4 reviews`. */
function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/** What `holds.json` keeps per provider that cannot run now (AO-0341). */
export interface ProviderHoldState {
  since: number;
  /** The person got the Inbox note for this spell. */
  told?: boolean;
}

/** Why a provider cannot run now: paused for usage, or signed out (AO-0341). */
export interface ProviderHold {
  text: string;
  /** When the pause ends; unset while signed out. */
  until?: number;
  signedOut: boolean;
}

/** A provider swarmupd saw signed out (AO-0154). */
export interface SignedOut {
  /** When swarmupd saw it, in ms. */
  since: number;
  /** The run that could not sign in; none when a sign-in check found it. */
  run?: string;
  /** That run's task, as `root/id`. */
  task?: string;
  /** The human was told. */
  told: boolean;
  /**
   * No sign-in check can tell: none is set, its answer cannot be read, or it said "signed in"
   * while runs still could not sign in. swarmupd then starts one run an hour instead.
   */
  no_check?: boolean;
  /** When the next sign-in check, or with `no_check` the next run, is due, in ms. */
  next: number;
}

/** What `signin.json` in the state folder keeps per provider. */
export interface SignInState {
  /** Set while the provider is signed out. */
  out?: SignedOut;
  /** How the last signed-out spell ended, and whether the human was told of it. */
  cleared?: { at: number; by: 'check' | 'run' | 'resume'; told: boolean };
  /** The provider's sign-in check said "signed in" while runs still could not sign in. */
  check_unreliable?: boolean;
}

/**
 * The owner the approved plan gives a plan task (AO-0110), or null for a task without a plan
 * item. The milestone is read from the task's root, not from the open tasks: a closed or
 * archived milestone still binds its plan tasks, and the handoff's own check reads it there.
 */
function planOwnerOf(v: TaskView, roots: readonly Root[]): string | null {
  const marker = v.meta.plan_item;
  if (!marker) return null;
  const at = marker.indexOf('#');
  const milestone = marker.slice(0, at);
  const key = marker.slice(at + 1);
  const root = roots.find((r) => r.name === v.root);
  if (!root?.hasTask(milestone)) return null;
  return root.foldTask(milestone).plan?.items.find((i) => i.key === key)?.owner ?? null;
}

/** A signed-out provider as `GET /api/usage`, `swarmup usage` and the app's banner show it. */
export interface SignedOutView {
  since: string;
  run?: string;
  task?: string;
  /** How to sign in again, such as "run `codex login`". */
  steps: string;
  /** swarmupd checks the sign-in with the CLI's status command; false: one run an hour tries it. */
  check: boolean;
  /** When the next check or try is due. */
  next: string;
}

/** One provider in `usageReport`. */
export type ProviderReport = ProviderUsage & {
  paused: string | null;
  /** The model of each window that applies to one model only (AO-0342). */
  window_models?: Record<string, string>;
  /** The windows of the provider's main quota, the only ones `pause_at` applies to. */
  main_windows?: string[];
  /** Per model, why its runs wait while runs of other models go on. */
  model_paused?: Record<string, string>;
  live: number;
  signed_out?: SignedOutView;
};

export function signedOutView(provider: string, out: SignedOut): SignedOutView {
  return {
    since: new Date(out.since).toISOString(),
    ...(out.run ? { run: out.run } : {}),
    ...(out.task ? { task: out.task } : {}),
    steps: signInSteps(provider),
    check: !out.no_check,
    next: new Date(out.next).toISOString(),
  };
}

/** Why work of a signed-out provider waits, for `swarmup waits`, `swarmup usage` and the app. */
export function signedOutText(provider: string, out: SignedOut, now = Date.now()): string {
  const next = !out.no_check
    ? `swarmupd checks every ${SIGN_IN_CHECK_MINUTES} min and starts its runs once it is signed in`
    : out.next > now
      ? `swarmupd starts one ${provider} run to try the sign-in at ${clock(out.next)}`
      : `swarmupd starts one ${provider} run to try the sign-in once none is live`;
  return (
    `${provider} is signed out since ${clock(out.since)}: ${signInSteps(provider)}; ${next}, ` +
    'or resume it in the app or with `swarmup daemon resume`'
  );
}

/** Rebase, check and fast-forward rounds before a merge gives up on a base that keeps moving. */
export const MERGE_ATTEMPTS = 5;
/** How many times in a row a merge may fail to read the task's worktrees before the human hears. */
export const MERGE_LOOKS = 3;
/** Pause between those rounds. */
export const MERGE_RETRY_MS = 2_000;
/** How long the task store sync may push a merged commit as approved (AO-0193). */
const APPROVED_DAYS = 30;
/** How often a merge that holds its checkout looks whether the writing run there has ended. */
export const MERGE_HOLD_POLL_MS = 1_000;
/** How many review requests' check results swarmupd keeps in memory. */
const REVIEW_CHECKS_KEPT = 50;

/** One approved task to merge, and where. */
export interface MergeJob {
  cfg: MergeConfig;
  /** The checkout the base is built in. */
  top: string;
  src: MergeSource;
  /** The work as the review names it, such as `abc1234 on branch claude/x`. */
  what: string;
  /** Who gets the task back when the merge fails. */
  author: string;
  /** The root's human, who gets notes on merges swarmupd cannot do. */
  human?: string;
  root: string;
  /** The task store that owns the approved task and may hold store-only work. */
  store: string;
  /** The text of the review request the approval answers. */
  review: string;
  /**
   * Whether that request names `<commit> on branch <name>`, in its source fields (AO-0384) or its
   * text: then the merge takes what it names, and no other commit of its text is looked for.
   */
  named: boolean;
}

/** One task of a batch merge (AO-0381). */
export interface BatchItem {
  ref: string;
  /** The job as planned, for a merge of the task alone, which reads its worktree again. */
  planned: MergeJob;
  /** The job with what a run left uncommitted taken in, if anything. */
  job: MergeJob;
  /** The commit to rebase: the one the review names, or the commit of what a run left. */
  approved: string;
}

/**
 * A base swarmupd moved forward whose build has not run to its end, kept in `merge-builds.json` so the
 * next swarmupd runs it when this one stops during the build.
 */
export interface PendingBuild {
  ref: string;
  root: string;
  /** The checkout the base is built in. */
  top: string;
  base: string;
  branch?: string;
  /** The commit the base moved to. */
  commit: string;
  what: string;
  author: string;
  human?: string;
  /** The merge event's text before the build's result; null once the merge event is written. */
  text: string | null;
  /** Files of swarmupd's own code the merge changed, in the engine repo; the human hears of them. */
  opsdCode?: string[];
  /**
   * The directories, relative to `top`, whose lockfile the merge changed (`lockfileDirs`): the
   * build installs dependencies in each first (AO-0185). `true`, saved by an earlier swarmupd, means
   * the checkout itself.
   */
  install?: string[] | true;
  /** The results of the task's `command` and `check` criteria, for the merge event. */
  criteria?: CriteriaResults;
}

/** A merged task branch whose remote branch swarmupd deletes once the remote's base has the merge. */
interface PendingDelete {
  /** The repo's checkout, as branch pushing knows it. */
  top: string;
  branch: string;
  /** The commit the reviewer approved; the remote branch is deleted only up to it. */
  approved: string;
  base: string;
  /** The commit the base moved to with the merge. */
  commit: string;
  /** The task, for the log. */
  ref: string;
  /**
   * The remote's base tip when a round last found it without `commit`. Rounds skip the check
   * until that tip moves, so pending deletes cost no git call per round (AO-0164).
   */
  remote_tip?: string;
}

/** Commits swarmupd merged into one base of one repo, which the task store sync may push. */
interface ApprovedScope {
  /** The repo's top folder, as merging knows it. */
  top: string;
  base: string;
  /** Per {@link patchKey}, when swarmupd approved it (ISO time). */
  keys: Record<string, string>;
}

/** `approved.json` in the state folder (AO-0193). */
interface ApprovedState {
  scopes: ApprovedScope[];
}

/** What branch pushing keeps between rounds, per repo checkout. */
interface BranchState {
  /** Per repo and branch, the `<tip> <remote tip>` a round left alone. */
  seen: Record<string, Record<string, string>>;
  /** Per repo and branch, the approved commit swarmupd merged. */
  merged: Record<string, Record<string, string>>;
  deletes: PendingDelete[];
}

export interface LaunchRequest {
  agent: string;
  task?: string;
  /** The whole prompt; defaults to the standard prompt for the agent and task. */
  prompt?: string;
  /** Instructions, such as a schedule's prompt, that the standard prompt carries with its rules. */
  extra?: string;
  cwd?: string;
  /** Time budget such as `2h`; defaults to the delegation, the agent config, then swarmupd's. */
  budget?: string;
  /** Token budget such as `400k`; defaults to the delegation's. */
  tokens?: string;
  schedule?: string;
  /** The run is a plan check (AO-0109); `extra` carries the plans and the decisions. */
  planCheck?: boolean;
  /** Review `task` (it waits for this agent's verdict) instead of claiming it. */
  review?: boolean;
  /**
   * Start a helper of this live run (`swarmup spawn`): it works under the parent's claim, on the
   * parent's task and in its folder, and stops when the parent ends.
   */
  parent?: string;
  /** A turn of the desktop chat: the Claude session it starts or resumes. */
  chat?: ChatInvocation;
  /**
   * Run with variant `variants/<name>/` of the task's store (W5): swarmupd writes the resolved
   * role file into the run's scratch folder and points the prompt at it.
   */
  variant?: string;
  /**
   * Run with the task store's definitions as git ref `defsRef` had them (W5 phase 5), read with
   * `git show` into a snapshot and never checked out; the role file goes in the scratch folder as
   * a variant's does. {@link Supervisor.launchFresh} reads the snapshot into `defsSnapshot`.
   */
  defsRef?: string;
  defsSnapshot?: DefsRefSnapshot & { root: string };
}

interface LiveRun {
  record: RunRecord;
  /** Missing for runs adopted from an earlier swarmupd: no exit event, only liveness. */
  child?: ChildProcess;
  meter: UsageMeter;
  offset: number;
  /** Keeps a UTF-8 character split across two reads whole. */
  decoder: StringDecoder;
  killReason?: string;
  /** Windows: the launcher, until swarmupd has recorded its PID and sent it the command. */
  launch?: Launch;
  /** Rate limit events already taken into the usage state. */
  rateLimitsRead?: number;
  /** Codex: the run's session file, once found. */
  rollout?: string;
  /** Usage-limit errors already taken into the usage state. */
  limitHitsRead?: number;
}

interface WakeState {
  keys: string[];
  at: number;
}

/** `plan-check.json`: when the last plan check started, and the newest event it covered. */
interface PlanCheckState {
  at: number;
  last: string;
}

/** The most plans one plan check reads; the rest wait for the next one. */
const PLAN_CHECK_MAX = 40;

/** A checkout's state as opsd read it; `head` is undefined until something needs it. */
interface KnownCheckout {
  changes: string[] | Error;
  head?: string | null;
  /** The checkout's git dirs as git named them; undefined until something needs them. */
  gitDirs?: GitDirs | null;
}

/** A writing run that cannot start because its checkout has changes (AO-0137). */
interface DirtyHold {
  agent: string;
  /** The task the run would work on, if any. */
  task?: string;
  /** The first changed file, and how many there are. */
  file: string;
  count: number;
}

/** `dirty-checkouts.json`: the checkouts the human was told about, until each is clean again. */
type DirtyNotices = Record<string, { file: string; at: string }>;

/** A non-review inbox item of an agent: its key, and the task it is about. */
interface InboxKey {
  key: string;
  root: string;
  id: string;
}

type WakeKind = 'review' | 'inbox' | 'task';

/** What a limit check counts: a live run, or one the wake plan has started on paper. */
type PlannedRun = Pick<
  RunRecord,
  'agent' | 'project' | 'root' | 'task' | 'parent' | 'question' | 'inbox' | 'chat'
> & {
  cwd?: string;
};

interface PlanStep {
  c: WakeCandidate;
  /** The agent that starts it, or null when it waits. */
  agent: string | null;
  reason: string;
}

interface WakeCandidate {
  kind: WakeKind;
  /** Review and task candidates: the task. */
  ref?: string;
  root?: string;
  id?: string;
  project: string;
  title: string;
  priority: Priority;
  created: string;
  /** Inbox candidates: the inbox keys to record once a run of the agent started. */
  keys?: string[];
  /** Task candidates: the work resumes after an answer or a change request. */
  resume?: boolean;
  /**
   * Task candidates: approved work came back because its merge conflicts with the base. Its run
   * starts first and past the project's run limit and review backlog: it finishes approved work.
   */
  conflict?: boolean;
  /** The task's owner: one agent, a wildcard, or null for anyone. */
  owner?: string | null;
  /** The reviewer the task expects (a delegation, else its plan item); its provider never takes the task. */
  avoid?: string;
  /** Task candidates: a question to the agent, which role limits do not hold (AO-0063). */
  question?: boolean;
  /** Task candidates: the task type, checked against each agent's `can_claim` (AO-0126). */
  type?: string;
  /** Review runs: the request's `task:event` key, so each request gets one run. */
  key?: string;
  /** Task candidates: the session outside swarmupd that worked on it last, while it may go on. */
  outside?: OutsideSession;
  /** Agents that may take it, best first. */
  agents: string[];
}

/** A session of an agent with no `SWARMUP_RUN` that wrote on a task under its own claim. */
export interface OutsideSession {
  agent: string;
  /** When it last wrote an event on the task, in ms. */
  at: number;
}

/** Events swarmupd writes as the agent, which say nothing about a session of the agent. */
const SUPERVISOR_EVENTS = new Set(['run-start', 'run-end', 'renew']);
/** Events with which anyone sends a task to an owner: what a session did before counts no more. */
const ROUTING_EVENTS = new Set(['handoff', 'delegate', 'assign']);
/** Events with which a session gives its task away or closes it: it works on it no more. */
const GIVES_UP_EVENTS = new Set([...ROUTING_EVENTS, 'release', 'done', 'park']);

/**
 * The session outside swarmupd that worked on a claimable task last, or null. The task's newest
 * claim is one this clone made with no run (`record`, from `.ops/claims`; swarmupd binds a claim
 * to the run it launches, and a run's own claim names it), that agent's newest event since does
 * not give the task away, and nobody routed the task after it. Such a session often works on
 * without a claim, say after a change request, and a run started beside it writes in the same
 * worktree (AO-0236).
 */
export function outsideSession(
  events: OpsEvent[],
  record: { token?: string; run?: string },
): OutsideSession | null {
  if (!record.token || record.run) return null;
  const claimAt = events.findLastIndex((e) => e.type === 'claim');
  const claim = events[claimAt];
  if (!claim || claim.token !== record.token) return null;
  const last = events
    .slice(claimAt)
    .findLast((e) =>
      e.actor === claim.actor ? !SUPERVISOR_EVENTS.has(e.type) : ROUTING_EVENTS.has(e.type),
    );
  if (!last || GIVES_UP_EVENTS.has(last.type)) return null;
  return { agent: claim.actor, at: Date.parse(last.at) };
}

/** A task waking agents could take, and why no run has started on it. */
export interface WaitItem {
  /** `review`, `inbox` (new items an agent was not started for) or `task` (a claim). */
  kind: 'review' | 'inbox' | 'task';
  /** The task, for reviews and claims. */
  task?: string;
  title: string;
  project: string;
  review: boolean;
  /** Agents that may take it, best first. */
  agents: string[];
  reason: string;
  /** Set when the merge under way holds the checkout this work would start in (AO-0161). */
  merge?: true;
  /** The provider that cannot run and is all this work waits for; see `WaitStall` (AO-0341). */
  stall?: string;
}

/** A provider that cannot run and the work it leaves waiting, as one line (AO-0341). */
export interface WaitStall {
  provider: string;
  /** Reviews that wait, as task ids. */
  reviews: string[];
  /** Tasks that wait, as task ids. */
  tasks: string[];
  text: string;
}

/** What the merge under way does now (AO-0161). */
export type MergeStep = 'rebase' | 'checks' | 'waiting' | 'build';

/** The merge under way, as `GET /api/waits`, `swarmup runs` and the app show it (AO-0161). */
export interface MergeStatus {
  /** The task, as `root/id`. */
  task: string;
  /** What is merged, such as `3f2a9c1 on branch ao-0012-login-retry`. */
  what: string;
  base: string;
  /** The checkout the base is built in. */
  top: string;
  /**
   * `rebase` onto the base, `checks` in swarmupd's worktree, `waiting` for the writing run in the
   * checkout to end, or `build` of the base moved forward.
   */
  step: MergeStep;
  /** Whether the checkout takes no new writing run now. */
  holds: boolean;
  started_at: string;
  /** The check or build command running now. */
  command?: { text: string; index: number; count: number; started_at: string };
  /** How long each check or build command may run. */
  timeout_minutes: number;
}

/** A deferred launch's task worktree is being made; `made` settles once it is there or failed. */
class WorktreePending extends Error {
  constructor(readonly made: Promise<void>) {
    super('swarmupd is making the task worktree');
  }
}

/**
 * Events: `run` (a run started, changed or ended), `warn` (message), `merge` (a line on the
 * merge under way), `tick`, `sync`, `branches` (a round of pushing task branches: repo, remote,
 * pushed, held).
 */
export class Supervisor extends EventEmitter {
  /** The effective config: {@link machineCfg} with the roots' git definitions under it (W5). */
  private cfg: OpsdConfig;
  /** The user config's swarmupd section with defaults, before git definitions merge in. */
  private machineCfg: OpsdConfig;
  /** The roots' definitions (`swarm.yaml`, agent files) and their store commits. */
  private readonly defsState: DefsState;
  readonly store: RunStore;
  private readonly env: NodeJS.ProcessEnv;
  private readonly cwd: string;
  /** @internal Used by the Merger. */
  readonly build?: string;
  /** @internal Used by the Merger. */
  readonly version?: string;
  /** @internal Used by the Merger. */
  readonly self?: OpsdSelf;
  /** @internal Used by the Merger. */
  readonly mergeGitTimeoutMs?: MergeGitTimeout;
  /** Runs the LLM judge's process, when a test replaced it. */
  readonly judgeRunner?: JudgeRunner;
  /** swarmupd's own state on this PC, for every project: `state.db` in the state folder. */
  readonly state: StateDb | null;
  /** The merge pipeline: approved work into its base (see merger.ts). */
  readonly merger: Merger;
  /** The scores of tasks, runs and agents, kept in `state.db` (see scores.ts). */
  readonly scores: ScoreKeeper;
  /** Benchmark runs under the state folder, and runs it starts (W7). */
  readonly bench: BenchRuns;
  /** The self-improvement loop: improvement tasks and the benchmark gate (W6). */
  readonly improver: Improver;
  /** When the tick last ran the improvement loop (ms). */
  private improveAt = 0;
  private rubricAt = 0;
  private rubricBusy: Promise<number> | null = null;
  /** When the tick last asked for a scores refresh (ms); the first comes a minute after start. */
  private scoresAt: number;
  /** The shared Electron folders this swarmupd has logged the use of (AO-0306). */
  private readonly electronDists = new Set<string>();
  /** @internal Used by the Merger. */
  user: UserConfig;
  /** @internal Used by the Merger. */
  readonly now: () => number;
  private readonly live = new Map<string, LiveRun>();
  /** Runs whose process ended and whose wrap-up (`wrapUp`) has not finished. */
  private readonly ending = new Map<string, RunRecord>();
  /** Who waits for a run to end and finish its wrap-up. */
  private readonly endWaiters = new Map<string, Array<() => void>>();
  private readonly gitTops = new Map<string, string>();
  /** What opsd last read of each checkout top: its changes and HEAD (AO-0215). */
  private readonly checkoutStates = new Map<string, KnownCheckout>();
  /**
   * During a tick's schedules, wake and dirty notices: each wanted checkout's state, read off
   * the event loop at the tick's start. Launches use it, so they run no git (AO-0215).
   */
  private tickStates: Map<string, KnownCheckout> | null = null;
  /** Checkout tops runs were planned or launched in, and when last; each tick reads these. */
  private readonly wantedTops = new Map<string, number>();
  /** While `waits` plans: a state read earlier counts, since that plan starts nothing. */
  private staleStatesOk = false;
  /**
   * The last `waits` answer, the state it was planned from and when (AO-0166): planning takes
   * ~220 ms on a large store, and the app asks for it at every refresh.
   */
  private waitsMemo: { sig: string; at: number; items: WaitItem[] } | null = null;
  /** Counts finished ticks: a tick starts runs and routes work, so each one plans `waits` anew. */
  private ticks = 0;
  /** During a tick's schedules and wake: writing runs held by a checkout's changes, per checkout. */
  private dirtyHolds: Map<string, DirtyHold> | null = null;
  /** Task worktrees swarmupd is making, by path (AO-0168); a run starts there once it is made. */
  private readonly makingWorktrees = new Map<string, Promise<void>>();
  /** When swarmupd last failed to make a task worktree, by path: runs use the checkout meanwhile. */
  private readonly worktreeFailed = new Map<string, number>();
  /**
   * The checks swarmupd ran for a review request, by the request's key (`<ref>:<event id>`), for
   * reviewers that cannot run them (AO-0296). Kept in memory: after a restart they run again.
   */
  private readonly reviewChecks = new Map<string, ReviewChecks>();
  /**
   * Per task ref, what the newest review request's work changes in tests and check configuration,
   * as the lines for a review run's prompt (AO-0291): empty when it changes none or swarmupd could
   * not read it. `last` is the task's last event when it was read, so a tick reads it once.
   */
  private readonly testChanges = new Map<
    string,
    { request: string; last: string | null; note: string }
  >();
  /**
   * The releases and tags of each code checkout, for the prompt of a Codex PM run, whose sandbox
   * has no network (AO-0350). `releasesAt` is when swarmupd last read them.
   */
  private releases: ReleaseSnapshot[] = [];
  private releasesAt = 0;
  private readonly readReleasesOf: (top: string) => Promise<ReleaseSnapshot>;
  /** The review checks under way; one at a time, and no merge beside them. */
  /** @internal Used by the Merger. */
  reviewChecking: {
    key: string;
    ref: string;
    runner: CommandRunner;
    done: Promise<void>;
  } | null = null;
  /** The housekeeping sweep under way: worktree reclaim and scratch cleanup (AO-0230). */
  private housekeeping?: Promise<void>;
  /** When the last housekeeping sweep started, in ms; 0 before the first. */
  private housekeptAt = 0;
  /** What swarmupd last warned about each worktree it leaves in place, so it warns once. */
  private readonly reclaimWarned = new Map<string, string>();
  /** Scratch folders swarmupd could not remove, by path, with when it last tried. */
  private readonly scratchStuck = new Map<string, number>();
  /** Worktrees of closed tasks the last finished sweep left in place, by path (AO-0298). */
  private kept = new Map<string, KeptWorktree>();
  /** The same, for the sweep under way; it replaces {@link kept} when the sweep ends. */
  private keptNow = new Map<string, KeptWorktree>();
  /** Task worktrees swarmupd is checking or deleting, by path: no run starts there meanwhile. */
  private readonly reclaiming = new Set<string>();
  private timer?: NodeJS.Timeout;
  /** Measures how late the event loop answers, so a step that holds it is named in the log. */
  private lagTimer?: NodeJS.Timeout;
  private procTimer?: NodeJS.Timeout;
  private ticking = false;
  private lister?: ProcLister;
  private readonly listerOpt?: ProcLister;
  private readonly sandboxOwned?: SandboxLister;
  /** A due store repair not started yet, the repair under way, and a request for another one. */
  private repairPending = false;
  private repairing?: Promise<void>;
  private repairAgain = false;
  /**
   * Whether the sweep that is due now has asked for its repair. A sweep that git work defers asks
   * once, and a repair from another source (the end of a Codex run, a reload) never stands in for
   * the one of the next due sweep.
   */
  private sweepRepairAsked = false;
  /** Process work runs one step at a time, so two snapshots never write one ledger at once. */
  private procChain: Promise<void> = Promise.resolve();
  /**
   * Store syncs and branch pushes run one at a time, with git off the event loop (AO-0165), so
   * two rounds never write `branches.json` or a root's sync stamp at once.
   */
  private syncChain: Promise<void> = Promise.resolve();
  /** Roots by folder that API writes asked to sync, while their queued sync has not started. */
  private confirmRoots: Map<string, Root> | null = null;
  private killingAll = false;
  /** @internal Used by the Merger. */
  stopping = false;
  /** Aborted by `stop`: cancels background reads that would otherwise keep swarmupd alive. */
  private readonly stopAbort = new AbortController();
  private closed = false;
  private readonly freeMem: () => number;
  private usage: UsageState;
  /**
   * Per provider that cannot run now (paused for usage, or signed out), when swarmupd first saw it
   * and whether the person heard of it (AO-0341). Kept in `holds.json`, so the review fallback
   * counts from the start of the spell across restarts.
   */
  private holds: Record<string, ProviderHoldState>;
  /**
   * Per runtime, its failed starts in a row (AO-0150). Kept in memory: a restart of swarmupd tries
   * the runtime again.
   */
  private readonly backoff = new Map<string, RuntimeBackoff>();
  /**
   * Per provider, whether it is signed out (AO-0154). Kept in `signin.json`, so a restart neither
   * tells the human again nor forgets it, and `swarmup usage` reads it without swarmupd.
   */
  private signIn: Record<string, SignInState>;
  /** Providers whose sign-in check runs now. */
  private readonly signInChecking = new Set<string>();
  /** The sign-in checks running now, which `close` waits for. */
  private readonly signInRuns = new Set<Promise<SignInAnswer>>();
  /** Providers whose first sign-in check after swarmupd started has not answered yet. */
  private readonly startChecks = new Set<string>();
  /** Git trigger sets swarmupd warned are not trusted, by root and hash: one warning each. */
  private readonly triggerWarned = new Set<string>();
  /** Whether live runs keep going after this swarmupd exits; see `RUNS_OUTLIVE_OPSD`. */
  readonly runsOutlive: boolean;
  /** The desktop chat with the orchestrator; each turn is a run under the usual limits. */
  readonly chat: Chat;
  /** The process ledger of the merge command running now, if any. */
  private mergeProc: { ledger: ProcLedger; running: () => boolean } | null = null;
  /** A look at the processes earlier merge commands left behind, before the next merge starts. */
  /** @internal Used by the Merger. */
  mergeClearing: Promise<void> | null = null;

  constructor(opts: SupervisorOptions = {}) {
    super();
    this.env = opts.env ?? process.env;
    this.cwd = opts.cwd ?? process.cwd();
    this.user = opts.user ?? readUserConfig(this.env);
    this.machineCfg = opts.config ?? opsdConfig(this.user);
    this.cfg = this.machineCfg;
    this.store = new RunStore(opts.stateDir ?? stateDir(this.env));
    this.now = opts.now ?? Date.now;
    this.state = openState(this.store);
    this.defsState = new DefsState({
      state: this.state,
      now: () => this.now(),
      warn: (m) => this.emit('warn', m),
      env: () => this.commandEnv(),
      gitTimeoutMs: 60_000,
    });
    this.cfg = this.withDefs(this.machineCfg, this.defsRoots());
    this.merger = new Merger(this);
    this.scores = new ScoreKeeper(this.state, {
      orientation: (r) => logOrientation(r.log),
      now: this.now,
      // The score rows rubric scorers gave (W5 phase 5), kept with the built-in ones.
      extra: () => this.rubricResults(),
    });
    this.bench = new BenchRuns(() => this.benchHost());
    this.improver = new Improver({
      now: () => this.now(),
      config: () => this.config.improve,
      ws: (actor) => this.ws(actor),
      scores: () => this.scores.results(),
      runs: () => this.runs(),
      bench: {
        start: (req) => this.bench.start(req),
        run: (id) => this.bench.get(id),
        compare: (a, b) => this.bench.compare(a, b),
      },
      readState: () => this.store.readJson<ImproveState>('improve.json', { gates: {} }),
      writeState: (s) => this.store.writeJson('improve.json', s),
      warn: (m) => this.emit('warn', m),
    });
    this.scoresAt = this.now();
    this.listerOpt = opts.procs;
    this.sandboxOwned = opts.sandboxOwned;
    // The API accepts launches before the first timed tick. Hold Codex from construction until
    // that tick has repaired pre-existing sandbox-owned entries (AO-0287).
    this.repairPending = Boolean(this.sandboxOwned && this.cfg.repair_stores);
    this.freeMem = opts.freeMem ?? freemem;
    this.readReleasesOf =
      opts.readReleases ??
      ((top) => readReleases(top, { env: this.commandEnv(), now: () => this.now() }));
    this.build = opts.build;
    this.version = opts.version;
    this.self = opts.self;
    this.mergeGitTimeoutMs = opts.mergeGitTimeoutMs;
    this.judgeRunner = opts.judgeRunner;
    this.runsOutlive = opts.runsOutlive ?? RUNS_OUTLIVE_OPSD;
    this.usage = this.store.readJson<UsageState>('usage.json', {});
    this.signIn = this.store.readJson<Record<string, SignInState>>(SIGN_IN_FILE, {});
    this.holds = this.store.readJson<Record<string, ProviderHoldState>>(HOLDS_FILE, {});
    this.chat = new Chat(this, this.now);
  }

  /**
   * The swarmupd section of the user config, with defaults and with the git definitions of the
   * roots (`swarm.yaml`) under it; `reloadConfig` replaces it.
   */
  get config(): OpsdConfig {
    return this.cfg;
  }

  /** The user config's swarmupd section with defaults alone: what Settings shows and edits. */
  get machineConfig(): OpsdConfig {
    return this.machineCfg;
  }

  /** The roots' definitions, what they set in the config and which machine keys overrode them. */
  defsView(): DefsView {
    return this.defsState.view();
  }

  /** Where root `root`'s `swarm.yaml` merge checks stand on this machine; undefined for none. */
  defsChecks(root: string): DefsChecks | undefined {
    return this.defsState.checks(root);
  }

  /** Resolves when the definition commit lookups started so far have ended. */
  defsSettled(): Promise<void> {
    return this.defsState.settled();
  }

  /** The roots definitions are read from: every root this machine holds, not mirrors. */
  private defsRoots(): DefsRoot[] {
    try {
      return this.ws()
        .roots.filter((r) => !r.isMirror)
        .map((r) => ({ name: r.name, dir: r.dir }));
    } catch {
      return [];
    }
  }

  /** `machine` with the roots' git definitions merged under it; `machine` itself on a failure. */
  private withDefs(machine: OpsdConfig, roots: DefsRoot[]): OpsdConfig {
    try {
      return this.defsState.apply(machine, roots);
    } catch (err) {
      this.emit('warn', `definitions: ${(err as Error).message}`);
      return machine;
    }
  }

  /** Merges the definitions again when one of their files changed; stats only otherwise. */
  private defsTick(): void {
    const roots = this.defsRoots();
    if (this.defsState.changed(roots)) this.cfg = this.withDefs(this.machineCfg, roots);
  }

  /**
   * Reads the user config again after the app changed it: roots, limits, agents and schedules
   * apply from the next tick. The port and tick interval apply at the next start.
   */
  reloadConfig(): void {
    const user = readUserConfig(this.env);
    const cfg = opsdConfig(user);
    const repairWasOn = this.cfg.repair_stores;
    // Resuming swarmupd or a runtime in Settings tries a stopped or signed-out runtime again at once
    // (AO-0150, AO-0154).
    for (const p of new Set([...this.backoff.keys(), ...Object.keys(this.signIn)])) {
      if (
        (this.cfg.paused && !cfg.paused) ||
        (this.cfg.runtimes[p]?.paused && !cfg.runtimes[p]?.paused)
      ) {
        this.backoff.delete(p);
        this.clearSignedOut(p, 'resume');
      }
    }
    this.user = user;
    this.machineCfg = { ...cfg, port: this.cfg.port, tick_seconds: this.cfg.tick_seconds };
    this.cfg = this.withDefs(this.machineCfg, this.defsRoots());
    // Turning the repair back on needs a pass before another Codex launch, just like startup.
    if (this.sandboxOwned && this.cfg.repair_stores && !repairWasOn && !this.repairing) {
      this.repairPending = true;
    }
  }

  /** Where swarmupd reads its user config. */
  get configPath(): string {
    return userConfigPath(this.env);
  }

  /** The env and folder swarmupd runs with, for `doctor` to check the same setup swarmupd uses. */
  get context(): { env: NodeJS.ProcessEnv; cwd: string } {
    return { env: this.env, cwd: this.cwd };
  }

  /**
   * Changes swarmupd's own user config file (never another one) and reloads it. `check` throws to
   * refuse the result before anything is written.
   */
  editConfig(
    change: Parameters<typeof editUserConfig>[1],
    check?: Parameters<typeof editUserConfig>[2],
  ): void {
    editUserConfig(this.env, change, check);
    this.reloadConfig();
  }

  /** The user config swarmupd runs with. */
  get userConfig(): UserConfig {
    return this.user;
  }

  /** When each schedule last started a run (ms), by name. */
  scheduleRuns(): Record<string, number> {
    return this.store.readJson<Record<string, number>>('schedules.json', {});
  }

  /** Starts a schedule's run now, under the usual limits; records it like a scheduled start. */
  runScheduleNow(name: string): RunRecord {
    const s = this.config.schedules.find((x) => x.name === name);
    if (!s) throw new OpsError(`no schedule '${name}'`, 2);
    const ws = this.ws(s.agent);
    const why = this.scheduleBlocker(ws, s);
    if (why) throw new OpsError(`${s.agent} cannot start now: ${why}`);
    const run = this.launch({
      agent: s.agent,
      task: s.task,
      extra: s.prompt || undefined,
      schedule: s.name,
    });
    const last = this.scheduleRuns();
    last[s.name] = this.now();
    this.store.writeJson('schedules.json', last);
    return run;
  }

  /**
   * A fresh workspace (fresh index read) acting as `actor`, or as the user config's `me`. The
   * supervisor's own `SWARMUP_AGENT` is ignored, so API calls never act as whoever started swarmupd.
   * `helper` marks a helper run's workspace, which may not change task state. `force` passes
   * the checks `--force` passes, and its events say so.
   */
  ws(actor?: string, run?: string, helper = false, force = false): Workspace {
    const env = { ...this.env };
    deleteEnvVars(env, ['AGENT', 'RUN', 'PARENT_RUN', 'RUN_TOKEN', 'RUN_STATE_DIR']);
    return new Workspace({
      cwd: this.cwd,
      env,
      user: this.user,
      actor,
      run,
      helper,
      ...(force ? { force } : {}),
      now: this.now,
      queueConfirm: (roots) => this.confirmSync(roots),
    });
  }

  /**
   * Queues the sync a claim, handoff, verdict or ask needs under `coordinated` sync (AO-0169), so
   * the API write returns at once instead of running git on the event loop. Writes that come
   * while one waits join it. A claim that lost the race stops its run when the sync reports it.
   */
  private confirmSync(roots: Root[]): void {
    if (this.confirmRoots) {
      for (const r of roots) this.confirmRoots.set(r.dir, r);
      return;
    }
    const pending = new Map(roots.map((r) => [r.dir, r]));
    this.confirmRoots = pending;
    void this.syncWork(async () => {
      // From here on, a new write queues its own sync: this one may have read its files already.
      this.confirmRoots = null;
      const results = await syncAllAsync([...pending.values()], this.user, {
        pull: true,
        push: true,
        siblings: this.ws().roots.map((root) => root.dir),
        approved: this.approved(),
        now: this.now(),
      });
      for (const { root, result } of results) this.synced(root.name, result);
    });
  }

  /** The live run whose API token is `token`, or undefined. */
  runByToken(token: string): RunRecord | undefined {
    if (!token) return undefined;
    const hash = sha256(token);
    return this.liveRecords().find((r) => r.status === 'running' && r.token_sha256 === hash);
  }

  // ---- Limits ----------------------------------------------------------------------------------

  /**
   * Live run records, and runs still ending: until swarmupd has reaped a run, waited for its
   * helpers and committed what it left, it counts against every limit and holds its checkout.
   */
  private liveRecords(): RunRecord[] {
    return [...[...this.live.values()].map((l) => l.record), ...this.ending.values()];
  }

  /**
   * A run that may change files in its checkout: a top-level run of a role that writes. A chat
   * turn has Edit and Write denied, so it never holds a checkout, and swarmupd commits nothing after
   * it (AO-0136). Question runs are left to each caller: they never hold a checkout either.
   */
  private writingRun(r: Pick<PlannedRun, 'agent' | 'parent' | 'chat'>): boolean {
    return !r.parent && !r.chat && roleLimits(this.config, roleOf(r.agent)).writes;
  }

  /**
   * Why a run of `agent` on `project` cannot start now, or null when every limit has room: the
   * PC (runs and free memory), the provider (live runs and its usage allowance), the role (per
   * project and in all), and, for a run that writes, the checkout `cwd` it would work in. A
   * question run meets only the PC and provider limits, and role limits never count it. A chat
   * turn meets the role limits but not the checkout's: it writes no files.
   */
  blocker(
    agent: string,
    project: string,
    opts: {
      burst?: boolean;
      /** The run finishes approved work whose merge conflicts: the per-project limit does not hold it. */
      finish?: boolean;
      child?: boolean;
      question?: boolean;
      chat?: boolean;
      live?: PlannedRun[];
      cwd?: string;
      /** The task the run would work on: named when a checkout's changes hold it. */
      task?: string;
      /** The agent's role file, whose `model` a usage window of one model is checked against. */
      def?: AgentDef | null;
    } = {},
  ): string | null {
    // Helper runs belong to a live run, which a pause lets finish.
    if (this.config.paused && !opts.child) return PAUSED;
    const live: PlannedRun[] = opts.live ?? this.liveRecords();
    if (live.length >= this.config.max_runs) {
      return `${live.length} runs live; max_runs is ${this.config.max_runs}`;
    }
    const freeGb = this.freeMem() / 2 ** 30;
    if (freeGb < this.config.min_free_gb) {
      return `${freeGb.toFixed(1)} GB of memory free; min_free_gb is ${this.config.min_free_gb}`;
    }
    // A merge check that timed out once runs again with no new run beside it (AO-0385). A helper,
    // a chat turn and a question run are small and someone waits for them.
    if (this.merger.mergeQuiet && !opts.child && !opts.chat && !opts.question) {
      return `swarmupd runs the merge checks of ${this.merger.mergeQuiet} again, with no new runs beside them, since they timed out once`;
    }
    const provider = runtimeOf(agent);
    const rc = this.config.runtimes[provider];
    if (!rc) return noProvider(provider);
    if (rc.paused) return `${provider} is paused in Settings`;
    // Signed out: every run of the provider fails, chat turns and helpers too (AO-0154).
    const signedOut = this.signedOutPause(provider, live);
    if (signedOut) return signedOut;
    if (rc.max_live !== undefined) {
      const n = live.filter((r) => runtimeOf(r.agent) === provider).length;
      if (n >= rc.max_live) return `${n} ${provider} runs live; max_live is ${rc.max_live}`;
    }
    // A window of one model holds only the runs of that model (AO-0342).
    const paused = usagePause(
      provider,
      this.usage[provider],
      rc.pause_at ?? this.config.usage_pause_at,
      this.now(),
      {
        model: this.runModelOf(agent, opts.def),
        windows: modelWindows(provider, rc.model_windows),
      },
    );
    if (paused) return paused;
    // The human sends a chat turn: it tries the runtime whatever its failed starts.
    const backoff = opts.chat ? null : this.backoffPause(provider);
    if (backoff) return backoff;
    // A helper works under its parent's claim and scope: role limits count the parent only.
    if (opts.child) return null;
    // A Codex session starts on a store the last one's leftovers are repaired in (AO-0287).
    const repair = provider === 'codex' ? this.repairHold() : null;
    if (repair) return repair;
    // A question run answers and writes nothing: project and checkout limits are for work.
    if (opts.question) return null;
    const role = roleOf(agent);
    const lim = roleLimits(this.config, role);
    const mine = live.filter((r) => !r.parent && !r.question && roleOf(r.agent) === role);
    const here = mine.filter((r) => (r.project ?? r.root) === project).length;
    const cap = opts.burst ? lim.burst : lim.per_project;
    if (here >= cap && !opts.finish) {
      return `${here} ${role} run(s) live on ${project}; ${opts.burst ? 'burst' : 'per_project'} is ${cap}`;
    }
    if (lim.max_live !== undefined && mine.length >= lim.max_live) {
      return `${mine.length} ${role} runs live; max_live is ${lim.max_live}`;
    }
    // Two runs that write in one checkout commit and test each other's half-done changes,
    // whatever project their tasks name; so one writing run per checkout, over every role.
    // A run may start in a subfolder, so runs compare the top of their git checkout.
    if (lim.writes && !opts.chat && opts.cwd) {
      const top = this.checkoutTop(opts.cwd);
      const other = live.find(
        (r) =>
          !r.question &&
          r.cwd !== undefined &&
          this.writingRun(r) &&
          samePath(this.checkoutTop(r.cwd), top),
      );
      if (other) {
        const what = other.task ? ` on ${other.root ? `${other.root}/` : ''}${other.task}` : '';
        return `${other.agent} works${what} in ${top}; one writing run per checkout`;
      }
      // A merge moves the checkout's branch and builds it; a writer there waits for that part.
      if (this.merger.merging?.holds && samePath(this.merger.merging.top, top))
        return this.merger.mergeHold(top);
      // A writing run starts on a clean checkout, so what it leaves is its own work alone.
      const gitTop = this.gitTopOf(resolve(opts.cwd));
      if (gitTop) {
        const changes = this.changesIn(gitTop);
        if (changes instanceof Error) {
          return `git cannot read the changes in ${gitTop}: ${changes.message}`;
        }
        if (changes.length > 0) {
          if (this.dirtyHolds && !this.dirtyHolds.has(gitTop)) {
            this.dirtyHolds.set(gitTop, {
              agent,
              task: opts.task,
              file: changes[0]!,
              count: changes.length,
            });
          }
          const more = changes.length > 1 ? ` and ${changes.length - 1} more` : '';
          return `checkout has uncommitted changes in ${gitTop}: ${changes[0]}${more}`;
        }
      }
    }
    return null;
  }

  /** A checkout's changes outside task stores, or the error git gave. */
  private changesIn(top: string): string[] | Error {
    return this.knownCheckout(top).changes;
  }

  /** The commit checked out at `top`, or null in a repo without one. */
  private headOf(top: string): string | null {
    this.wantedTops.set(top, this.now());
    const known = this.tickStates?.get(top);
    if (known?.head !== undefined) return known.head;
    const head = this.checkout(top).head();
    if (known) known.head = head;
    return head;
  }

  /**
   * The git dirs of the checkout that holds `dir`, as git named them when the tick or the API
   * launch read the checkout, off the event loop; null outside a repo. Git runs now only for a
   * checkout neither has read: `git rev-parse` at each launch of a writing Codex run held
   * swarmupd's API for 0.2-1.5 s under load (AO-0215).
   */
  private gitDirsOf(dir: string): GitDirs | null {
    const top = this.gitTopOf(dir);
    if (!top) return null;
    this.wantedTops.set(top, this.now());
    const known = this.tickStates?.get(top);
    if (known?.gitDirs !== undefined) return known.gitDirs;
    const found = this.checkout(top).gitDirs();
    if (known) known.gitDirs = found;
    return found;
  }

  /**
   * What opsd knows of the checkout at `top`: the state the tick read at its start, or any
   * earlier one while `waits` plans. Otherwise git reads its changes now, on the event loop: a
   * launch from the API, or a checkout no tick has read yet. Each tick then reads it again.
   */
  private knownCheckout(top: string): KnownCheckout {
    this.wantedTops.set(top, this.now());
    const known =
      this.tickStates?.get(top) ?? (this.staleStatesOk ? this.checkoutStates.get(top) : undefined);
    if (known) return known;
    let changes: string[] | Error;
    try {
      changes = this.checkout(top).changes();
    } catch (err) {
      const msg = err instanceof Error ? err.message.split('\n')[0]! : String(err);
      changes = new Error(msg);
    }
    const found: KnownCheckout = { changes };
    this.checkoutStates.set(top, found);
    this.tickStates?.set(top, found);
    return found;
  }

  /**
   * Reads the changes and HEAD of each checkout runs were planned or launched in during the last
   * {@link WANTED_CHECKOUT_MS}, with git off the event loop. A writing run's launch ran
   * `git status` and `git rev-parse` synchronously, which held swarmupd's API for 0.3-1.8 s each
   * under load (AO-0215).
   */
  private async readCheckouts(): Promise<Map<string, KnownCheckout>> {
    const cutoff = this.now() - WANTED_CHECKOUT_MS;
    for (const [top, at] of this.wantedTops) {
      if (at >= cutoff) continue;
      this.wantedTops.delete(top);
      this.checkoutStates.delete(top);
    }
    const read = new Map<string, KnownCheckout>();
    await Promise.all(
      [...this.wantedTops.keys()].map(async (top) => {
        try {
          const state = await this.checkout(top).stateAsync();
          read.set(top, state);
          this.checkoutStates.set(top, state);
        } catch {
          // A launch there reads it itself.
        }
      }),
    );
    return read;
  }

  /**
   * Learns the git top and state of a checkout swarmupd just made, off the event loop, so the tick
   * that starts its first run reads it with the others and runs no git for it.
   */
  private async learnCheckout(dir: string): Promise<void> {
    try {
      const top = await this.gitTopAsync(dir);
      if (!top) return;
      this.gitTops.set(resolve(dir), top);
      this.wantedTops.set(top, this.now());
      this.checkoutStates.set(top, await this.checkout(top).stateAsync());
    } catch {
      // The tick finds it the usual way.
    }
  }

  /**
   * Learn notes that match a task's title and description (AO-0049), for its run's prompt. A note
   * that cannot be read never stops the run: the prompt then lists none.
   */
  private taskNotes(ws: Workspace, ref: string): { ref: string; title: string }[] {
    try {
      return ws.taskNotes(ref, TASK_NOTES).map(({ ref: noteRef, title }) => ({
        ref: noteRef,
        title,
      }));
    } catch {
      return [];
    }
  }

  /**
   * The decisions in force for a task (AO-0109), newest first, for its run's prompt: from the
   * root that holds it and the same `inForce` as `swarmup decisions --log --task ID`. A decision
   * file that cannot be read never stops the run: the prompt then lists none, and
   * `swarmup start` reports the error.
   */
  private taskDecisions(ws: Workspace, ref: string): { id: string; at: string; text: string }[] {
    try {
      return ws.decisionLog({ task: ref }).map(({ id, at, text }) => ({ id, at, text }));
    } catch {
      return [];
    }
  }

  /**
   * The task text, thread and parents for a run's prompt. A task that cannot be read never
   * stops the run: the prompt then has no context, and the run reads it with `swarmup show`.
   */
  private runContextOf(ws: Workspace, ref: string): RunContext | undefined {
    try {
      return runContext(ws, ref);
    } catch {
      return undefined;
    }
  }

  /** Parents whose brief is behind their closed children, for a PM's inbox run. */
  private briefsOf(ws: Workspace): BriefRefresh[] {
    try {
      return briefsToRefresh(ws, ws.views());
    } catch {
      return [];
    }
  }

  /**
   * The invocation and prompt that resume the session of the agent's last work run on a task
   * that came back with `changes` (see `resumeDecision`), or null when the run starts fresh.
   */
  private resumeOf(
    ws: Workspace,
    agent: string,
    root: string,
    task: string,
    cwd: string,
    tokenBudget: number | undefined,
    baseLen: number,
    inv: Invocation,
  ): { inv: Invocation; prompt: string; session: string; from: string } | null {
    if (!this.config.resume_on_changes) return null;
    try {
      const d = resumeDecision({
        enabled: true,
        maxHours: this.config.resume_max_hours,
        agent,
        root,
        task,
        cwd,
        events: ws.showEvents(`${root}/${task}`).events,
        runs: this.store.list(),
        now: this.now(),
        tokenBudget,
        exists: (dir) => existsSync(dir),
        samePath,
      });
      if (!d.resume) return null;
      const next = resumeInvocation(inv, runtimeOf(agent), d.session, baseLen);
      if (!next) return null;
      const prompt = resumePrompt({
        agent,
        task,
        run: d.run.id,
        verdict: d.verdict,
        since: d.since,
      });
      return { inv: next, prompt, session: d.session, from: d.run.id };
    } catch {
      return null;
    }
  }

  /** Git work on the checkout at `top`, with every task store swarmupd knows left out. */
  /** @internal Used by the Merger. */
  checkout(top: string): Checkout {
    return new Checkout(
      top,
      this.ws().roots.map((r) => r.dir),
      this.env,
    );
  }

  /**
   * The checkout a top-level run of `agent` works in: the launch's folder, else the agent's
   * `cwd`, else the code checkout of the task's root (or the first root; see {@link codeTopOf}).
   */
  checkoutOf(ws: Workspace, agent: string, rootName?: string, cwd?: string): string {
    const root = (rootName ? ws.roots.find((r) => r.name === rootName) : undefined) ?? ws.roots[0];
    return resolve(
      cwd ??
        this.config.agents[agent]?.cwd ??
        (root ? this.codeTopOf(root) : this.gitTopOf(this.cwd)) ??
        this.cwd,
    );
  }

  /**
   * The checkout a folder belongs to: the top of its git work tree (each linked worktree is its
   * own), else the folder itself.
   */
  private checkoutTop(dir: string): string {
    const abs = resolve(dir);
    return this.gitTopOf(abs) ?? abs;
  }

  /**
   * The shared checkout of a data root that `cwd` is in: the root's own checkout, with its store
   * branch (null when none is known yet), or the root's code checkout of `swarmupd.code` (AO-0252),
   * with its merge base (`code` set). Null when `cwd` is in neither. Each linked worktree is a
   * checkout of its own, so a run in a worktree is in none.
   */
  private storeCheckoutOf(
    ws: Workspace,
    cwd: string,
  ): { top: string; branch: string | null; code?: true } | null {
    const top = this.gitTopOf(resolve(cwd));
    if (!top) return null;
    for (const root of ws.roots) {
      const rootTop = this.gitTopOf(resolve(root.dir));
      if (rootTop && samePath(rootTop, top)) return { top, branch: storeBranch(root) };
    }
    for (const root of ws.roots) {
      if (!this.config.code[root.name]) continue;
      const codeTop = this.codeTopOf(root);
      if (codeTop && samePath(codeTop, top)) {
        return { top, branch: this.config.merge[root.name]?.base ?? null, code: true };
      }
    }
    return null;
  }

  /**
   * The worktree a task run of `agent` works in instead of the store checkout (AO-0168), or null
   * when the run starts where it did before. With `task_worktrees` on, a run gets one when it
   * works on a task of its root's `workspace_types` (`workspaceTypes`: by default task, bug and
   * feature; a content root adds docs and content) for a role that writes, has no folder of its
   * own in Settings, and would otherwise start in a data root's checkout. Every such run would
   * share that checkout, and the one-writer-per-checkout rule of `blocker` would let only one
   * engineer work at a time; each in its own `out/wt-<ID>`, they work side by side. A worktree
   * that is there is reused, so a task's later runs go on with its branch. Null too after a
   * failed `git worktree add` (for {@link WORKTREE_RETRY_MS}) and when something that is not a
   * worktree is in the way.
   */
  private codeWorktree(
    ws: Workspace,
    agent: string,
    rootName: string | undefined,
    id: string | undefined,
    type: string | undefined,
  ): TaskWorktree | null {
    if (!this.config.task_worktrees) return null;
    if (!rootName || !id || !type) return null;
    const root = ws.roots.find((r) => r.name === rootName);
    if (!root || root.isMirror || !workspaceTypes(root).has(type)) return null;
    if (!roleLimits(this.config, roleOf(agent)).writes) return null;
    if (this.config.agents[agent]?.cwd) return null;
    const store = this.storeCheckoutOf(ws, this.checkoutOf(ws, agent, rootName));
    if (!store) return null;
    const path = taskWorktreePath(store.top, id);
    const failed = this.worktreeFailed.get(path);
    if (failed !== undefined && this.now() - failed < WORKTREE_RETRY_MS) return null;
    const at = worktreeAt(path);
    if (at === 'other') return null;
    return {
      top: store.top,
      path,
      // A worktree swarmupd reclaimed comes back on the branch its work is on (AO-0230).
      branch:
        (at === 'none' ? this.reclaimedBranch(`${rootName}/${id}`) : null) ??
        taskBranch(runtimeOf(agent), id),
      base: this.config.merge[rootName]?.base,
      // Git writes the worktree's `.git` before it checks out the files. A worktree swarmupd is
      // removing is made again once it is gone (AO-0230).
      ready: at === 'worktree' && !this.makingWorktrees.has(path) && !this.reclaimHolds(path),
    };
  }

  /**
   * Starts making `wt` off the event loop, unless that is under way; the run starts at a later
   * tick, once it is there. A failure is logged, and runs use the checkout until the retry.
   */
  private makeWorktree(wt: TaskWorktree, ref: string): void {
    if (this.stopping || this.makingWorktrees.has(wt.path) || this.reclaimHolds(wt.path)) return;
    this.emit('worktree', `${ref}: making ${wt.path}`);
    const made = makeTaskWorktree(wt, this.env)
      .then(async () => {
        this.worktreeFailed.delete(wt.path);
        await this.installDependencies(wt.path, ref);
        await this.learnCheckout(wt.path);
        this.emit('worktree', `${ref}: ${wt.path} ready`);
      })
      .catch((err: unknown) => {
        this.worktreeFailed.set(wt.path, this.now());
        this.emit('warn', `${ref}: cannot make worktree ${wt.path}: ${gitError(err)}`);
      })
      .finally(() => this.makingWorktrees.delete(wt.path));
    this.makingWorktrees.set(wt.path, made);
  }

  /**
   * Installs the dependencies of the new worktree at `path` before its run starts, so the run can
   * build, type-check and test without an install of its own (AO-0380). A failed install leaves
   * the worktree usable: it is logged, and the run installs when it needs to.
   */
  private async installDependencies(path: string, ref: string): Promise<void> {
    const command = worktreeInstallCommand(path);
    if (!command || this.stopAbort.signal.aborted) return;
    this.emit('worktree', `${ref}: running \`${command}\` in ${path}`);
    // The runner ends the install's whole process tree on a timeout or a stop.
    const runner = new CommandRunner(this.commandEnv(), { now: this.now });
    const stop = (): void => runner.stop();
    this.stopAbort.signal.addEventListener('abort', stop, { once: true });
    try {
      const [r] = await runner.runAll([command], path, WORKTREE_INSTALL_TIMEOUT_MS);
      if (r) this.installEnded(r, command, path, ref);
    } finally {
      this.stopAbort.signal.removeEventListener('abort', stop);
    }
  }

  /**
   * {@link installDependencies} for a launch that cannot wait, such as a schedule's: it blocks
   * the event loop until the install ends. A launch from the API installs off the event loop
   * (see {@link launchFresh}).
   */
  private installDependenciesSync(path: string, ref: string): void {
    const command = worktreeInstallCommand(path);
    if (!command) return;
    this.emit('worktree', `${ref}: running \`${command}\` in ${path}`);
    this.installEnded(installWorktreeSync(path, command, this.commandEnv()), command, path, ref);
  }

  /** Warns when the install in a new worktree failed; the run starts without it. */
  private installEnded(r: InstallResult, command: string, path: string, ref: string): void {
    if (r.ok) return;
    const tail = r.output.trim().split(/\r?\n/).slice(-3).join(' / ');
    this.emit(
      'warn',
      `${ref}: \`${command}\` failed in ${path} (${r.why ?? 'failed'})${tail ? `: ${tail}` : ''}; the run starts without it`,
    );
  }

  /**
   * The branch of the task's worktree swarmupd reclaimed, or null. No git call here: wake plans
   * read it, and `makeTaskWorktree` makes the branch anew from the base if it is gone.
   */
  private reclaimedBranch(ref: string): string | null {
    const rec = this.store.readJson<Record<string, ReclaimedWorktree>>(RECLAIMED_FILE, {})[ref];
    return rec && !rec.removing ? rec.branch : null;
  }

  /** Starts a housekeeping sweep when one is due, off the event loop (AO-0230). */
  private housekeepingTick(): void {
    if (this.stopping || this.housekeeping) return;
    const now = this.now();
    const due = !this.housekeptAt || now - this.housekeptAt >= HOUSEKEEPING_MS;
    // Mark the repair before checking whether git work delays the sweep. `blocker` then holds
    // Codex launches until it finishes, while worktree reclaim still waits for git work.
    if (due && this.sandboxOwned && this.config.repair_stores && !this.sweepRepairAsked) {
      this.sweepRepairAsked = true;
      // A repair under way as the sweep comes due is this sweep's repair: the sweep waits for it.
      if (!this.repairing) this.repairPending = true;
    }
    // A reload can make repair pending before the next sweep is due, and a due sweep can be
    // deferred by a merge. Neither may leave Codex held until that broader sweep starts.
    if (this.repairPending && !this.repairing) void this.repairStores();
    if (!due) return;
    // Git work of a merge or a new worktree comes first: on Windows each extra git process slows
    // theirs, and a merge step has a timeout. The sweep waits for a tick with neither.
    if (this.merger.merging || this.merger.mergePlan || this.makingWorktrees.size > 0) return;
    // `housekeepingTick` already requested this sweep's repair above. Wait for that one instead
    // of asking for the repair loop's extra pass; a repair completed while git work delayed this
    // sweep also counts, while worktree reclaim and scratch cleanup still run now.
    void this.housekeep(false);
  }

  /**
   * Reclaims the worktrees of closed tasks and removes old run scratch folders now, or joins the
   * sweep under way. Each step only logs what fails, and the next sweep tries again.
   */
  housekeep(repair = true): Promise<void> {
    if (this.housekeeping) return this.housekeeping;
    this.housekeptAt = this.now();
    // The next due sweep asks for its own repair, whatever repairs run before it.
    this.sweepRepairAsked = false;
    const sweep = (async () => {
      // Repair first: a due sweep is marked before launch planning, and this starts its hold
      // synchronously before the rest of housekeeping yields.
      if (repair) await this.repairStores();
      else await this.repairing;
      // Read at each sweep: a change from Settings applies from the next one, with no restart.
      if (this.config.reclaim_worktrees) await this.reclaimWorktrees();
      else this.kept = new Map();
      await this.pruneScratch();
      await this.pruneLogs();
      await this.pruneArtifacts();
    })()
      .catch((err: unknown) => {
        this.emit('warn', `housekeeping failed: ${String(err)}`);
      })
      .finally(() => {
        this.housekeeping = undefined;
      });
    this.housekeeping = sweep;
    return sweep;
  }

  /**
   * For each store checkout: removes a task worktree that a crash left half made (it still has
   * {@link MAKING_LOCK}), and the worktree of each task closed for `reclaim_after_minutes` that
   * no run works in, no merge waits on, has no uncommitted change, and whose commit is on a
   * branch. The branch stays, and the task gets a note naming it. A worktree that fails a check
   * stays, with one warning per reason.
   */
  private async reclaimWorktrees(): Promise<void> {
    this.keptNow = new Map();
    if (await this.reclaimEach()) this.kept = this.keptNow;
  }

  /**
   * Closed tasks' worktrees the last housekeeping sweep left in place, each with the reason, for
   * Settings (AO-0298). Empty while `reclaim_worktrees` is off: no sweep looks at them then.
   */
  keptWorktrees(): KeptWorktree[] {
    return [...this.kept.values()].sort((a, b) => a.task.localeCompare(b.task));
  }

  /** The sweep of {@link reclaimWorktrees}; false when a stop cut it short. */
  private async reclaimEach(): Promise<boolean> {
    const ws = this.ws(WORKTREE_ACTOR);
    const tops = new Map<string, Root[]>();
    for (const root of ws.roots) {
      if (root.isMirror) continue;
      const top = this.codeTopOf(root);
      if (!top) continue;
      const key = [...tops.keys()].find((t) => samePath(t, top)) ?? top;
      tops.set(key, [...(tops.get(key) ?? []), root]);
    }
    for (const [top, roots] of tops) {
      if (this.stopping) return false;
      // A removal a crash or a locked file cut off goes on first, checks done (see `reclaimOne`).
      const records = this.store.readJson<Record<string, ReclaimedWorktree>>(RECLAIMED_FILE, {});
      for (const [ref, rec] of Object.entries(records)) {
        if (this.stopping) return false;
        if (rec.removing && taskIdOfWorktree(top, rec.path)) await this.finishReclaim(ws, top, ref);
      }
      let list: WorktreeEntry[];
      try {
        list = parseWorktreeList(await gitAsync(top, ['worktree', 'list', '--porcelain', '-z']));
      } catch (err) {
        this.emit('warn', `cannot list the worktrees of ${top}: ${gitError(err)}`);
        continue;
      }
      for (const wt of list) {
        if (this.stopping) return false;
        const id = taskIdOfWorktree(top, wt.path);
        if (id) await this.reclaimOne(ws, top, roots, wt, id);
      }
    }
    return true;
  }

  /**
   * True while swarmupd removes the worktree at `path`, or a removal a crash cut off waits to be
   * finished: no run may start there and no worktree may be made there meanwhile (AO-0230).
   */
  private reclaimHolds(path: string): boolean {
    return this.reclaimHoldOf(path) !== null;
  }

  /**
   * The held worktree (see {@link reclaimHolds}) that `dir` is or is inside, or null. Every
   * launch checks its final folder against it, whatever chose that folder (AO-0230).
   */
  private reclaimHoldOf(dir: string): string | null {
    const all = this.store.readJson<Record<string, ReclaimedWorktree>>(RECLAIMED_FILE, {});
    const held = [
      ...this.reclaiming,
      ...Object.values(all)
        .filter((r) => r.removing)
        .map((r) => r.path),
    ];
    return held.find((p) => insideDir(p, dir)) ?? null;
  }

  /** True when a live or ending run works inside `path`. */
  /** @internal Used by the Merger. */
  runsIn(path: string): boolean {
    return [...this.liveRecords(), ...this.ending.values()].some(
      (r) => r.cwd !== undefined && insideDir(path, resolve(r.cwd)),
    );
  }

  /**
   * Reclaims one task worktree if every check passes. From the first check to the end of the
   * deletion the path is reserved ({@link reclaimHolds}), so no run starts there while git
   * answers, and the task's status and runs are checked again after the last git call. The
   * removal is saved as under way before the folder is touched, so a crash or a file Windows
   * holds open only delays it: the next sweep finishes it (see {@link finishReclaim}).
   */
  private async reclaimOne(
    ws: Workspace,
    top: string,
    roots: Root[],
    wt: WorktreeEntry,
    id: string,
  ): Promise<void> {
    const path = resolve(wt.path);
    if (this.makingWorktrees.has(path) || this.reclaimHolds(path)) return;
    const ref = roots
      .map((r) => `${r.name}/${id}`)
      .find((r) => {
        try {
          ws.view(r);
          return true;
        } catch {
          return false;
        }
      });
    const wait = ref ? this.notDue(ws, ref) : 'open';
    // Settings lists what cleanup holds back: only a worktree whose task is closed for good.
    const keep = (reason: string): void => {
      if (ref && wait !== 'open' && wait !== 'recent') {
        this.keptNow.set(path, { task: ref, path, reason });
      }
    };
    if (this.runsIn(path)) {
      keep('a run works in it');
      return;
    }
    if (isLink(path)) {
      keep('it is a junction or symlink');
      this.warnOnce(
        path,
        `the worktree ${path} is a junction or symlink; swarmupd leaves it alone`,
      );
      return;
    }
    if (!existsSync(path)) {
      // Someone deleted the folder; git keeps its record until a prune.
      await gitAsync(top, ['worktree', 'prune']).catch(() => '');
      return;
    }
    if (wt.locked === MAKING_LOCK) {
      // Half made: git stopped mid-checkout, and no run ever started in it. The next run makes it
      // again on the same branch.
      this.reclaiming.add(path);
      try {
        if (await this.deleteTaskWorktree(top, path)) {
          this.emit('worktree', `${id}: removed ${path}, which a crash left half made`);
        }
      } finally {
        this.reclaiming.delete(path);
      }
      return;
    }
    if (wt.locked !== null) {
      keep('it is locked with `git worktree lock`'); // Someone locked it on purpose.
      return;
    }
    if (wait === 'merge') keep('its merge is pending');
    if (!ref || wait !== null) return;
    // Reserved in the same step as the checks above: no launch can slip in between.
    this.reclaiming.add(path);
    this.emit('worktree', `${ref}: checking ${path} for removal`);
    try {
      let changes: string[];
      try {
        changes = (await gitAsync(path, ['status', '--porcelain'])).split(/\r?\n/).filter(Boolean);
      } catch (err) {
        keep('git cannot read it');
        this.warnOnce(path, `cannot read the worktree ${path}: ${gitError(err)}; left in place`);
        return;
      }
      if (changes.length > 0) {
        const more = changes.length > 1 ? ` and ${changes.length - 1} more` : '';
        keep(`uncommitted changes (${changes[0]!.slice(3)}${more})`);
        this.warnOnce(
          path,
          `${ref} is closed, but its worktree ${path} has uncommitted changes ` +
            `(${changes[0]!.slice(3)}${more}); left in place. Commit or discard them, and swarmupd ` +
            'removes it.',
        );
        return;
      }
      const held = wt.head
        ? (
            await gitAsync(top, [
              'for-each-ref',
              '--count=1',
              '--contains',
              wt.head,
              '--format=%(refname)',
              'refs/heads',
            ]).catch(() => '')
          ).trim()
        : '';
      if (!held || !wt.branch) {
        keep(`its commit ${wt.head.slice(0, 8)} is on no branch`);
        this.warnOnce(
          path,
          `${ref} is closed, but its worktree ${path} is on ${wt.branch ? 'a commit' : 'a detached HEAD'} ` +
            `${wt.head.slice(0, 8)} that no branch holds; left in place.`,
        );
        return;
      }
      // Again after the git calls: the task may have been reopened meanwhile, or a run that was
      // ending may still hold the folder.
      if (!this.closedLongEnough(ws, ref)) return;
      if (this.runsIn(path)) {
        keep('a run works in it');
        return;
      }
      const all = this.store.readJson<Record<string, ReclaimedWorktree>>(RECLAIMED_FILE, {});
      all[ref] = {
        path,
        branch: wt.branch,
        head: wt.head,
        at: new Date(this.now()).toISOString(),
        removing: true,
      };
      this.store.writeJson(RECLAIMED_FILE, all);
      await this.finishReclaim(ws, top, ref, true);
    } finally {
      this.reclaiming.delete(path);
    }
  }

  /** The task is done or parked, has been for `reclaim_after_minutes`, and no merge waits. */
  private closedLongEnough(ws: Workspace, ref: string): boolean {
    return this.notDue(ws, ref) === null;
  }

  /**
   * Why the task's worktree is not due for removal: the task is open, it closed less than
   * `reclaim_after_minutes` ago, or its merge waits. Null when it is due.
   */
  private notDue(ws: Workspace, ref: string): 'open' | 'recent' | 'merge' | null {
    let v: TaskView;
    try {
      v = ws.view(ref);
    } catch {
      return 'open';
    }
    if (v.status !== 'done' && v.status !== 'parked') return 'open';
    if (this.now() - Date.parse(v.updatedAt) < this.config.reclaim_after_minutes * 60_000) {
      return 'recent';
    }
    // A merge the planner already found nothing to do for never comes: waiting for it kept the
    // worktrees of approved tasks whose work was on the base already, for good.
    if (!this.mergeWaits(ws, ref) || this.merger.nothingToMerge(ref, v.lastEvent)) return null;
    return 'merge';
  }

  /**
   * Deletes the worktree a saved reclaim names, then notes on its task where the work is.
   * `checked`: `reclaimOne` checked it just now and holds the path. Otherwise this resumes a
   * removal a crash or a locked file cut off. While its record says `removing`, no run can start
   * in the folder ({@link reclaimHolds}), so it still holds what passed the checks minus what the
   * deletion took. It is checked anyway: no run inside, the same branch and commit, and nothing
   * in `git status` but deleted files. Otherwise swarmupd drops the removal and leaves the folder.
   * A task reopened meanwhile does not stop it: a half-deleted worktree is of no use to a run,
   * which gets a new one from the branch once this one is gone.
   */
  private async finishReclaim(
    ws: Workspace,
    top: string,
    ref: string,
    checked = false,
  ): Promise<void> {
    const rec = this.store.readJson<Record<string, ReclaimedWorktree>>(RECLAIMED_FILE, {})[ref];
    if (!rec?.removing) return;
    if (!checked) {
      if ([...this.reclaiming].some((p) => samePath(p, rec.path)) || this.runsIn(rec.path)) {
        return;
      }
      this.reclaiming.add(rec.path);
      this.emit('worktree', `${ref}: finishing the removal of ${rec.path}`);
    }
    try {
      if (!checked) {
        const changed = await this.changedSinceChecks(rec);
        if (changed) {
          const all = this.store.readJson<Record<string, ReclaimedWorktree>>(RECLAIMED_FILE, {});
          delete all[ref];
          this.store.writeJson(RECLAIMED_FILE, all);
          this.emit(
            'warn',
            `${ref}: swarmupd stopped removing the worktree ${rec.path}: ${changed}; left in place`,
          );
          return;
        }
      }
      if (!(await this.deleteTaskWorktree(top, rec.path))) return;
    } finally {
      if (!checked) this.reclaiming.delete(rec.path);
    }
    const all = this.store.readJson<Record<string, ReclaimedWorktree>>(RECLAIMED_FILE, {});
    all[ref] = { ...rec, removing: undefined };
    this.store.writeJson(RECLAIMED_FILE, all);
    this.emit('worktree', `${ref}: removed ${rec.path}; its work stays on branch ${rec.branch}`);
    this.safe(() =>
      ws.comment(
        ref,
        `${ref}: swarmupd removed the task's worktree \`${rec.path.replace(/\\/g, '/')}\`, ` +
          `closed and clean. Its work stays on branch \`${rec.branch}\` at ${rec.head.slice(0, 8)}; ` +
          'a reopened task gets the worktree again from that branch.',
      ),
    );
  }

  /**
   * Why the folder of a removal under way is no longer what passed the checks, or null when it
   * still is: gone or empty (the deletion got that far), or a worktree on the same branch and
   * commit with nothing in `git status` but deleted files. `deleteWorktree` deletes `.git` last,
   * so a folder it cut off is still a worktree git reads. A folder that is no worktree, or that
   * git cannot read, was replaced or damaged by something else: it stays.
   */
  private async changedSinceChecks(rec: ReclaimedWorktree): Promise<string | null> {
    // Checked without following it: through a link, git would read and swarmupd would delete
    // another folder.
    if (isLink(rec.path)) return 'its path is a junction or symlink now';
    let names: string[];
    try {
      names = readdirSync(rec.path);
    } catch {
      return existsSync(rec.path) ? 'swarmupd cannot read the folder' : null;
    }
    if (names.length === 0) return null;
    if (worktreeAt(rec.path) !== 'worktree') return 'it is no git worktree any more';
    let head: string;
    let branch: string;
    let status: string[];
    try {
      head = (await gitAsync(rec.path, ['rev-parse', 'HEAD'])).trim();
      branch = (
        await gitAsync(rec.path, ['symbolic-ref', '-q', '--short', 'HEAD']).catch(() => '')
      ).trim();
      status = (await gitAsync(rec.path, ['status', '--porcelain'])).split(/\r?\n/).filter(Boolean);
    } catch (err) {
      return `git cannot read it (${gitError(err)})`;
    }
    if (head !== rec.head || branch !== rec.branch) {
      return `it is on ${branch || 'a detached HEAD'} at ${head.slice(0, 8)} now`;
    }
    const other = status.find((l) => !/^( D|D |DD) /.test(l));
    return other ? `it has a change that is no deletion (${other.slice(3)})` : null;
  }

  /**
   * {@link deleteWorktree}, then forgets what swarmupd knew of the folder; false on failure. A
   * stop kills the deletion, so it never holds the stop (AO-0244); the next swarmupd finishes it.
   */
  private async deleteTaskWorktree(top: string, path: string): Promise<boolean> {
    try {
      await deleteWorktree(top, path, { signal: this.stopAbort.signal });
    } catch (err) {
      if (this.stopping) return false;
      this.warnOnce(path, `cannot remove the worktree ${path}: ${String(err)}; tries again later`);
      return false;
    }
    this.reclaimWarned.delete(path);
    // Folders inside it are no git checkout any more; a later worktree there is a new one.
    for (const dir of [...this.gitTops.keys()]) {
      if (insideDir(path, dir)) this.gitTops.delete(dir);
    }
    this.waitsMemo = null;
    return true;
  }

  /**
   * The names in each folder next to a writing run's checkout, so its wrap-up can name what
   * appeared there (AO-0230): the folder that holds the store checkout (unless that is a home,
   * temp or drive-root folder), and for a run in a task worktree, the store checkout and its `out/`.
   */
  private aroundSnapshot(top: string, storeTop?: string): Record<string, string[]> {
    const dirs: string[] = [];
    const parent = dirname(storeTop ?? top);
    // A home, temp or drive-root folder changes all the time for other reasons.
    const busy = [homedir(), tmpdir()].some((d) => samePath(parent, d));
    if (parent !== dirname(parent) && !busy) dirs.push(parent);
    if (storeTop) dirs.push(storeTop, join(storeTop, 'out'));
    const out: Record<string, string[]> = {};
    for (const d of dirs) {
      try {
        out[d] = readdirSync(d);
      } catch {
        // A folder that cannot be read is not watched.
      }
    }
    return out;
  }

  /** Paths that appeared in the folders of `r.around` since the run started; worktrees aside. */
  private strays(r: RunRecord): string[] {
    const found: string[] = [];
    for (const [dir, before] of Object.entries(r.around ?? {})) {
      const had = new Set(before);
      let names: string[];
      try {
        names = readdirSync(dir);
      } catch {
        continue;
      }
      for (const name of names) {
        if (had.has(name)) continue;
        // Task worktrees in `out/` are swarmupd's own.
        if (basename(dir) === 'out' && name.startsWith('wt-')) continue;
        found.push(join(dir, name));
      }
    }
    return found;
  }

  /**
   * True when the task's newest verdict approves it and swarmupd has not merged it yet. Like
   * `awaitsMerge` in core's fold, only a merge event or a `no_merge` note of swarmupd settles
   * it: after a note that the merge failed, the work is still not in the base, so the task's
   * worktree stays and the tasks blocked on it keep waiting (AO-0228).
   */
  private mergeWaits(ws: Workspace, ref: string): boolean {
    const after = this.afterApproval(ws, ref)?.wrote;
    return !!after && !after.some((e) => e.type === 'merge' || e.no_merge);
  }

  /**
   * The time of the newest verdict of a task whose root swarmupd merges, and what swarmupd wrote
   * after it, a note of a failed merge included; null when that verdict does not approve the
   * task.
   */
  /** @internal Used by the Merger. */
  afterApproval(ws: Workspace, ref: string) {
    const root = ref.slice(0, ref.lastIndexOf('/'));
    if (!this.config.merge[root]) return null;
    const { events } = ws.showEvents(ref);
    let at = events.length - 1;
    while (at >= 0 && events[at]!.type !== 'verdict') at--;
    const verdict = events[at];
    if (!verdict || verdict.verdict !== 'approve' || verdict.actor === MERGE_ACTOR) return null;
    return { at: verdict.at, wrote: events.slice(at + 1).filter((e) => e.actor === MERGE_ACTOR) };
  }

  /** Warns about a worktree swarmupd leaves in place, once per path and message. */
  private warnOnce(path: string, message: string): void {
    if (this.reclaimWarned.get(path) === message) return;
    this.reclaimWarned.set(path, message);
    this.emit('warn', message);
  }

  /**
   * Removes the scratch folders of runs that ended more than `scratch_days` ago (AO-0230), off the
   * event loop. A synchronous removal with retries held swarmupd and its API about a second for
   * each folder Windows refused (files a Codex sandbox session made, EPERM): 89 of them kept the
   * New task dialog waiting 100 s. A folder it cannot remove is warned about once and tried again
   * a day later.
   */
  private async pruneScratch(): Promise<void> {
    const dir = join(this.store.dir, 'scratch');
    let names: string[];
    try {
      names = await readdirAsync(dir);
    } catch {
      return;
    }
    // The scratch folder Git Bash mounts as `/tmp` stays: removing it breaks `/tmp` for every Git
    // Bash on the machine (see msys-tmp.ts). One already removed is made again.
    const pinned = await this.msysTmp();
    const kept =
      pinned && samePath(dirname(pinned), dir) ? basename(resolve(pinned)).toLowerCase() : null;
    if (kept && pinned && !names.some((n) => n.toLowerCase() === kept)) {
      try {
        mkdirSync(pinned, { recursive: true });
      } catch {
        // The next sweep tries again.
      }
    }
    const now = this.now();
    const cutoff = now - this.config.scratch_days * 24 * 3_600_000;
    for (const name of names) {
      if (this.stopping) return;
      if (name.toLowerCase() === kept) continue;
      const r = this.store.get(name);
      if (r?.status === 'running' || this.live.has(name) || this.ending.has(name)) continue;
      const path = join(dir, name);
      const tried = this.scratchStuck.get(path);
      if (tried !== undefined && now - tried < SCRATCH_RETRY_MS) continue;
      // A run swarmupd no longer has a record of counts from the folder's last change.
      let endedAt: number;
      try {
        endedAt = r?.ended_at ? Date.parse(r.ended_at) : (await statAsync(path)).mtimeMs;
      } catch {
        continue;
      }
      if (endedAt > cutoff) continue;
      try {
        await this.removeScratch(path);
        this.scratchStuck.delete(path);
      } catch (err) {
        if (tried === undefined) {
          this.emit(
            'warn',
            `cannot remove the scratch folder ${path}: ${String(err)}; swarmupd tries again in a day`,
          );
        }
        this.scratchStuck.set(path, now);
      }
    }
  }

  /**
   * Removes the kept artifacts of runs that ended more than `artifacts.keep_days` ago (W4), off
   * the event loop.
   */
  private async pruneArtifacts(): Promise<void> {
    await pruneRunArtifacts(
      this.store.dir,
      this.config.artifacts.keep_days,
      this.now(),
      (id) => {
        if (this.live.has(id) || this.ending.has(id)) return 'running';
        const r = this.store.get(id);
        if (!r) return undefined;
        if (r.status === 'running' || !r.ended_at) return 'running';
        return Date.parse(r.ended_at);
      },
      () => this.stopping,
    );
  }

  /**
   * Removes, off the event loop, the logs and process ledgers of runs that ended more than
   * `log_days` ago, and merge logs older than that. They grew for good before: about 3,000 run
   * logs and ledgers in two weeks. The run records stay.
   */
  private async pruneLogs(): Promise<void> {
    const cutoff = this.now() - this.config.log_days * 24 * 3_600_000;
    const dir = this.store.dir;
    for (const r of this.store.list()) {
      if (this.stopping) return;
      if (r.status === 'running' || !r.ended_at || Date.parse(r.ended_at) > cutoff) continue;
      if (this.live.has(r.id) || this.ending.has(r.id)) continue;
      for (const file of [join(dir, 'logs', `${r.id}.log`), join(dir, 'procs', `${r.id}.json`)]) {
        await rmAsync(file, { force: true }).catch(() => undefined);
      }
    }
    const merges = join(dir, 'merge', 'logs');
    let names: string[] = [];
    try {
      names = await readdirAsync(merges);
    } catch {
      return;
    }
    for (const name of names) {
      if (this.stopping) return;
      const file = join(merges, name);
      try {
        if ((await statAsync(file)).mtimeMs > cutoff) continue;
        await rmAsync(file, { force: true });
      } catch {
        // Gone already, or in use: the next sweep tries again.
      }
    }
  }

  /** The folder Git Bash mounts as `/tmp`, or null; looked up off the event loop. */
  msysTmp(): Promise<string | null> {
    return msysTmpDir();
  }

  /** Removes one scratch folder, off the event loop. */
  removeScratch(path: string): Promise<void> {
    return rmAsync(path, { recursive: true, force: true });
  }

  /**
   * Repairs each task store after Codex sandbox sessions (AO-0287, see `store-repair.ts`): makes
   * the files and folders the sandbox user owns again under the signed-in user, and removes the
   * stale locks a crashed session left, so the next session can write them. Runs in each
   * housekeeping sweep and after each Codex run ends; a call during a repair gets one more
   * repair after it, since the listing under way may have passed what the caller's run left.
   *
   * Stale temp files in `.ops/tmp` are named in the log, and deleted only when
   * `swarmupd.remove_stale_temp` is on. Each failure is logged once; the next repair tries again.
   */
  repairStores(): Promise<void> {
    if (!this.sandboxOwned || !this.config.repair_stores || this.stopping) {
      return Promise.resolve();
    }
    this.repairPending = false;
    if (this.repairing) {
      this.repairAgain = true;
      return this.repairing;
    }
    const list = this.sandboxOwned;
    const repair = (async () => {
      do {
        this.repairAgain = false;
        await this.repairStoresOnce(list);
      } while (this.repairAgain && !this.stopping);
    })()
      .catch((err: unknown) => {
        this.warnOnce('store-repair', `cannot repair the task stores: ${String(err)}`);
      })
      .finally(() => {
        this.repairing = undefined;
      });
    this.repairing = repair;
    return repair;
  }

  /**
   * Why a Codex run cannot start now, or null: a Codex run is in its wrap-up, which ends by
   * starting the repair of what its sandbox session left, or a repair is under way. Without the
   * hold, the next session starts on files and folders it cannot replace, and on folders the
   * repair moves. Two Codex runs that overlap are not repaired between. Helpers are not held:
   * their parent's session already runs.
   */
  private repairHold(): string | null {
    if (!this.sandboxOwned || !this.config.repair_stores) return null;
    const ending = [...this.ending.values()].find((r) => runtimeOf(r.agent) === 'codex');
    if (ending) {
      return (
        `swarmupd repairs the task stores once the Codex run ${ending.id} has ended; ` +
        'Codex runs start after that'
      );
    }
    return this.repairPending || this.repairing
      ? 'swarmupd repairs what Codex sessions left in the task stores; Codex runs start after that'
      : null;
  }

  private async repairStoresOnce(list: SandboxLister): Promise<void> {
    const roots = this.ws().roots;
    const owned = await list(
      roots.map((r) => r.dir),
      this.env,
    );
    for (const root of roots) {
      if (this.stopping) return;
      // A root inside another, such as a mirror in the Master Repo, takes its own entries.
      const mine = owned.filter((o) => {
        const at = roots
          .filter((r) => inside(o.path, r.dir))
          .sort((a, b) => b.dir.length - a.dir.length)[0];
        return at === root;
      });
      if (mine.length > 0) {
        // Under the git lock: a sync that ran meanwhile could commit a folder half moved.
        const res = await root.lockAsync('git', () => repairRoot(root, mine));
        if (res.files + res.dirs + res.locks > 0) {
          this.emit(
            'repair',
            `${root.name}: made ${res.files} file(s) and ${res.dirs} folder(s) of the Codex ` +
              `sandbox user again, removed ${res.locks} stale lock(s)`,
          );
        }
        for (const f of res.failed) {
          this.warnOnce(f.path, `cannot repair ${f.path} for the next Codex session: ${f.why}`);
        }
      }
      const stale = staleTempFiles(root, this.now());
      if (stale.length === 0) continue;
      const dir = join(root.opsDir, 'tmp');
      if (!this.config.remove_stale_temp) {
        this.warnOnce(
          dir,
          `${stale.length} temp file(s) older than an hour in ${dir}; nothing reads them. ` +
            'Set swarmupd.remove_stale_temp: true to have swarmupd delete such files',
        );
        continue;
      }
      let removed = 0;
      for (const path of stale) {
        try {
          rmSync(path, { force: true });
          removed += 1;
        } catch (err) {
          this.warnOnce(path, `cannot remove the stale temp file ${path}: ${String(err)}`);
        }
      }
      if (removed > 0) this.emit('repair', `${root.name}: removed ${removed} stale temp file(s)`);
    }
  }

  /**
   * A run in `cwd` must not use a data root found from its folder when that root is a copy of
   * one swarmupd knows: a task worktree holds the store as of its branch (AO-0168). Returns the
   * name of the root it copies, or null when `cwd` holds no such copy.
   */
  private rootCopyAt(ws: Workspace, cwd: string): string | null {
    const local = findRootUp(cwd);
    if (!local || ws.roots.some((r) => samePath(r.dir, local))) return null;
    const name = rootNameOf(local);
    return name && ws.roots.some((r) => r.name === name) ? name : null;
  }

  /** `gitTop`, remembered per folder once found, since wake planning asks for it every tick. */
  private gitTopOf(dir: string): string | null {
    const known = this.gitTops.get(dir);
    // A worktree someone removed is no checkout any more (AO-0230).
    if (known && existsSync(known)) return known;
    if (known) this.gitTops.delete(dir);
    const top = gitTop(dir);
    if (top) this.gitTops.set(dir, top);
    return top;
  }

  /**
   * {@link gitTopOf} with git off the event loop, so later `gitTopOf` calls for `dir` find it
   * remembered. A swarmupd that just started knows no top yet, and a resumed or adopted run's
   * wrap-up asked git for each one synchronously (AO-0205).
   */
  private async gitTopAsync(dir: string): Promise<string | null> {
    const known = this.gitTops.get(dir);
    if (known && existsSync(known)) return known;
    if (known) this.gitTops.delete(dir);
    let top: string;
    try {
      top = (await execOffThread('git', ['rev-parse', '--show-toplevel'], { cwd: dir }))
        .trim()
        .replace(/\//g, process.platform === 'win32' ? '\\' : '/');
    } catch {
      return null;
    }
    if (!top) return null;
    this.gitTops.set(dir, top);
    return top;
  }

  /**
   * The folder of a root's code: `swarmupd.code.<root>` when its store is a repo of its own
   * (AO-0252), else the root's own folder, whose git top is then the code checkout.
   */
  private codeDirOf(root: Pick<Root, 'name' | 'dir'>): string {
    const code = this.config.code[root.name];
    return resolve(code ?? root.dir);
  }

  /** The checkout of a root's code (see {@link codeDirOf}), or null when it is no git checkout. */
  /** @internal Used by the Merger. */
  codeTopOf(root: Pick<Root, 'name' | 'dir'>): string | null {
    return this.gitTopOf(this.codeDirOf(root));
  }

  /** {@link codeTopOf} with git off the event loop. */
  private codeTopAsync(root: Pick<Root, 'name' | 'dir'>): Promise<string | null> {
    return this.gitTopAsync(this.codeDirOf(root));
  }

  /**
   * The folder whose `.swarmup/map/` is a root's project map, with git off the event loop: its
   * code checkout, else the folder its task store is in (a project with no repo).
   */
  async mapTopOf(root: Pick<Root, 'name' | 'dir'>): Promise<string> {
    const dir = this.codeDirOf(root);
    return (await this.gitTopAsync(dir)) ?? (basename(dir) === '.swarmup' ? dirname(dir) : dir);
  }

  /** Whether `top` is the git checkout a task store is in (not only a code checkout). */
  /** @internal Used by the Merger. */
  holdsStore(top: string): boolean {
    return this.ws().roots.some((r) => {
      const t = this.gitTopOf(resolve(r.dir));
      return t !== null && samePath(t, top);
    });
  }

  /** Why a schedule's run cannot start now, or null. */
  private scheduleBlocker(ws: Workspace, s: ScheduleConfig): string | null {
    const def = ws.agent(s.agent);
    const inactive = roleInactive(def);
    if (inactive) return inactive;
    const found = s.task ? ws.resolve(s.task) : undefined;
    const root = found?.root.name;
    // The folder launch uses: a code task's worktree (AO-0168), else the checkout.
    const wt = found
      ? this.codeWorktree(ws, s.agent, root, found.id, ws.view(`${root}/${found.id}`).meta.type)
      : null;
    return this.blocker(s.agent, this.projectOf(ws, s.task), {
      cwd: wt ? wt.path : this.checkoutOf(ws, s.agent, root),
      task: s.task,
      def,
    });
  }

  /**
   * The model a run of `agent` would use, unchecked, for the usage pause: the agent's in Settings,
   * else its role file's, else the provider's; undefined for the provider's default. `default`
   * picks none, as in {@link runModel}.
   */
  runModelOf(agent: string, def?: AgentDef | null): string | undefined {
    return (
      ownModel(this.config.agents[agent]?.model) ??
      ownModel(def ? agentRuntimeValues(def, runtimeOf(agent)).model : undefined) ??
      ownModel(this.config.runtimes[runtimeOf(agent)]?.model)
    );
  }

  /** The project a run counts against: the task's project, else its root's default project. */
  projectOf(ws: Workspace, ref?: string): string {
    if (ref) {
      const v = ws.view(ref);
      return v.meta.project ?? v.root;
    }
    return ws.roots[0]?.projectName() ?? 'default';
  }

  /**
   * What swarmupd knows about each provider's usage allowance, with whether it pauses new runs, and
   * whether it is signed out (AO-0154).
   */
  usageReport(): Record<string, ProviderReport> {
    const out: Record<string, ProviderReport> = {};
    const providers = new Set([...Object.keys(this.config.runtimes), ...Object.keys(this.usage)]);
    const live = this.liveRecords();
    for (const p of providers) {
      const u = this.usage[p] ?? { windows: {}, updated_at: 0 };
      const rc = this.config.runtimes[p];
      const pauseAt = rc?.pause_at ?? this.config.usage_pause_at;
      const so = this.signIn[p]?.out;
      const usage = pauseReport(
        p,
        this.usage[p],
        pauseAt,
        this.now(),
        rc?.model,
        modelWindows(p, rc?.model_windows),
      );
      out[p] = {
        ...u,
        window_models: usage.window_models,
        main_windows: usage.main_windows,
        model_paused: usage.model_paused,
        paused: rc?.paused
          ? `${p} is paused in Settings`
          : (this.signedOutPause(p, live) ?? usage.paused ?? this.backoffPause(p)),
        live: live.filter((r) => runtimeOf(r.agent) === p).length,
        ...(so ? { signed_out: signedOutView(p, so) } : {}),
      };
    }
    return out;
  }

  // ---- Signed out (AO-0154) --------------------------------------------------------------------

  /** The provider's signed-out state, or null while it is signed in. */
  signedOut(provider: string): SignedOut | null {
    return this.signIn[provider]?.out ?? null;
  }

  private saveSignIn(): void {
    this.store.writeJson(SIGN_IN_FILE, this.signIn);
    this.emit('signin');
  }

  /**
   * Why no run of the provider starts now because it is signed out, or null. Without a sign-in
   * check swarmupd can use, one run an hour may start to try the sign-in, when none of the provider
   * is live or planned (`live`).
   */
  private signedOutPause(provider: string, live: PlannedRun[]): string | null {
    if (this.startChecks.has(provider)) return `swarmupd checks whether ${provider} is signed in`;
    const out = this.signIn[provider]?.out;
    if (!out) return null;
    if (
      out.no_check &&
      this.now() >= out.next &&
      !live.some((r) => runtimeOf(r.agent) === provider)
    ) {
      return null;
    }
    return signedOutText(provider, out, this.now());
  }

  /** The status command that checks the provider's sign-in, or null when it has none. */
  private signInCheck(provider: string): { file: string; args: string[] } | null {
    const rc = this.config.runtimes[provider];
    if (!rc || rc.sign_in_check === false) return null;
    const check = rc.sign_in_check ?? SIGN_IN_CHECKS[provider];
    const file = check ? resolveCommand(rc.command, this.env) : null;
    // `args` go first, as for a run: a wrapped runtime such as `wsl claude` checks the wrapped CLI.
    return check && file ? { file, args: [...(rc.args ?? []), ...check] } : null;
  }

  /**
   * Notes that the provider is signed out: from a run that could not sign in, or from a sign-in
   * check. swarmupd starts no run of it until it is signed in again. The human hears of it once:
   * after the sign-in check that follows a failed run says how swarmupd resumes.
   */
  private markSignedOut(provider: string, how: 'run' | 'check', r?: RunRecord): void {
    const now = this.now();
    const st = (this.signIn[provider] ??= {});
    if (st.out) {
      // A trial run, or one that was live before, could not sign in either.
      if (st.out.no_check) st.out.next = now + SIGNED_OUT_TRY_MINUTES * 60_000;
      this.saveSignIn();
      return;
    }
    // The check said "signed in" a moment ago, and a run still could not sign in.
    const doubt = st.cleared?.by === 'check' && now - st.cleared.at < CHECK_DOUBT_MS;
    if (doubt && how === 'run') st.check_unreliable = true;
    const noCheck = !this.signInCheck(provider) || st.check_unreliable === true;
    st.out = {
      since: now,
      ...(r ? { run: r.id } : {}),
      ...(r?.task && r.root ? { task: `${r.root}/${r.task}` } : {}),
      // The same spell as the one a check ended a moment ago: the human already knows.
      told: doubt ? (st.cleared?.told ?? false) : false,
      ...(noCheck ? { no_check: true } : {}),
      next: now + (noCheck ? SIGNED_OUT_TRY_MINUTES : SIGN_IN_CHECK_MINUTES) * 60_000,
    };
    delete st.cleared;
    this.backoff.delete(provider);
    this.saveSignIn();
    this.emit(
      'warn',
      `${provider} is signed out${r ? ` (run ${r.id} could not sign in)` : ''}; no new ${provider} runs until it is signed in`,
    );
    // After a failed run, the check runs first, so the notice says how swarmupd goes on.
    if (how === 'run' && !noCheck) void this.checkSignIn(provider);
    else this.tellSignedOut(provider);
  }

  /** Ends the provider's signed-out state; true if it was signed out. */
  private clearSignedOut(provider: string, by: 'check' | 'run' | 'resume'): boolean {
    const st = this.signIn[provider];
    if (!st?.out) return false;
    st.cleared = { at: this.now(), by, told: st.out.told };
    delete st.out;
    this.saveSignIn();
    const how = { check: 'its sign-in check says so', run: 'a run worked', resume: 'resumed' }[by];
    this.emit('warn', `${provider} is signed in again (${how}); its runs start again`);
    return true;
  }

  /**
   * Starts runs of signed-out providers again, or of `provider` only: the app's **Resume** and
   * `swarmup daemon resume`. Clears failed-start waits too. Returns the providers it resumed.
   */
  resumeSignIn(provider?: string): string[] {
    const names = provider ? [provider] : Object.keys(this.signIn);
    const resumed = names.filter((p) => this.clearSignedOut(p, 'resume'));
    for (const p of provider ? [provider] : [...this.backoff.keys()]) this.backoff.delete(p);
    return resumed;
  }

  /**
   * Runs the provider's sign-in check, which sends no prompt, and acts on its answer. Checks run
   * one at a time per provider; never throws.
   */
  async checkSignIn(provider: string): Promise<void> {
    if (this.signInChecking.has(provider)) return;
    const check = this.signInCheck(provider);
    let answer: SignInAnswer = 'unknown';
    this.signInChecking.add(provider);
    try {
      if (check) {
        const env = runEnv(this.env, {});
        dropEnv(env, this.config.runtimes[provider]?.unset_env ?? []);
        // `stop` ends the check; `close` waits for it.
        const running = runSignInCheck(
          check.file,
          check.args,
          env,
          SIGN_IN_CHECK_TIMEOUT_MS,
          this.stopAbort.signal,
        );
        this.signInRuns.add(running);
        try {
          answer = await running;
        } finally {
          this.signInRuns.delete(running);
        }
      }
    } finally {
      this.signInChecking.delete(provider);
      this.startChecks.delete(provider);
    }
    if (this.stopping || this.closed) return;
    this.safe(() => this.takeSignInAnswer(provider, answer));
  }

  private takeSignInAnswer(provider: string, answer: SignInAnswer): void {
    const st = this.signIn[provider];
    const out = st?.out;
    const now = this.now();
    if (answer === 'out') {
      if (!out) return this.markSignedOut(provider, 'check');
      out.next = now + SIGN_IN_CHECK_MINUTES * 60_000;
      this.saveSignIn();
      return this.tellSignedOut(provider);
    }
    if (!out) return;
    if (answer === 'in' && !st.check_unreliable) {
      this.clearSignedOut(provider, 'check');
      return;
    }
    // No answer swarmupd can use: one run an hour tries the sign-in instead.
    if (!out.no_check) {
      out.no_check = true;
      out.next = now + SIGNED_OUT_TRY_MINUTES * 60_000;
      this.saveSignIn();
    }
    this.tellSignedOut(provider);
  }

  /** Each tick: checks the sign-in of each signed-out provider whose check is due. */
  private signInTick(): void {
    const now = this.now();
    for (const [p, st] of Object.entries(this.signIn)) {
      const out = st.out;
      if (!out || out.no_check || now < out.next) continue;
      out.next = now + SIGN_IN_CHECK_MINUTES * 60_000;
      void this.checkSignIn(p);
    }
  }

  /**
   * At start: checks the sign-in of each provider an agent runs on, and starts none of its runs
   * until the check answers, so an expired session does not start a burst of failing runs.
   */
  private startSignInChecks(): void {
    const agents = [...Object.keys(this.config.agents), this.config.chat.agent];
    for (const p of Object.keys(this.config.runtimes)) {
      if (!agents.some((a) => runtimeOf(a) === p) || !this.signInCheck(p)) continue;
      this.startChecks.add(p);
      void this.checkSignIn(p);
    }
  }

  /**
   * Tells the human once per signed-out spell, in their inbox (a mention, which the desktop app
   * shows as a notification) and through the app's banner: which provider, how to sign in, how
   * swarmupd resumes, and which reviews wait for it.
   */
  private tellSignedOut(provider: string): void {
    const out = this.signIn[provider]?.out;
    if (!out || out.told) return;
    out.told = true;
    this.saveSignIn();
    this.safe(() => {
      const ws = this.ws(RUNTIME_ACTOR);
      const human = this.user.me ?? ws.roots[0]?.config.human;
      if (!human) return;
      const how = out.run
        ? `run ${out.run}${out.task ? ` on ${out.task}` : ''} could not sign in`
        : 'its sign-in check says so';
      const resume = out.no_check
        ? `swarmupd cannot check the sign-in without a run, so it starts one ${provider} run an hour, next at ${clock(out.next)}`
        : `swarmupd checks the sign-in every ${SIGN_IN_CHECK_MINUTES} minutes and starts ${provider} runs again by itself`;
      const reviews = ws
        .list()
        .filter(
          (v) =>
            v.status === 'needs-review' &&
            v.reviewer !== null &&
            !isHuman(v.reviewer) &&
            runtimeOf(v.reviewer) === provider,
        )
        .map((v) => v.meta.id);
      const text =
        `${provider} is signed out on this PC: ${how}. swarmupd starts no ${provider} runs until you ` +
        `sign in again: ${signInSteps(provider)}. ${resume}; to resume now, click **Resume** in ` +
        'the app or run `swarmup daemon resume`.' +
        (reviews.length > 0
          ? ` Reviews that wait for ${provider}: ${reviews.join(', ')}. Options: ` +
            `${this.holdOptions(provider, { text: '', signedOut: true }, reviews.length)}.`
          : '');
      ws.post(DIRTY_CHANNEL, text, { to: [human], task: out.task });
    });
  }

  /**
   * Hands a task owned by name by an agent of a signed-out provider, such as the author a review
   * sent back, to the same role on another provider once the provider has been signed out for
   * `signed_out_handoff_minutes`. Work that has a worktree goes to no provider that cannot
   * commit there (AO-0155). Work owned by `*:<role>` needs none of this: the wake plan already
   * passes over a signed-out provider. A plan task goes only to an agent its plan's owner allows
   * (AO-0327): a handoff to any other is refused, on every tick, so swarmupd does not try it.
   */
  private signedOutHandoffs(): void {
    const minutes = this.config.signed_out_handoff_minutes;
    if (minutes <= 0) return;
    const now = this.now();
    const grace = minutes * 60_000;
    const out = new Map<string, number>();
    for (const [p, st] of Object.entries(this.signIn)) {
      if (st.out && now - st.out.since >= grace) out.set(p, st.out.since);
    }
    if (out.size === 0) return;
    const ws = this.ws(RUNTIME_ACTOR);
    const waking = this.wakingAgents().filter((a) => !roleInactive(ws.agent(a)));
    const live = this.liveRecords();
    for (const v of ws.list()) {
      const owner = v.owner;
      if (v.status !== 'todo' || v.claimedBy || !owner || isHuman(owner) || isWildcard(owner))
        continue;
      const from = runtimeOf(owner);
      const since = out.get(from);
      if (since === undefined) continue;
      // The grace counts from when this task began to wait: a send-back to the signed-out
      // provider's agent waits its full grace too.
      const todoAt = v.todoSince ? Date.parse(v.todoSince) : NaN;
      if (Number.isFinite(todoAt) && now - todoAt < grace) continue;
      if (live.some((r) => r.root === v.root && r.task === v.meta.id)) continue;
      const role = roleOf(owner);
      const worktree = this.taskWorktree(ws, v);
      const reviewer = v.delegation?.review ?? v.meta.review;
      const planOwner = planOwnerOf(v, ws.roots);
      const order = roleLimits(this.config, role).providers;
      const rank = (a: string): number => {
        const i = order.indexOf(runtimeOf(a));
        return i < 0 ? order.length : i;
      };
      const to = waking
        .filter((a) => roleOf(a) === role && runtimeOf(a) !== from)
        .filter((a) => !this.signIn[runtimeOf(a)]?.out)
        .filter((a) => !(reviewer && !isHuman(reviewer) && runtimeOf(reviewer) === runtimeOf(a)))
        .filter((a) => !planOwner || ownerMatches(planOwner, a))
        .sort((a, b) => rank(a) - rank(b))[0];
      if (!to) continue;
      const where = worktree
        ? `Its work is on branch \`${worktree.branch ?? '(detached HEAD)'}\` in the worktree \`${worktree.path}\`.`
        : 'swarmupd found no worktree for it; its events name the branch, if any.';
      const note =
        `${v.meta.id}: ${from} is signed out on this PC since ${clock(since)}, so ${owner} cannot ` +
        `work on it; swarmupd hands it to ${to} after ${minutes} min. ${where} Go on from the ` +
        'latest checkpoint and comments.';
      this.safe(() => {
        ws.handoff(`${v.root}/${v.meta.id}`, to, note);
        this.emit(
          'warn',
          `${v.root}/${v.meta.id}: handed from ${owner} to ${to}; ${from} is signed out`,
        );
      });
    }
  }

  // ---- Providers that cannot run (AO-0341) ---------------------------------------------------

  /**
   * Why no run of the provider can start for a while, or null: paused for usage or signed out.
   * A pause in Settings, a full `max_live` or a start backoff are not holds: a person chose the
   * first, and the others clear on their own within minutes. A model-scoped window is a provider
   * hold only when it holds every waking, active agent of that provider (AO-0362, AO-0368).
   */
  providerHold(provider: string): ProviderHold | null {
    const now = this.now();
    const out = this.signIn[provider]?.out;
    if (out) return { text: signedOutText(provider, out, now), signedOut: true };
    const rc = this.config.runtimes[provider];
    if (!rc) return null;
    const waking = Object.entries(this.config.agents)
      .filter(([a, cfg]) => runtimeOf(a) === provider && cfg.wake)
      .map(([a]) => a);
    const ws = waking.length > 0 ? this.ws() : null;
    const agents = ws ? waking.filter((a) => !roleInactive(ws.agent(a))) : [];
    const models =
      agents.length > 0 ? agents.map((a) => this.runModelOf(a, ws!.agent(a))) : [rc.model];
    let first: ReturnType<typeof usageHold> = null;
    for (const model of new Set(models)) {
      const usage = usageHold(
        provider,
        this.usage[provider],
        rc.pause_at ?? this.config.usage_pause_at,
        now,
        { model, windows: modelWindows(provider, rc.model_windows) },
      );
      // At least one waking, active agent can still run, so this is not a provider-wide hold.
      // The agents whose models use the window still wait in `blocker` (AO-0342).
      if (!usage) return null;
      first ??= usage;
    }
    return first ? { text: first.text, until: first.until, signedOut: false } : null;
  }

  /** When the provider's hold began: its sign-out, else when swarmupd first saw the pause. */
  private holdSince(provider: string, hold: ProviderHold): number {
    const out = this.signIn[provider]?.out;
    if (hold.signedOut && out) return out.since;
    return this.holds[provider]?.since ?? this.now();
  }

  /** `fallback: claude paused until 2026-11-18 17:00 UTC`, without the `fallback: ` part. */
  private holdReason(provider: string, hold: ProviderHold): string {
    if (hold.signedOut)
      return `${provider} signed out since ${clock(this.holdSince(provider, hold))}`;
    return `${provider} paused${hold.until ? ` until ${clock(hold.until)}` : ''}`;
  }

  /**
   * Notes when each provider's hold began and ends it once the provider can run again, then
   * tells the person of a new usage pause that leaves work waiting (`tellHold`).
   */
  private trackHolds(): void {
    let changed = false;
    const now = this.now();
    const providers = new Set([...Object.keys(this.config.runtimes), ...Object.keys(this.holds)]);
    for (const p of providers) {
      const hold = this.providerHold(p);
      if (!hold && this.holds[p]) {
        delete this.holds[p];
        changed = true;
      } else if (hold && !this.holds[p]) {
        const out = this.signIn[p]?.out;
        this.holds[p] = { since: hold.signedOut && out ? out.since : now };
        changed = true;
      }
    }
    for (const p of Object.keys(this.holds)) {
      const hold = this.providerHold(p);
      if (hold && !this.holds[p]!.told && this.tellHold(p, hold)) changed = true;
    }
    if (changed) this.store.writeJson(HOLDS_FILE, this.holds);
  }

  /** Open reviews that wait for an agent reviewer of the provider, as task ids. */
  private reviewsWaitingOn(views: TaskView[], provider: string): string[] {
    return views
      .filter(
        (v) =>
          v.status === 'needs-review' &&
          v.reviewer !== null &&
          !isHuman(v.reviewer) &&
          runtimeOf(v.reviewer) === provider,
      )
      .map((v) => v.meta.id);
  }

  /** Open work owned by name by an agent of the provider, which no other provider takes. */
  private workWaitingOn(views: TaskView[], provider: string): string[] {
    return views
      .filter(
        (v) =>
          v.status === 'todo' &&
          !v.claimedBy &&
          v.owner !== null &&
          !isHuman(v.owner) &&
          !isWildcard(v.owner) &&
          runtimeOf(v.owner) === provider,
      )
      .map((v) => v.meta.id);
  }

  /** What the person can do about a hold, and when the review fallback moves its reviews. */
  private holdOptions(provider: string, hold: ProviderHold, reviews: number): string {
    const hours = this.config.review_fallback_hours;
    const pauseAt = this.config.runtimes[provider]?.pause_at ?? this.config.usage_pause_at;
    const wait = hold.signedOut
      ? `sign ${provider} in again (${signInSteps(provider)})`
      : `wait until ${hold.until ? clock(hold.until) : 'the window resets'}`;
    const raise = hold.signedOut
      ? null
      : `raise \`pause_at\` for ${provider} in Settings (now ${Math.round(pauseAt * 100)}%)`;
    const fallback =
      reviews === 0
        ? null
        : hours > 0
          ? `let swarmupd move the reviews to a reviewer of the author's provider, which it does ` +
            `${hours} h after the pause or the request, whichever is later (\`review_fallback_hours\` is ${hours}; 0 turns it off)`
          : 'fall back: set **Review fallback (h)** (`review_fallback_hours`) above 0 in Settings, ' +
            "and swarmupd moves the reviews to a reviewer of the author's provider";
    return [wait, raise, fallback].filter((o): o is string => o !== null).join('; ');
  }

  /**
   * Tells the person once per usage pause, in their Inbox, when the pause leaves reviews or work
   * waiting: which provider, until when, which tasks, and the options. A sign-out has its own
   * note (`tellSignedOut`). True once told.
   */
  private tellHold(provider: string, hold: ProviderHold): boolean {
    if (hold.signedOut) return false;
    const ws = this.ws(RUNTIME_ACTOR);
    const human = this.user.me ?? ws.roots[0]?.config.human;
    if (!human) return false;
    const views = ws.list();
    const reviews = this.reviewsWaitingOn(views, provider);
    const work = this.workWaitingOn(views, provider);
    if (reviews.length === 0 && work.length === 0) return false;
    const waiting = [
      reviews.length > 0 ? `${count(reviews.length, 'review')} (${reviews.join(', ')})` : null,
      work.length > 0 ? `${count(work.length, 'task')} for its agents (${work.join(', ')})` : null,
    ]
      .filter((w): w is string => w !== null)
      .join(' and ');
    const text =
      `${hold.text}. ${waiting} wait for ${provider} and do not hold other work. ` +
      `Options: ${this.holdOptions(provider, hold, reviews.length)}.`;
    ws.post(DIRTY_CHANNEL, text, { to: [human] });
    this.holds[provider]!.told = true;
    this.emit('warn', text);
    return true;
  }

  /**
   * Moves a review that waits for an agent reviewer of a provider that cannot run to the same
   * role on the author's provider, once the provider has been held for `review_fallback_hours`
   * and the review has waited as long. A reviewer the task names (its delegation's or its plan
   * item's) stays: a person chose it.
   */
  private reviewFallbacks(): void {
    const hours = this.config.review_fallback_hours;
    if (!(hours > 0)) return;
    const grace = hours * 3_600_000;
    const now = this.now();
    const ws = this.ws(RUNTIME_ACTOR);
    const waking = this.wakingAgents().filter((a) => !roleInactive(ws.agent(a)));
    for (const v of ws.list()) {
      const reviewer = v.reviewer;
      const req = v.lastReview;
      if (v.status !== 'needs-review' || !reviewer || !req || req.fallback) continue;
      if (isHuman(reviewer) || isWildcard(reviewer)) continue;
      if (v.delegation?.review || v.meta.review) continue;
      const from = runtimeOf(reviewer);
      const hold = this.providerHold(from);
      if (!hold) continue;
      const asked = Date.parse(req.at);
      const since = Math.max(this.holdSince(from, hold), Number.isFinite(asked) ? asked : 0);
      if (now - since < grace) continue;
      if (isHuman(req.actor)) continue;
      const mine = runtimeOf(req.actor);
      if (mine === from || this.providerHold(mine)) continue;
      const to = waking.find((a) => roleOf(a) === roleOf(reviewer) && runtimeOf(a) === mine);
      if (!to) continue;
      const reason = this.holdReason(from, hold);
      const body =
        `fallback: ${reason}. ${v.meta.id} waited ${hours} h for ${reviewer}, so swarmupd moves ` +
        `the review to ${to}, a reviewer of the author's provider. The request stays ` +
        `${v.meta.id}#${req.event} by ${req.actor}; the verdict notes the fallback. ` +
        '`review_fallback_hours: 0` turns this off.';
      this.safe(() => {
        ws.reviewFallback(`${v.root}/${v.meta.id}`, to, reason, body);
        this.emit(
          'warn',
          `${v.root}/${v.meta.id}: review moved from ${reviewer} to ${to}; ${reason}`,
        );
      });
    }
  }

  /** The linked worktree a task's work is in (`out/wt-<id>` or a branch naming the id), or null. */
  private taskWorktree(ws: Workspace, v: TaskView): { path: string; branch: string | null } | null {
    const root = ws.roots.find((r) => r.name === v.root);
    const top = root ? this.codeTopOf(root) : null;
    if (!top) return null;
    let list: Array<{ path: string; branch: string | null }>;
    try {
      list = this.checkout(top).worktrees();
    } catch {
      return null;
    }
    const id = v.meta.id.toLowerCase();
    return (
      list.find(
        (w) =>
          !samePath(w.path, top) &&
          (basename(w.path).toLowerCase().includes(id) ||
            (w.branch ?? '').toLowerCase().includes(id)),
      ) ?? null
    );
  }

  /** Takes new usage readings from a run's output into the usage state. */
  private readUsage(l: LiveRun): void {
    const provider = runtimeOf(l.record.agent);
    let reading: ProviderUsage | null = null;
    if (l.meter.rateLimitSeen !== (l.rateLimitsRead ?? 0)) {
      l.rateLimitsRead = l.meter.rateLimitSeen;
      reading = claudeUsage(l.meter.rateLimit, this.now());
    } else if (l.meter.threadId) {
      l.rollout ??= findRollout(codexHome(this.env), l.meter.threadId) ?? undefined;
      if (l.rollout) reading = codexUsage(lastCodexLimits(l.rollout), this.now());
    }
    if (l.meter.limitHits !== (l.limitHitsRead ?? 0)) {
      l.limitHitsRead = l.meter.limitHits;
      // A reset the provider named wins; the cooldown only covers an error without one, and
      // never shortens a refusal already known.
      const known = reading?.limited_until ?? this.usage[provider]?.limited_until ?? 0;
      const until =
        l.meter.limitHit?.resetsAt ??
        (reading?.limited_until ||
          Math.max(known, this.now() + this.config.usage_cooldown_minutes * 60_000));
      reading = { ...(reading ?? { windows: {} }), limited_until: until, updated_at: this.now() };
      this.emit(
        'warn',
        `run ${l.record.id}: ${provider} hit its usage limit; no new ${provider} runs until ${new Date(until).toISOString()}`,
      );
    }
    if (!reading) return;
    this.usage[provider] = mergeUsage(this.usage[provider], reading);
    this.store.writeJson('usage.json', this.usage);
  }

  /** Why no new run of the provider starts now after its failed starts, or null (AO-0150). */
  private backoffPause(provider: string): string | null {
    const b = this.backoff.get(provider);
    if (!b || b.until <= this.now()) return null;
    return (
      `${provider} runs ended with an error within ${FAST_FAIL_MS / 1000} s ${b.failures} ` +
      `time(s) in a row; next try at ${clock(b.until)}`
    );
  }

  /**
   * A run that could not sign in puts its provider in the signed-out state (AO-0154). A run that
   * ended with an error within `FAST_FAIL_MS` counts as a failed start of its runtime, and swarmupd
   * waits longer before each next run (AO-0150); without this, an expired sign-in made swarmupd
   * start and release a run every tick for hours. A run that works clears the count, and the
   * signed-out state when it started after it. A usage limit has its own pause (`readUsage`) and
   * counts as neither. A chat turn can fail at once on its own session, so it never counts as a
   * failed start.
   */
  private noteRunHealth(l: LiveRun, r: RunRecord): void {
    if (l.meter.limitHits > 0 || r.reason === 'lost') return;
    const provider = runtimeOf(r.agent);
    if (l.meter.authFailed) {
      this.markSignedOut(provider, 'run', r);
      return;
    }
    const ms = Date.parse(r.ended_at ?? r.started_at) - Date.parse(r.started_at);
    const quick = ms < FAST_FAIL_MS;
    if (!(r.reason === 'exit' && r.exit !== 0 && quick && !r.chat)) {
      // A run stopped soon after its start, such as by a person, says nothing either way.
      if (r.exit === 0 || !quick) {
        this.backoff.delete(provider);
        const out = this.signIn[provider]?.out;
        // A run that was live before the sign-in failed proves nothing about it now.
        if (out && Date.parse(r.started_at) >= out.since) this.clearSignedOut(provider, 'run');
      }
      return;
    }
    const prev = this.backoff.get(provider);
    const failures = (prev?.failures ?? 0) + 1;
    const stopped = failures >= BACKOFF_STOP;
    const minutes = stopped ? BACKOFF_STOPPED_MINUTES : BACKOFF_MINUTES[failures - 1]!;
    const b: RuntimeBackoff = {
      failures,
      until: this.now() + minutes * 60_000,
      told: prev?.told ?? false,
    };
    this.backoff.set(provider, b);
    this.emit(
      'warn',
      `run ${r.id}: ${provider} ended with exit ${r.exit ?? '-'} after ${ms} ms; no new ${provider} runs until ${clock(b.until)}`,
    );
    if (stopped && !b.told) {
      b.told = true;
      this.tellStopped(provider, b, r);
    }
  }

  /** Tells the human once that a runtime's runs keep failing at once, and what to do. */
  private tellStopped(provider: string, b: RuntimeBackoff, r: RunRecord): void {
    this.safe(() => {
      const ws = this.ws(RUNTIME_ACTOR);
      const human = this.user.me ?? ws.roots[0]?.config.human;
      if (!human) return;
      const task = r.task && r.root ? `${r.root}/${r.task}` : undefined;
      const what = `ended with an error within ${FAST_FAIL_MS / 1000} s ${b.failures} times in a row`;
      const fix = `Check the log of run ${r.id} with \`swarmup logs ${r.id}\``;
      const text =
        `${task ?? 'opsd'}: ${provider} runs ${what}; the last was run ${r.id}. ` +
        `swarmupd starts the next ${provider} run at ${clock(b.until)}, then once an hour until one ` +
        `works. ${fix}; to try again sooner, pause and resume ${provider} in Settings or ` +
        `restart swarmupd.`;
      ws.post(DIRTY_CHANNEL, text, { to: [human], task });
    });
  }

  /** Every run, newest first; with `live`, the running ones only. */
  runs(opts: { live?: boolean } = {}): RunRecord[] {
    if (opts.live) {
      // Every running record is in `live` once `adopt` ran, so the store is not read: with
      // 1,500 runs on disk that took ~85 ms per call, and the app asks for live runs and health
      // several times per refresh (AO-0164).
      return [...this.live.values()]
        .map((l) => l.record)
        .filter((r) => r.status === 'running')
        .sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    }
    return this.store.list().map((r) => this.live.get(r.id)?.record ?? r);
  }

  run(id: string): RunRecord {
    const r = this.live.get(id)?.record ?? this.store.get(id);
    if (!r) throw new OpsError(`no run ${id}`, 2);
    return r;
  }

  /** The run's record while it is live, or undefined once it ended or when swarmupd never ran it. */
  liveRun(id: string): RunRecord | undefined {
    return this.live.get(id)?.record;
  }

  liveFor(agent: string): RunRecord | undefined {
    return [...this.live.values()].find((l) => l.record.agent === agent)?.record;
  }

  // ---- Launch and end ------------------------------------------------------------------------

  /**
   * {@link launch} for the API: reads the checkouts first, off the event loop, as a tick does,
   * so the launch runs no git in a checkout opsd has seen before (AO-0215).
   */
  async launchFresh(req: LaunchRequest): Promise<RunRecord> {
    if (req.review && req.task && !req.chat) {
      try {
        const ws = this.ws();
        const found = ws.resolve(req.task);
        await this.readTestChangesOf(ws, `${found.root.name}/${found.id}`, null);
      } catch {
        // The launch names what is wrong with the task; the run starts without the list.
      }
    }
    if (needsReleases(req.agent)) await this.releasesTick();
    if (req.defsRef !== undefined && !req.defsSnapshot) req = await this.withDefsSnapshot(req);
    // A `from_ref` variant, named or picked by an experiment, reads its ref off the event loop.
    if (req.defsRef === undefined && !req.chat) await keepRefVariants(this.defsRoots());
    await this.learnLaunchCheckouts(req);
    // A task worktree that is not there yet is made and installed off the event loop, and the
    // launch runs again once it is (AO-0380). The second launch makes it in place if it must.
    for (let attempt = 0; ; attempt++) {
      const states = await this.readCheckouts();
      let pending: Promise<void>;
      // A tick's launches run without an await, so none is under way here.
      this.tickStates = states;
      try {
        return this.launch(req, { defer: attempt === 0 });
      } catch (err) {
        if (!(err instanceof WorktreePending)) throw err;
        pending = err.made;
      } finally {
        this.tickStates = null;
      }
      await pending;
    }
  }

  /**
   * Learns, off the event loop, the git tops a launch of `req` asks for: the roots' folders and
   * code checkouts, and the checkout or task worktree the run works in, which
   * {@link readCheckouts} then reads. A checkout swarmupd had not seen yet otherwise cost the
   * launch `git rev-parse` and `git status` on the event loop (AO-0398).
   */
  private async learnLaunchCheckouts(req: LaunchRequest): Promise<void> {
    const want = async (dir: string): Promise<void> => {
      const top = await this.gitTopAsync(resolve(dir));
      // Always refreshed: an interest older than WANTED_CHECKOUT_MS is dropped by readCheckouts,
      // and the launch then read the checkout with git on the event loop (AO-0402).
      if (top) this.wantedTops.set(top, this.now());
    };
    try {
      const ws = this.ws();
      let found: ReturnType<Workspace['resolve']> | undefined;
      if (req.task && !req.parent) {
        try {
          found = ws.resolve(req.task);
        } catch {
          // The launch names what is wrong with the task.
        }
      }
      const parentCwd = req.parent ? this.live.get(req.parent)?.record.cwd : undefined;
      const root = found?.root ?? ws.roots[0];
      // The folder `launch` picks without a worktree; see `checkoutOf`.
      const runDir = resolve(
        parentCwd ??
          req.cwd ??
          this.config.agents[req.agent]?.cwd ??
          (root ? this.codeDirOf(root) : this.cwd),
      );
      const others = new Set(
        [this.cwd, ...ws.roots.flatMap((r) => [r.dir, this.codeDirOf(r)])].map((d) => resolve(d)),
      );
      others.delete(runDir);
      await Promise.all([...[...others].map((d) => this.gitTopAsync(d)), want(runDir)]);
      // A code task's worktree that is there already is the run's folder instead. With the tops
      // above known, finding it runs no git.
      if (found && !req.cwd && !req.review && !req.chat) {
        const type = ws.view(`${found.root.name}/${found.id}`).meta.type;
        if (type !== QUESTION_TYPE) {
          const wt = this.codeWorktree(ws, req.agent, found.root.name, found.id, type);
          if (wt?.ready) await want(wt.path);
        }
      }
    } catch {
      // The launch names what is wrong, or reads the checkout itself.
    }
  }

  /**
   * `req` with the snapshot of its `defsRef`: the definition files of the task's store (or the
   * first store) at that ref, read with git off the event loop.
   */
  private async withDefsSnapshot(req: LaunchRequest): Promise<LaunchRequest> {
    const ws = this.ws();
    let root: Root | undefined;
    if (req.task && !req.parent) root = ws.resolve(req.task).root;
    else if (req.parent) {
      const p = this.live.get(req.parent)?.record.root;
      root = ws.roots.find((r) => r.name === p);
    }
    root ??= ws.roots.find((r) => !r.isMirror);
    if (!root) throw new OpsError('a --defs-ref run needs a task store', 2);
    const snap = await readDefsAtRefAsync(root.dir, checkDefsRef(req.defsRef));
    return { ...req, defsSnapshot: { ...snap, root: root.name } };
  }

  /**
   * The experiment of the task's store that takes this run, with the side it puts the task on
   * (W5 phase 5). Store definitions that do not check run no experiment. A variant that does not
   * check, or has no usable role file for the agent, puts the run on the base side of the
   * experiment, with a warning, rather than stop it; the side sticks for the task.
   */
  private experimentFor(
    ws: Workspace,
    rootName: string,
    ref: string,
    agent: string,
    type: string | undefined,
    labels: string[] | undefined,
  ): ExperimentPick | null {
    const root = ws.roots.find((r) => r.name === rootName);
    if (!root || root.isMirror) return null;
    let experiments: SwarmExperiment[] | undefined;
    try {
      const base = loadDefinitions(root.dir);
      if (!base.ok) return null;
      experiments = base.swarm?.experiments;
    } catch {
      return null;
    }
    if (!experiments?.length) return null;
    let events: OpsEvent[] = [];
    try {
      events = ws.showEvents(ref).events;
    } catch {
      // A task whose events do not read has no earlier side.
    }
    const pick = pickExperiment(
      experiments,
      { agent, ref, ...(type ? { type } : {}), ...(labels ? { labels } : {}) },
      { now: new Date(this.now()), events },
    );
    if (!pick?.variant) return pick;
    let why: string | null = null;
    try {
      const set = loadDefinitions(root.dir, { variant: pick.variant });
      const vdef = set.agents.find((a) => a.id === agent);
      why = !set.ok
        ? 'does not check'
        : !vdef
          ? `has no role file for ${agent}`
          : roleInactive(vdef);
    } catch (err) {
      why = err instanceof Error ? err.message : String(err);
    }
    if (!why) return pick;
    this.warnOnce(
      `experiment:${rootName}:${pick.experiment}:${agent}`,
      `experiment ${pick.experiment} of ${rootName}: variant ${pick.variant} ${why}; ${ref} runs on its base side`,
    );
    return { experiment: pick.experiment };
  }

  /**
   * Starts a run. With `defer`, a task worktree that is not there yet is not made here: the
   * launch starts making it off the event loop and throws {@link WorktreePending}.
   */
  launch(req: LaunchRequest, opts: { defer?: boolean } = {}): RunRecord {
    if (this.stopping) throw new OpsError('swarmupd is stopping');
    const agent = assertActor(req.agent, 'agent');
    const runtime = runtimeOf(agent);
    const rc = this.config.runtimes[runtime];
    if (!rc) throw new OpsError(noProvider(runtime), 2);
    const id = ulid(this.now());
    const ws = this.ws(agent, id);
    let def = ws.agent(agent);
    const inactive = roleInactive(def);
    if (inactive) throw new OpsError(inactive);
    const file = resolveCommand(rc.command, this.env);
    if (!file) throw new OpsError(`'${rc.command}' is not on PATH`, 2);

    let task: string | undefined;
    let rootName: string | undefined;
    let ref: string | undefined;
    let heldHere = false;
    let delegation: { budget_minutes?: number; tokens?: number } | null = null;
    let question: QuestionPrompt | undefined;
    let check: MilestoneCheckPrompt | undefined;
    let criteria: Criterion[] | undefined;
    let taskType: string | undefined;
    let taskLabels: string[] | undefined;
    const parent = req.parent ? this.live.get(req.parent)?.record : undefined;
    if (req.parent) {
      if (!parent) throw new OpsError(`parent run ${req.parent} is not live`);
      if (parent.parent) throw new OpsError('a helper run cannot start helpers of its own');
      if (parent.review || !parent.task || !parent.root) {
        throw new OpsError('only a run working on a task can start helpers');
      }
      const parentRef = `${parent.root}/${parent.task}`;
      if (!this.ws(parent.agent, parent.id).holdsClaim(parentRef)) {
        throw new OpsError(`run ${parent.id} no longer holds ${parentRef}`);
      }
      if (!req.prompt) throw new OpsError('a helper run needs a prompt', 2);
      const max = roleLimits(this.config, roleOf(parent.agent)).max_children;
      const kids = this.liveRecords().filter((r) => r.parent === parent.id).length;
      if (kids >= max) {
        throw new OpsError(`run ${parent.id} has ${kids} helper(s) live; max_children is ${max}`);
      }
      task = parent.task;
      rootName = parent.root;
    }
    if (req.task && !parent) {
      const { root, id } = ws.resolve(req.task);
      task = id;
      rootName = root.name;
      ref = `${root.name}/${id}`;
      const v = ws.view(ref);
      delegation = v.delegation;
      taskType = v.meta.type;
      taskLabels = v.meta.labels;
      if (!req.review && v.meta.type === QUESTION_TYPE) question = questionPrompt(ws, ref, v);
      if (!req.review) check = milestoneCheckPrompt(ws, ref, v);
      criteria = v.criteria;
      if (req.review) {
        if (v.status !== 'needs-review' || !ownerMatches(v.reviewer, agent)) {
          throw new OpsError(`${ref} does not wait for ${agent}'s review`);
        }
      }
      const running = this.liveRecords().find((r) => r.root === root.name && r.task === id);
      if (running) throw new OpsError(`${ref} already has a live run (${running.id})`);
      // A claim by the same agent id from another clone is another run's; ws.claim refuses it.
      if (!req.review) {
        // Held by this clone without this run: bind it to the new run, unless a live run owns it.
        heldHere = this.ws(agent).holdsClaim(ref, { anyRun: true });
        if (heldHere) {
          const owner = root.claimRecord(id).run;
          if (owner && this.live.has(owner))
            throw new OpsError(`${ref} is held by live run ${owner}`);
        }
      }
    }
    if (req.defsRef !== undefined && req.variant !== undefined) {
      throw new OpsError('a run takes --variant or --defs-ref, not both', 2);
    }
    // Without a variant or a ref named, an experiment of the task's store may pick a variant (W5
    // phase 5).
    let variant = req.variant;
    let experiment: string | undefined;
    if (
      variant === undefined &&
      req.defsRef === undefined &&
      ref &&
      rootName &&
      !req.chat &&
      this.config.experiments
    ) {
      const pick = this.experimentFor(ws, rootName, ref, agent, taskType, taskLabels);
      if (pick) {
        experiment = pick.experiment;
        variant = pick.variant;
      }
    }
    // A run of a variant reads its role file from the variant's definitions: the store's files with
    // the overlay on top (W5). A run at a git ref reads it from the store's definitions as that
    // ref had them, a snapshot `launchFresh` read with `git show`.
    let variantRole:
      { text: string; hash: string; root: string; ref?: string; commit?: string } | undefined;
    if (variant !== undefined || req.defsRef !== undefined) {
      const what = variant !== undefined ? `variant ${variant}` : `definitions at ${req.defsRef}`;
      if (req.chat) throw new OpsError(`a chat turn runs no ${variant ? 'variant' : 'ref'}`, 2);
      const vroot = rootName
        ? ws.roots.find((r) => r.name === rootName)
        : ws.roots.find((r) => !r.isMirror);
      if (!vroot) throw new OpsError(`a run with ${what} needs a task store`, 2);
      let set: DefinitionSet;
      if (variant !== undefined) set = loadDefinitions(vroot.dir, { variant });
      else {
        const snap = req.defsSnapshot;
        if (!snap || snap.ref !== req.defsRef || snap.root !== vroot.name) {
          throw new OpsError('a --defs-ref run starts through swarmupd, which reads the ref', 2);
        }
        set = loadDefinitionsAtRef(vroot.dir, snap);
      }
      if (!set.ok) {
        const first = set.problems.find((p) => p.severity === 'error');
        throw new OpsError(
          `${what} does not check` +
            (first ? `: ${first.path}: ${first.message}` : '') +
            (variant !== undefined
              ? `; \`swarmup validate --root ${vroot.name} --variant ${variant}\` lists the problems`
              : ''),
        );
      }
      const vdef = set.agents.find((a) => a.id === agent);
      if (!vdef) throw new OpsError(`${what} of ${vroot.name} has no role file for ${agent}`);
      const why = roleInactive(vdef);
      if (why) throw new OpsError(why);
      const norm = vdef.file.replace(/\\/g, '/');
      const path = Object.keys(set.texts).find((p) => norm.endsWith(`/${p}`));
      // What the agent may do stays the store's: a variant or an old ref never brings back tools,
      // MCP servers or claims a person took away (W6 frozen keys).
      const { def: kept, changed } = withFrozenKeys(vdef, def);
      if (changed.length > 0) {
        this.emit(
          'warn',
          `${what} of ${vroot.name} sets ${changed.join(', ')} for ${agent} differently; the run keeps the store's`,
        );
      }
      def = kept;
      variantRole = {
        // A folder agent's file is shared by its runtimes: the run reads the agent put together.
        // A file whose frozen keys were put back is written again from the agent as it runs.
        text:
          vdef.folder || changed.length > 0 ? agentText(kept) : path ? set.texts[path]! : vdef.body,
        hash: set.hash,
        root: vroot.name,
        ...(set.ref ? { ref: set.ref } : {}),
        ...(set.commit ? { commit: set.commit } : {}),
      };
      // The snapshot of a ref's files goes in state.db, as the base's do, under its hash.
      if (set.ref) {
        const snapSet = set;
        this.safe(() =>
          this.state?.saveDefinitions({
            hash: snapSet.hash,
            root: vroot.name,
            commit: snapSet.commit ?? null,
            created_at: new Date(this.now()).toISOString(),
            files: snapSet.files.map((f) => ({
              path: f.path,
              sha256: f.sha256,
              text: snapSet.texts[f.path] ?? '',
            })),
          }),
        );
      }
    }
    const project = parent
      ? (parent.project ?? parent.root ?? this.projectOf(ws))
      : this.projectOf(ws, ref);
    // Reviewers may burst in a project whose reviews pile up.
    const burst =
      req.review === true && this.reviewBacklog(ws.list(), project) >= this.config.review_backlog;
    const agentCfg = this.config.agents[agent] ?? {};
    // A code task of a role that writes works in a worktree of its own, not in the store
    // checkout every such run would share (AO-0168).
    let worktree =
      !parent && !req.cwd && !req.review && !req.chat && !question && ref
        ? this.codeWorktree(ws, agent, rootName, task, taskType)
        : null;
    // A helper always works in its parent's folder.
    const folder = (): string =>
      parent?.cwd
        ? resolve(parent.cwd)
        : worktree
          ? worktree.path
          : this.checkoutOf(ws, agent, rootName, req.cwd);
    const blockedIn = (dir: string): string | null =>
      this.blocker(agent, project, {
        burst,
        child: parent !== undefined,
        question: question !== undefined,
        chat: req.chat !== undefined,
        cwd: dir,
        def,
      });
    // Whatever chose the folder (an explicit `cwd`, the agent's folder, a helper's parent), no run
    // starts inside a worktree swarmupd is checking or deleting (AO-0230). Checked before
    // `blocker`, which reads git there, and again for the folder the launch ends up with.
    const refuseHeld = (dir: string): void => {
      const held = this.reclaimHoldOf(dir);
      if (!held) return;
      throw new OpsError(
        `swarmupd is removing the worktree ${held}; start the run once it is gone` +
          (ref ? `, and swarmupd makes the task's worktree again from its branch` : ''),
      );
    };
    let cwd = folder();
    if (!worktree) refuseHeld(cwd);
    let blocked = blockedIn(cwd);
    if (blocked) throw new OpsError(blocked);
    if (worktree && !worktree.ready) {
      // A launch from the API waits while the worktree is made and installed off the event loop,
      // then launches again (AO-0380).
      if (opts.defer && ref && !this.reclaimHolds(worktree.path)) {
        this.makeWorktree(worktree, ref);
        const made = this.makingWorktrees.get(worktree.path);
        if (made) throw new WorktreePending(made);
      }
      // Wake makes worktrees off the event loop before it starts a run; a launch from a schedule
      // cannot wait for a tick, so it makes one here.
      if (this.makingWorktrees.has(worktree.path)) {
        throw new OpsError(
          `swarmupd is making the worktree ${worktree.path} for ${ref}; start the run once it is there`,
        );
      }
      if (this.reclaimHolds(worktree.path)) {
        throw new OpsError(
          `swarmupd is removing the worktree ${worktree.path} of ${ref}; start the run once it is ` +
            'gone, and swarmupd makes it again from the task branch',
        );
      }
      try {
        makeTaskWorktreeSync(worktree, this.env);
        this.worktreeFailed.delete(worktree.path);
        this.emit('worktree', `${ref}: made ${worktree.path}`);
        // Only a launch on a task gets a worktree, so `ref` is set.
        this.installDependenciesSync(worktree.path, ref!);
      } catch (err) {
        this.worktreeFailed.set(worktree.path, this.now());
        this.emit('warn', `${ref}: cannot make worktree ${worktree.path}: ${gitError(err)}`);
        // The run starts in the checkout, as before worktrees, if that has room.
        worktree = null;
        cwd = folder();
        blocked = blockedIn(cwd);
        if (blocked) throw new OpsError(blocked);
      }
    }
    refuseHeld(cwd);
    // What a top-level run leaves is committed on a branch from the commit it started on. A
    // writing run starts on a clean checkout (see `blocker`). Any other run, such as a qa or
    // reviewer run, gets a start commit only when it finds the checkout clean, so its wrap-up
    // never takes changes a person or another run made before it (AO-0136). A chat turn cannot
    // edit files and opsd commits nothing after it, so it skips the three git reads: they held
    // opsd's API for some 0.3-0.6 s after each chat message (AO-0171).
    let base: string | undefined;
    let around: Record<string, string[]> | undefined;
    if (!parent && !req.chat) {
      // A git that a crash or kill cut off mid-write leaves `index.lock`, and every git command in
      // the worktree fails until it is gone (AO-0230). No run works there: `blocker` said so.
      if (worktree && clearStaleIndexLock(worktree.path, this.now())) {
        this.emit('worktree', `${ref}: removed a stale index.lock in ${worktree.path}`);
      }
      const top = this.gitTopOf(cwd);
      const writes = this.writingRun({ agent });
      if (top && (writes || this.cleanCheckout(top))) base = this.headOf(top) || undefined;
      if (top && writes) around = this.aroundSnapshot(top, worktree?.top);
    }
    // Everything that can fail on bad input runs before the claim, so a refused launch leaves
    // the task as it was.
    const budget = req.budget
      ? parseDuration(req.budget)
      : (delegation?.budget_minutes ??
        (agentCfg.budget ? parseDuration(agentCfg.budget) : undefined) ??
        def?.budget_min ??
        this.config.budget_minutes);
    const tokenBudget = req.tokens ? parseTokens(req.tokens) : delegation?.tokens;
    const mirrorRoot = rootName
      ? ws.roots.find((r) => r.name === rootName && r.isMirror)
      : undefined;
    if (mirrorRoot && !parent && !req.cwd && !agentCfg.cwd) {
      throw new OpsError(
        `${rootName} is a project mirrored in the Master Repo and has no checkout here: add the ` +
          `project's root to this machine, or give the run a folder (swarmupd.agents.${agent}.cwd)`,
        2,
      );
    }
    // The run's own scratch folder, outside every checkout: logs, test output and experiments go
    // here instead of the repo, `out/` or the folder above it (AO-0230).
    const scratch = join(this.store.dir, 'scratch', id);
    mkdirSync(scratch, { recursive: true });
    // What the run writes here swarmupd keeps with the run record when it ends (W4).
    mkdirSync(join(scratch, ARTIFACTS_FOLDER), { recursive: true });
    // The variant's role file as resolved, where the run reads it instead of the store's.
    let roleFile = def?.file;
    if (variantRole) {
      roleFile = join(scratch, `role-${actorSlug(agent)}.md`);
      writeFileSync(roleFile, variantRole.text);
    } else if (def?.folder?.addendum) {
      // A folder agent with a runtime addendum (W5): the role and the addendum put together.
      roleFile = join(scratch, `role-${actorSlug(agent)}.md`);
      writeFileSync(roleFile, agentText(def));
    }
    const addDirs = [...ws.roots.map((r) => this.gitTopOf(r.dir) ?? r.dir), scratch].filter(
      (d, i, all) => all.indexOf(d) === i && !inside(d, cwd),
    );
    // Runs change definitions only through `swarmup defs propose` (W6): no edits to role files or
    // variants. Nor to the store's rubrics, workflows and triggers (W8): a run must not change the
    // yardstick its work is judged by, or what starts runs.
    const roleDirs = ws.roots.flatMap((r) => runDeniedDirs(r.dir));
    if (req.chat && (req.task || req.parent)) {
      throw new OpsError('a chat turn works on no task', 2);
    }
    // The agent's model and effort in Settings win over its role file's (its `runtimes.<rt>`
    // entry, then its own), which win over the provider's.
    const fileValues = def?.runtimes ? agentRuntimeValues(def, runtime) : undefined;
    const runDef =
      ownModel(agentCfg.model) || agentCfg.effort || fileValues
        ? ({
            ...(def ?? { id: agent, status: 'active', file: '', body: '' }),
            ...fileValues,
            ...(ownModel(agentCfg.model) ? { model: agentCfg.model } : {}),
            ...(agentCfg.effort ? { effort: agentCfg.effort } : {}),
          } as AgentDef)
        : def;
    // The definitions the run starts with, when a task store has a swarm.yaml (W5). The commit
    // comes from a lookup off the event loop: a run before it ends records the hash alone.
    const baseStamp = this.defsState.stamp(rootName, agent, localAgentKeys(agent, agentCfg, def));
    // A variant run is stamped with the variant's hash, and no commit: the files are not one. A run
    // at a git ref is stamped with the snapshot's hash, the ref and the commit it named.
    const defsStamp: RunDefs | undefined = variantRole
      ? {
          root: variantRole.root,
          hash: variantRole.hash,
          ...(variant !== undefined ? { variant } : {}),
          ...(variantRole.ref ? { ref: variantRole.ref } : {}),
          ...(variantRole.commit ? { commit: variantRole.commit } : {}),
          ...(baseStamp?.local ? { local: baseStamp.local } : {}),
        }
      : baseStamp;
    const readOnly = !roleLimits(this.config, roleOf(agent)).writes;
    // A read-only role that drafts in its scratch folder, such as the improver (W6).
    const scratchWriter = readOnly && SCRATCH_WRITER_ROLES.includes(roleOf(agent));
    // A run in a data root's checkout makes code branches in worktrees (AO-0135).
    const storeCheckout = this.storeCheckoutOf(ws, cwd) ?? undefined;
    // A run that swarmupd starts in the task's worktree is told where it is (AO-0168).
    const taskWorktree = worktree
      ? {
          path: worktree.path,
          branch: worktreeBranch(worktree.path),
          store: { ...this.storeCheckoutOf(ws, worktree.top), top: worktree.top },
        }
      : undefined;
    // The folder holds a stale copy of a root (a worktree on a store branch): `swarmup` in the run
    // must use the real root, so only SWARMUP_ROOTS counts, with the copied root first.
    const copied = this.rootCopyAt(ws, cwd);
    const rootDirs = ws.roots
      .slice()
      .sort((a, b) => Number(b.name === copied) - Number(a.name === copied))
      .map((r) => r.dir);
    // Task stores, the one in the run's checkout first: a read-only Codex run starts there.
    const checkoutTop = this.gitTopOf(cwd) ?? cwd;
    const stores = ws.roots
      .map((r) => r.dir)
      .sort((a, b) => Number(inside(b, checkoutTop)) - Number(inside(a, checkoutTop)));
    // A writing Codex run in its task's worktree runs outside Codex's sandbox, so it commits
    // there: on Windows the sandbox refuses git's writes to the shared `.git` from time to time,
    // and the run's work then waits on a leftovers branch. `sandbox_worktrees: true` keeps the
    // sandbox. Elsewhere, such as the checkout itself, it stays sandboxed and may commit in a
    // worktree through its git folders (AO-0155).
    const codexFullAccess =
      runtimeOf(agent) === 'codex' &&
      !readOnly &&
      !req.chat &&
      !!worktree &&
      inside(cwd, worktree.path) &&
      rc.sandbox_worktrees !== true;
    const gitDirs =
      runtimeOf(agent) === 'codex' && !readOnly && !codexFullAccess
        ? codexGitDirsOf(this.gitDirsOf(cwd))
        : [];
    // The run's own API token: swarmupd acts as this run's agent for it, never as the human.
    const runToken = randomBytes(24).toString('hex');
    // The MCP servers its role asks for that this machine grants it (W8), each started through
    // `swarmup mcp exec`, which reads the token from the scratch folder: no secret is an argument.
    const mcp = prepareMcpRun({
      cfg: this.config.mcp,
      asked: def?.mcp,
      agent,
      runtime: runtimeOf(agent),
      root: rootName,
      scratch,
      token: runToken,
      stateDir: this.store.dir,
      env: this.env,
    });
    let inv = invocation(
      rc,
      agent,
      runDef,
      cwd,
      addDirs,
      roleDirs,
      req.chat,
      readOnly,
      storeCheckout !== undefined,
      stores,
      gitDirs,
      scratch,
      codexFullAccess,
      mcp.inv,
    );
    // A task back with `changes` resumes the session of the run that did the work.
    const workRun =
      !parent && !req.review && !req.chat && !question && !check && req.extra === undefined;
    const resumed =
      workRun && req.prompt === undefined && task && rootName
        ? this.resumeOf(ws, agent, rootName, task, cwd, tokenBudget, rc.args?.length ?? 0, inv)
        : null;
    // What the run starts with: a resumed session keeps the flags of the run it resumes.
    const invModel = inv.model;
    const invEffort = inv.effort;
    if (resumed) inv = resumed.inv;
    // A reviewer that cannot run the checks reads what swarmupd ran for it (AO-0296); the whole
    // output goes to a file in the run's scratch folder.
    let checksNote = '';
    const checks = req.review && ref && !req.chat ? this.reviewChecksOf(ws, ref) : undefined;
    if (checks) {
      let log: string | undefined;
      if (checks.results.length > 0) {
        log = join(scratch, 'review-checks.log');
        try {
          writeFileSync(log, reviewChecksLog(checks));
        } catch {
          log = undefined;
        }
      }
      checksNote = reviewChecksNote(checks, log);
    }
    // Custom prompts are used as given, so only a standard task prompt lists related notes.
    const notes = req.prompt === undefined && ref ? this.taskNotes(ws, ref) : [];
    // The project map of the run's checkout, else of the root's code checkout (`.swarmup/map/`).
    const mapRoot = ws.roots.find((r) => r.name === rootName);
    const map =
      req.prompt === undefined && ref
        ? taskMapPrompt(ws, ref, [checkoutTop, mapRoot ? this.codeTopOf(mapRoot) : null], {
            review: req.review,
            base: rootName ? this.config.merge[rootName]?.base : undefined,
          })
        : undefined;
    // The decisions in force for the task (AO-0109), for a work run, a review run and a schedule
    // with a task. A question run answers and plans nothing; inbox runs and schedules without a
    // task have no one root to take decisions from, and get them from `swarmup start`.
    const decisions =
      req.prompt === undefined && ref && !question ? this.taskDecisions(ws, ref) : [];
    // The task text, its thread and its parents, so a work or review run need not fetch them
    // first; and for a PM's inbox run, the briefs behind their closed children.
    const standard = req.prompt === undefined && req.extra === undefined && !req.chat;
    const context =
      standard && ref && !question && !check && !resumed ? this.runContextOf(ws, ref) : undefined;
    const briefs = standard && !task && roleOf(agent) === 'pm' ? this.briefsOf(ws) : undefined;
    // A custom prompt is used as given, plus the store-checkout rule when it applies, plus the
    // read-only Codex note.
    const prompt =
      (req.prompt !== undefined
        ? withStoreCheckoutRule(
            req.prompt,
            storeCheckout,
            task,
            taskWorktree,
            readOnly ? undefined : scratch,
          )
        : runPrompt({
            agent,
            task,
            roleFile,
            role: def,
            review: req.review,
            question,
            check,
            extra: req.extra,
            storeCheckout,
            taskWorktree,
            scratch: (readOnly && !scratchWriter) || req.chat ? undefined : scratch,
            notes,
            map,
            decisions,
            criteria,
            ...(req.review && ref ? { artifacts: reviewArtifactsOf(ws, ref) } : {}),
            context,
            briefs,
          })) +
      (inv.note ?? '') +
      // MCP servers the role file names that the run does not get, and why (W8).
      mcp.note +
      // The releases and tags a Codex PM run cannot read itself (AO-0350).
      (needsReleases(agent) ? releasesNote(this.releases) : '') +
      checksNote +
      // What the work changes in tests and check configuration, for the reviewer (AO-0291).
      (req.review && ref && !req.chat ? this.testChangesNoteOf(ws, ref) : '');
    // A resumed session gets a short delta instead: its first prompt is in the session.
    const input = resumed ? resumed.prompt : prompt;

    // Claim before the process starts, so two runs never race for one task.
    let claimedHere = false;
    // A review run holds no claim.
    if (ref && heldHere && !req.review) ws.bindClaim(ref);
    if (ref && !heldHere && !req.review) {
      ws.claim(ref);
      claimedHere = true;
    }
    let spawned: Spawned | undefined;
    let record: RunRecord;
    try {
      // Each variable under both prefixes: a `swarmup` built before the rename reads `OPS_*`.
      const own = runEnv(
        this.env,
        envPairs({
          AGENT: agent,
          RUN: id,
          RUN_TOKEN: runToken,
          // Where the token is valid: `swarmup` uses it only for the swarmupd on this state folder.
          RUN_STATE_DIR: this.store.dir,
          PARENT_RUN: parent?.id,
          ROOTS: rootDirs.join(delimiter),
          SCRATCH: scratch,
          ...(copied ? { [ROOTS_ONLY_NAME]: '1' } : {}),
        }),
      );
      // A chat turn runs no tests; it skips the lockfile read (AO-0171).
      const env = req.chat ? own : this.electronEnv(own, checkoutTop, worktree?.top);
      // Temp files of the run and the tools it starts land in its scratch folder too. Windows
      // names are case-insensitive, so other spellings go first.
      for (const k of Object.keys(env)) if (/^(temp|tmp|tmpdir)$/i.test(k)) delete env[k];
      env.TEMP = scratch;
      env.TMP = scratch;
      env.TMPDIR = scratch;
      // Only a run in a root's copy ignores the root found from its folder.
      if (!copied) dropEnv(env, [ROOTS_ONLY_ENV, OLD_ENV_PREFIX + ROOTS_ONLY_NAME]);
      dropEnv(env, inv.unsetEnv);
      const log = this.store.logPath(id);
      const fd = openSync(log, 'a');
      try {
        spawned = spawnHidden(file, inv.args, { cwd, env, out: fd });
      } finally {
        closeSync(fd);
      }
      record = {
        id,
        agent,
        task,
        root: rootName,
        project,
        review: req.review || undefined,
        question: question ? true : undefined,
        parent: parent?.id,
        schedule: req.schedule,
        plan_check: req.planCheck || undefined,
        // Matches the prompt choice above: only the standard prompt reads the inbox.
        inbox:
          !task && req.prompt === undefined && req.extra === undefined && !req.chat
            ? true
            : undefined,
        chat: req.chat ? true : undefined,
        pid: spawned.pid,
        image: spawned.image,
        command: [rc.command, ...inv.args].join(' '),
        cwd,
        log,
        started_at: new Date(this.now()).toISOString(),
        status: 'running',
        budget_minutes: budget,
        token_budget: tokenBudget,
        tokens: 0,
        // Read before the record is saved, so an adopting swarmupd always has it to check. Windows:
        // the command starts only after `handOver` has read the launcher's off the event loop;
        // reading the shell's here asked PowerShell synchronously, 0.2-1.2 s on every launch
        // and chat turn (AO-0171). A swarmupd that stops before then leaves nothing running.
        proc_start: spawned.launch ? undefined : (processStartSync(spawned.pid) ?? undefined),
        shim_pid: spawned.launch ? spawned.pid : undefined,
        token_sha256: sha256(runToken),
        base,
        scratch,
        around,
        resumed: resumed?.session,
        resumed_from: resumed?.from,
        ...(variant ? { variant } : {}),
        ...(experiment ? { experiment } : {}),
        ...(defsStamp ? { defs: defsStamp, model: invModel, effort: invEffort } : {}),
        ...(mcp.grant.granted.length > 0 ? { mcp: mcp.grant.granted } : {}),
      };
      this.store.save(record);
      if (defsStamp) {
        const stamp = defsStamp;
        this.safe(() => this.state?.saveRunDefs(id, stamp.root, stamp.hash));
      }
    } catch (err) {
      // Undo only what this launch did: its own process and its own claim. On Windows the
      // command has not started yet, and without `go` it never does.
      if (spawned) killOwnChild(spawned);
      if (claimedHere && ref) {
        const why = err instanceof Error ? err.message : String(err);
        this.safe(() => ws.release(ref, `launch failed: ${why}`));
      }
      throw err;
    }
    const child = spawned.child;
    const liveRun: LiveRun = {
      record,
      child,
      meter: new UsageMeter(),
      offset: 0,
      decoder: new StringDecoder('utf8'),
      launch: spawned.launch,
    };
    this.live.set(id, liveRun);
    // A signed-out provider without a sign-in check: this run is its try for the next hour.
    const signedOut = this.signIn[runtime]?.out;
    if (signedOut?.no_check) {
      signedOut.next = this.now() + SIGNED_OUT_TRY_MINUTES * 60_000;
      this.saveSignIn();
    }
    child.on('exit', (code) => this.finish(id, code));
    if (spawned.launch) void this.handOver(liveRun, spawned.launch, input);
    else {
      child.stdin?.on('error', () => {});
      child.stdin?.end(input);
    }
    if (notes.length > 0 && ref && !resumed) {
      // Usage accounting must never stop a run whose prompt was already built. Resolve the
      // display refs back to notes only here, after the process successfully started.
      this.safe(() =>
        ws.recordNotesShown(
          notes.map((note) => ws.kbNote(note.ref)),
          { actor: agent, task: ref, run: id },
        ),
      );
    }
    void this.trackProcs();
    if (task) {
      this.safe(() =>
        ws.recordRun(
          `${rootName}/${task}`,
          'run-start',
          {
            run: id,
            ...(resumed ? { session: resumed.session } : {}),
            ...(defsStamp ? { defs: shortHash(defsStamp.hash) } : {}),
            ...(variant ? { variant } : {}),
            ...(experiment ? { experiment } : {}),
            ...(variantRole?.ref ? { defs_ref: variantRole.ref } : {}),
          },
          `${runtime} run, budget ${formatMinutes(budget)}${tokenBudget ? `, ${tokenBudget} tokens` : ''}` +
            (variant ? `, variant ${variant}` : '') +
            (variantRole?.ref
              ? `, definitions at ${variantRole.ref} (${(variantRole.commit ?? '').slice(0, 12)})`
              : '') +
            (experiment ? `, experiment ${experiment}${variant ? '' : ' (base)'}` : '') +
            (resumed ? `, resumed session ${resumed.session} of run ${resumed.from}` : ''),
        ),
      );
    }
    this.emit('run', record);
    return record;
  }

  /** Stops a run and its process tree. */
  kill(id: string, reason = 'killed'): RunRecord {
    const l = this.live.get(id);
    if (!l) throw new OpsError(`run ${id} is not live`);
    l.killReason = reason;
    const r = l.record;
    if (l.launch) {
      // Nothing started past the launcher yet: closing the channel and the shell ends the run.
      this.abortLaunch(l);
      return r;
    }
    if (l.child && process.platform !== 'win32') {
      // Its own child, not reaped yet: the PID and the process group cannot be reused.
      killTree(r.pid);
      return r;
    }
    if (!l.child && !this.procLister().precise) {
      // Adopted, on a platform without exact creation times: the PID cannot be checked at the
      // moment of a kill, so swarmupd leaves it alone.
      this.emit('warn', `run ${id}: cannot check adopted PID ${r.pid} here; stop it yourself`);
      this.finish(id, null);
      return r;
    }
    void this.killByLedger(id);
    return r;
  }

  /**
   * Stops the run's root and every descendant the ledger confirms, each checked at the moment of
   * the kill. No tree kill: Windows matches a tree by parent PID alone, which can reach a process
   * whose parent PID was reused. A run swarmupd started is also stopped through its own process
   * handle, whatever the ledger finds. A snapshot that fails or does not list the root does not
   * leave it running: the root is then killed by its recorded PID and creation time (see
   * `killRoot`).
   */
  private killByLedger(id: string): Promise<void> {
    return this.procWork(async () => {
      const l = this.live.get(id);
      if (!l) return;
      const ledger = this.ledgerOf(l.record);
      // The root still needs a kill unless a snapshot showed it gone or it was killed below.
      let rootLeft = true;
      try {
        const now = Date.now();
        const snap = await this.snapshot();
        track(ledger, snap, now, this.lister?.ownPids?.() ?? [], this.lister?.clockSlack ?? 0);
        const left = survivors(ledger, snap);
        await this.killVerified(left);
        this.store.saveProcs(ledger);
        // Listed but not a survivor: the PID runs another process now, so the root is gone. A
        // survivor whose kill did not take gets one more try, which warns if it fails again.
        const root = left.find((e) => e.pid === ledger.root_pid);
        const listed = snap.some((p) => p.pid === ledger.root_pid);
        rootLeft = !listed || (root !== undefined && !root.killed_at);
      } finally {
        if (rootLeft) await this.killRoot(id, ledger);
        if (l.child) {
          if (l.child.exitCode === null) l.child.kill('SIGKILL');
        } else {
          // An adopted run sends no exit event.
          this.finish(id, null);
        }
      }
    });
  }

  /**
   * Kills the run's root by its recorded PID and creation time, checked at the moment of the kill,
   * for when no snapshot showed it. Windows: the root is the launcher, which runs outside swarmupd's
   * job; ending only the hidden `cmd.exe` would leave it and the command running, and its own job
   * ends the command with it. Warns when it cannot, so the run is not taken for stopped.
   */
  private async killRoot(id: string, ledger: ProcLedger): Promise<void> {
    const pid = ledger.root_pid;
    const start = ledger.root_start;
    const cannot = (why: string): void => {
      this.emit('warn', `run ${id}: cannot stop PID ${pid} (${why}); stop it yourself`);
    };
    if (start === null) return cannot('no creation time on record');
    let res: KillResult | undefined;
    try {
      res = (await this.procLister().kill([{ pid, start }])).get(pid);
    } catch (err) {
      return cannot(err instanceof Error ? err.message : String(err));
    }
    if (res === 'killed') {
      const entries = ledger.entries.filter((e) => e.pid === pid && e.start === start);
      if (entries.length > 0) {
        applyKills(entries, new Map([[pid, res]]), Date.now());
        this.safe(() => this.store.saveProcs(ledger));
      }
    } else if (res !== 'gone' && res !== 'other') {
      cannot(res === 'error' ? 'the kill failed' : 'no answer from the process lister');
    }
  }

  private finish(id: string, exit: number | null): void {
    const l = this.live.get(id);
    if (!l) return;
    this.live.delete(id);
    l.launch?.abort();
    l.launch = undefined;
    this.readLog(l);
    l.meter.end();
    const r = l.record;
    r.status = 'ended';
    r.ended_at = new Date(this.now()).toISOString();
    r.exit = l.killReason ? null : exit;
    r.reason = l.killReason ?? (l.child ? 'exit' : 'lost');
    r.tokens = l.meter.tokens;
    const session = l.meter.sessionId ?? l.meter.threadId;
    if (session) r.session = session;
    this.noteRunHealth(l, r);
    // Saved with the end, so a swarmupd that stops before the wrap-up is over resumes it.
    r.wrap_up = 'pending';
    this.store.save(r);
    this.ending.set(id, r);
    this.startWrapUp(r);
  }

  /**
   * Starts the wrap-up of a run in `ending`. Helpers end with their parent. A helper that ended
   * first may still be in its own wrap-up, reaping descendants that can write: the parent waits
   * for it too. `resumed`: the run ended under an earlier swarmupd, so its helpers that ended there
   * count as well.
   */
  private startWrapUp(r: RunRecord, resumed = false): void {
    const id = r.id;
    const helpers = [
      ...new Set(
        [...this.liveRecords(), ...(resumed ? this.store.list() : [])]
          .filter((c) => c.parent === id)
          .map((c) => c.id),
      ),
    ];
    for (const child of helpers) {
      if (this.live.has(child)) this.safe(() => this.kill(child, 'parent-ended'));
    }
    void this.wrapUp(r, helpers).catch((err) => {
      this.emit('warn', `run ${id}: wrap-up failed: ${String(err)}`);
      this.ended(id);
    });
  }

  /**
   * Saves how far a run's wrap-up got, onto the stored record: `reap` keeps `procs_left` there.
   */
  private wrapStep(r: RunRecord, patch: Partial<RunRecord>): void {
    Object.assign(r, patch);
    const stored = this.store.get(r.id);
    if (stored) r.procs_left = stored.procs_left;
    this.store.save({ ...(stored ?? r), ...patch });
  }

  /**
   * After a run's process ended: reaps its descendants and waits for its helpers to end, so
   * nothing the run started still writes; then commits what it left, records the run's end on
   * its task, frees or sends the task for review, and syncs. Each step is saved on the run
   * (`wrap_up`), so a swarmupd that resumes the wrap-up after a restart skips the steps done.
   */
  private async wrapUp(r: RunRecord, helpers: string[]): Promise<void> {
    const id = r.id;
    if ((r.wrap_up ?? 'pending') === 'pending') {
      // The commit step reads the git top of the run's folder and of each live run's.
      await Promise.all([r, ...this.liveRecords()].map((o) => this.gitTopAsync(resolve(o.cwd))));
      await this.commitStep(r, helpers);
      // After the reap, so nothing of the run still writes its artifacts.
      await this.keepArtifactsAtEnd(r);
    }
    const left = r.leftovers ?? null;
    if (r.task && r.root) {
      const ref = `${r.root}/${r.task}`;
      // As the run: only the run's own claim is renewed or released.
      const ws = this.ws(r.agent, id);
      const minutes = Math.round(
        (Date.parse(r.ended_at ?? r.started_at) - Date.parse(r.started_at)) / 60_000,
      );
      if (r.wrap_up === 'committed') {
        const strays = this.strays(r);
        if (strays.length > 0) {
          this.emit('warn', `run ${id}: new next to its checkout: ${strays.join(', ')}`);
        }
        const notes = [
          left ? leftoverNote(left) : (r.not_committed ?? ''),
          strays.length > 0 ? straysNote(strays) : '',
        ].filter(Boolean);
        this.safe(() =>
          ws.recordRun(
            ref,
            'run-end',
            {
              run: id,
              exit: r.exit,
              reason: r.reason,
              minutes,
              tokens: r.tokens || undefined,
              session: r.session,
            },
            notes.join('\n\n'),
          ),
        );
        this.wrapStep(r, { wrap_up: 'recorded' });
      }
      if (r.wrap_up === 'recorded') this.settleTask(r, ws, ref, left);
    } else if (left && r.wrap_up === 'committed') {
      this.emit('warn', `run ${id}: ${leftoverNote(left)}`);
    }
    // A run ends like a session: commit and push what it changed. Sandboxed runtimes (Codex)
    // cannot write .git themselves.
    if (this.config.sync) void this.syncAfterRun(r);
    this.wrapStep(r, { wrap_up: 'done' });
    this.ended(id);
    this.emit('run', r);
  }

  /**
   * The first wrap-up step: once the run's descendants are reaped and its helpers ended, commits
   * what the run left, or says why it does not.
   */
  private async commitStep(r: RunRecord, helpers: string[]): Promise<void> {
    const id = r.id;
    await this.reap(id);
    let timer: NodeJS.Timeout | undefined;
    const helpersEnded =
      helpers.length === 0 ||
      (await Promise.race([
        Promise.all(helpers.map((h) => this.whenEnded(h))).then(() => true),
        new Promise<boolean>((res) => {
          timer = setTimeout(() => res(false), HELPER_END_MS);
        }),
      ]).finally(() => clearTimeout(timer)));
    // Sandboxed runtimes (Codex) cannot commit: what the run left goes to a branch of its own.
    let left: Leftovers | null = null;
    let notCommitted = '';
    const procsLeft = this.store.get(id)?.procs_left ?? 0;
    // A helper's descendants that survived its reap can write as well.
    const helperProcsLeft = helpers.reduce((n, h) => n + (this.store.get(h)?.procs_left ?? 0), 0);
    try {
      if (!helpersEnded) notCommitted = 'helper runs still running';
      else if (procsLeft > 0) notCommitted = `${procsLeft} process(es) of the run still alive`;
      else if (helperProcsLeft > 0) {
        notCommitted = `${helperProcsLeft} process(es) of its helpers still alive`;
      }
      if (notCommitted) {
        // Something the run started may still write: a commit now could miss its work.
        if (this.writesLeftovers(r) && this.leftoverTop(r)) {
          notCommitted = `left changes uncommitted: ${notCommitted}`;
          this.emit('warn', `run ${id}: ${notCommitted}`);
        } else notCommitted = '';
      } else {
        // Every process of the run is gone, so an `index.lock` in its task worktree is one its
        // killed git left; it would fail the commit below and every later run there (AO-0230).
        const top = this.gitTopOf(resolve(r.cwd));
        const shared = this.liveRecords().some(
          (o) => o.id !== r.id && top !== null && insideDir(top, resolve(o.cwd)),
        );
        if (top && !shared && this.writesLeftovers(r) && clearStaleIndexLock(top, this.now(), 0)) {
          this.emit('worktree', `run ${id}: removed the index.lock its git left in ${top}`);
        }
        left = await this.commitLeftovers(r);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notCommitted = `cannot commit what it left in ${r.cwd}: ${msg}`;
      this.emit('warn', `run ${id}: ${notCommitted}`);
    }
    this.wrapStep(r, {
      wrap_up: 'committed',
      leftovers: left ?? undefined,
      not_committed: notCommitted || undefined,
    });
  }

  /** Copies what the run declared or wrote into `<scratch>/artifacts/` to its kept folder (W4). */
  private async keepArtifactsAtEnd(r: RunRecord): Promise<void> {
    if (!r.scratch) return;
    try {
      const m = await keepRunArtifacts(this.artifactJob(r));
      if (m.artifacts.length > 0 || r.artifacts) this.noteArtifacts(r, m);
      for (const s of m.skipped ?? []) {
        this.emit('warn', `run ${r.id}: artifact ${s.path} not kept: ${s.why}`);
      }
    } catch (err) {
      this.emit('warn', `run ${r.id}: cannot keep its artifacts: ${String(err)}`);
    }
  }

  /** What `keepRunArtifacts` needs of a run: its scratch folder, its worktree and the limits. */
  private artifactJob(r: RunRecord, declare?: { path: string; label?: string }) {
    const cwd = resolve(r.cwd);
    return {
      stateDir: this.store.dir,
      run: r.id,
      scratch: r.scratch,
      roots: [this.gitTopOf(cwd) ?? cwd],
      limits: this.config.artifacts,
      now: () => this.now(),
      ...(declare ? { declare } : {}),
    };
  }

  /** Saves the kept artifacts onto the run's record, live or stored. */
  private noteArtifacts(r: RunRecord, m: RunArtifactManifest): void {
    const artifacts = m.artifacts.length > 0 ? artifactBriefs(m) : undefined;
    r.artifacts = artifacts;
    const live = this.live.get(r.id)?.record ?? this.ending.get(r.id);
    if (live && live !== r) live.artifacts = artifacts;
    const stored = this.store.get(r.id);
    this.store.save({ ...(stored ?? r), artifacts });
  }

  /**
   * Keeps a run's artifacts now (W4): with `declare`, after adding that path, which must be a
   * file in the run's scratch folder or worktree. `swarmup run artifact` declares; `swarmup review`
   * from a run keeps what is there so the review can name it. Only a live run declares.
   */
  async keepArtifacts(
    id: string,
    declare?: { path: string; label?: string },
  ): Promise<RunArtifactManifest> {
    const r = this.run(id);
    if (declare && r.status !== 'running') {
      throw new OpsError(`run ${id} has ended; only a live run declares artifacts`, 2);
    }
    if (!r.scratch) throw new OpsError(`run ${id} has no scratch folder to keep artifacts from`, 2);
    const m = await keepRunArtifacts(this.artifactJob(r, declare));
    if (m.artifacts.length > 0 || r.artifacts) this.noteArtifacts(r, m);
    return m;
  }

  /** The manifest of a run's kept artifacts; one with none when it kept nothing. */
  async runArtifacts(id: string): Promise<RunArtifactManifest> {
    const r = this.run(id);
    return (
      (await readManifest(this.store.dir, r.id)) ?? {
        run: r.id,
        kept_at: r.ended_at ?? r.started_at,
        artifacts: [],
        declared: [],
      }
    );
  }

  /** The run artifacts the task's review names, for rubrics with the `artifacts` input (W4). */
  judgeArtifacts(events: readonly OpsEvent[]): Promise<JudgeArtifact[]> {
    return judgeArtifactsOf(this.store.dir, events);
  }

  /** One kept file of a run, with its bytes; `NoRunArtifact` when the run kept none by that name. */
  runArtifactFile(id: string, name: string): Promise<{ artifact: RunArtifact; data: Buffer }> {
    return readRunArtifact(this.store.dir, this.run(id).id, name);
  }

  /** One kept file of a run as the desktop shows it: an image, text, or a file to download. */
  async runArtifactView(id: string, name: string): Promise<RunArtifactView> {
    const r = this.run(id);
    const { artifact, data } = await readRunArtifact(this.store.dir, r.id, name);
    return artifactView(this.store.dir, artifact, r.id, data);
  }

  /** Frees the run's task, or sends it for review with what swarmupd committed. */
  private settleTask(r: RunRecord, ws: Workspace, ref: string, left: Leftovers | null): void {
    const id = r.id;
    this.safe(() => {
      const v = ws.view(ref);
      // Only a claim this clone holds; a claim that lost a race belongs to the winner.
      if (ws.holdsClaim(ref) && (v.status === 'claimed' || v.status === 'in-progress')) {
        if (left && !r.review) {
          try {
            // The files the run kept go with the review swarmupd asks for (W4).
            const kept = runReviewArtifacts(r.id, r.artifacts ?? []);
            ws.review(
              ref,
              leftoverReview(r, left, false),
              this.reviewerFor(ws, v, r.agent),
              undefined,
              kept.length > 0 ? { source: { artifacts: kept } } : {},
            );
            return;
          } catch (err) {
            this.emit('warn', `run ${id}: cannot send ${ref} for review: ${String(err)}`);
          }
        }
        const failure = runFailure(r.log);
        const note = [
          `run ${id} ended (${r.reason}, exit ${r.exit ?? '-'}) without finishing`,
          failureNote(failure),
        ]
          .filter(Boolean)
          .join('\n\n');
        const streak = unfinishedRuns(ws.showEvents(ref).events) + 1;
        if (
          this.isStuck(r, streak, ws.agent(r.agent)) &&
          this.stopStuck(r, ws, ref, streak, failure)
        )
          return;
        ws.release(ref, note);
      } else if (left && !r.review && v.status === 'needs-review') {
        // The run asked for review naming files it could not commit: tell the reviewer where
        // they are now.
        ws.comment(ref, leftoverReview(r, left, true), v.reviewer ?? undefined);
      } else if (!left && r.not_committed && !r.review && v.status === 'needs-review') {
        // The review reads as if the work were committed; the reviewer hears that it is not.
        ws.comment(ref, notCommittedReview(r, r.not_committed), v.reviewer ?? undefined);
      }
    });
    this.wrapStep(r, { wrap_up: 'settled' });
  }

  /**
   * True when the run is the `stuck_runs`-th in a row to end on its task without finishing. A run
   * a person stopped, and a provider that is paused for a sign-in, a usage limit or failed starts,
   * say nothing about the task: those have their own pause and message.
   */
  private isStuck(r: RunRecord, streak: number, def?: AgentDef | null): boolean {
    const limit = this.config.stuck_runs;
    if (limit <= 0 || streak < limit || r.review || r.chat) return false;
    if (!['exit', 'budget', 'tokens'].includes(r.reason ?? '')) return false;
    const provider = runtimeOf(r.agent);
    const rc = this.config.runtimes[provider];
    const paused =
      this.signedOutPause(provider, []) ??
      (rc
        ? usagePause(
            provider,
            this.usage[provider],
            rc.pause_at ?? this.config.usage_pause_at,
            this.now(),
            {
              model: this.runModelOf(r.agent, def),
              windows: modelWindows(provider, rc.model_windows),
            },
          )
        : null) ??
      this.backoffPause(provider);
    return !paused;
  }

  /**
   * Stops a task whose runs keep ending without finishing: blocks it for a PM, with what the
   * last run's log says, instead of freeing it for the next run, and files one finding per kind
   * of failure so the cause is tracked. The block is the run's own act under its claim, like the
   * release it replaces. False when the block fails; the task is then freed as before.
   */
  private stopStuck(
    r: RunRecord,
    ws: Workspace,
    ref: string,
    streak: number,
    failure: RunFailure,
  ): boolean {
    const pm = this.pmFor(ws, r.agent);
    const finding = this.stuckFinding(r, ref, streak, failure, pm);
    const what = failureNote(failure);
    const body = [
      stuckNote(ref, streak, r),
      [
        what || '- The run log has no error lines.',
        finding ? `- Tracked as ${finding}.` : '',
        `- Log: \`swarmup logs ${r.id}\``,
        `- Decision needed: fix the cause, or hand the task to another agent, then unblock it.`,
      ]
        .filter(Boolean)
        .join('\n'),
    ].join('\n\n');
    try {
      ws.block(ref, body, { to: pm });
    } catch (err) {
      this.emit('warn', `run ${r.id}: cannot block stuck ${ref}: ${String(err)}`);
      return false;
    }
    this.emit(
      'warn',
      `run ${r.id}: ${ref} stopped after ${streak} unfinished runs of ${r.agent}; waits for ${pm ?? 'the human'}`,
    );
    return true;
  }

  /**
   * Stops the tasks whose reviews keep ending in change requests (AO-0288): one that got
   * `review_rounds` `changes` verdicts in a row, the newest still waiting for its author, is
   * blocked for a PM with the count and the text of those verdicts, instead of waking the author
   * for another round. The PM narrows or splits the task, changes the reviewer or escalates; its
   * answer frees the task and the count starts again. Each stop is logged, so the limit can be
   * tuned. A task a person owns wakes no run and is left alone.
   */
  private readonly roundsRefused = new Set<string>();

  private stopReviewLoops(): void {
    const limit = this.config.review_rounds;
    if (limit <= 0) return;
    this.safe(() => {
      const ws = this.ws(WATCH_ACTOR);
      // A mirror is another clone's store: its own swarmupd writes there.
      const mirrors = new Set(ws.roots.filter((r) => r.isMirror).map((r) => r.name));
      for (const v of ws.snapshot()) {
        if (v.status !== 'todo' || v.claimedBy || !v.owner || isHuman(v.owner)) continue;
        if (mirrors.has(v.root)) continue;
        const ref = `${v.root}/${v.meta.id}`;
        this.safe(() => {
          const rounds = changesRounds(ws.showEvents(ref).events, WATCH_ACTOR);
          if (rounds.length < limit) return;
          // A block that fails warns once per verdict, not every tick.
          const key = `${ref}:${rounds.at(-1)!.id}`;
          if (this.roundsRefused.has(key)) return;
          this.roundsRefused.add(key);
          const reviewers = [...new Set(rounds.map((e) => e.actor))];
          // Any provider's PM: no provider is broken here, unlike with a stuck run.
          const pm = this.pmFor(ws);
          const shown = rounds.slice(-limit);
          const first = rounds.length - shown.length;
          const body = [
            `${ref}: swarmupd stopped waking ${v.owner} for this task. Its last ${rounds.length} ` +
              `reviews in a row ended with a \`changes\` verdict and none approved it ` +
              `(\`review_rounds\`: ${limit}).`,
            [
              ...shown.map((e, i) => roundNote(e, first + i + 1)),
              `- Decision needed: narrow the task, split it, change the reviewer or escalate, ` +
                `then answer this block; the author is woken again after the answer.`,
            ].join('\n'),
          ].join('\n\n');
          ws.block(ref, body, { to: pm });
          this.emit(
            'warn',
            `review-rounds: ${ref} stopped after ${rounds.length} changes verdicts in a row ` +
              `(limit ${limit}; author ${v.owner}; reviewer ${reviewers.join(', ')}); ` +
              `waits for ${pm ?? 'the human'}`,
          );
        });
      }
    });
  }

  /**
   * The plan check (AO-0109, "Contradiction checks", 3): starts one PM run with the `start` plans
   * and checkpoint `--next` steps agents wrote since the last check, and the decisions in force
   * for their tasks, at most once per `plan_check_minutes` and only when there are any. A task
   * without a decision in force has nothing to compare with, so its plans start no run. Plans
   * written before swarmupd first looked are not checked. `plan-check.json` holds when the last
   * run started and the newest event it covered; a run that cannot start now leaves both, so the
   * next tick tries again.
   */
  private planCheck(): void {
    const every = this.config.plan_check_minutes;
    if (every <= 0 || this.config.paused) return;
    const now = this.now();
    const state = this.store.readJson<PlanCheckState | null>('plan-check.json', null);
    if (!state) {
      // Every event written up to this millisecond sorts before the mark.
      const first = { at: 0, last: ulidTimePrefix(now + 1) + '0'.repeat(16) };
      return this.store.writeJson('plan-check.json', first);
    }
    if (now - state.at < every * 60_000) return;
    if (this.liveRecords().some((r) => r.plan_check)) return;
    const ws = this.ws(WATCH_ACTOR);
    const pm = this.pmFor(ws);
    if (!pm) return;
    // A project known only from the Master Repo is checked like any other: its copy is loaded
    // only when the project root is not, so no plan is read twice.
    const qualify = ws.roots.length > 1;
    let newest = state.last;
    const found: Array<PlanCheckTask['plans'][number] & { ref: string; title: string }> = [];
    const decisions = new Map<string, PlanCheckTask['decisions']>();
    for (const v of ws.snapshot()) {
      if (!v.lastEvent || v.lastEvent <= state.last) continue;
      if (v.lastEvent > newest) newest = v.lastEvent;
      // The plan of a closed task changes nothing any more.
      if (!OPEN_STATUSES.has(v.status)) continue;
      const ref = `${v.root}/${v.meta.id}`;
      const plans = ws
        .showEvents(ref)
        .events.filter((e) => e.id > state.last && !v.lostClaims.includes(e.id))
        // A person decides for themselves, and the PM plans no work of its own.
        .filter((e) => !isHuman(e.actor) && roleOf(e.actor) !== 'pm')
        .flatMap((e) => {
          const text = e.type === 'start' ? e.body : e.type === 'checkpoint' ? e.next : undefined;
          if (!text?.trim()) return [];
          const kind = e.type === 'start' ? ('start' as const) : ('next' as const);
          return [{ event: e.id, actor: e.actor, kind, text }];
        });
      if (plans.length === 0) continue;
      const inForce = this.taskDecisions(ws, ref);
      if (inForce.length === 0) continue;
      const name = qualify ? ref : v.meta.id;
      decisions.set(name, inForce);
      found.push(...plans.map((p) => ({ ...p, ref: name, title: v.meta.title })));
    }
    if (found.length === 0) {
      // Nothing to check: the events read are not read again.
      if (newest !== state.last)
        this.store.writeJson('plan-check.json', { ...state, last: newest });
      return;
    }
    // Oldest first; plans past the cap wait for the next check.
    found.sort((a, b) => (a.event < b.event ? -1 : a.event > b.event ? 1 : 0));
    const taken = found.slice(0, PLAN_CHECK_MAX);
    const last = found.length > taken.length ? taken.at(-1)!.event : newest;
    const tasks: PlanCheckTask[] = [];
    for (const { ref, title, ...plan } of taken) {
      let t = tasks.find((x) => x.task === ref);
      if (!t) tasks.push((t = { task: ref, title, plans: [], decisions: decisions.get(ref)! }));
      t.plans.push(plan);
    }
    // A limit in the way (runs, usage, a sign-in) is no error: the check waits for room.
    if (this.blocker(pm, this.projectOf(ws), { def: ws.agent(pm) })) return;
    const run = this.launch({
      agent: pm,
      extra: planCheckPrompt(tasks, this.userConfig.me),
      planCheck: true,
    });
    this.store.writeJson('plan-check.json', { at: now, last });
    this.emit(
      'plan-check',
      `run ${run.id}: ${pm} checks ${taken.length} plan(s) on ${tasks.length} task(s)`,
    );
  }

  /**
   * The PM who hears about a stuck task: a waking, active PM of another provider than the stuck
   * run's, and not signed out, in the PM role's provider order. Never one of the stuck run's own
   * provider, since that provider may be the one that is broken: with none left, undefined, and
   * the block goes to the human. Without `agent`, a PM of any provider.
   */
  /** @internal Used by the Merger. */
  pmFor(ws: Workspace, agent?: string): string | undefined {
    const mine = agent === undefined ? undefined : runtimeOf(agent);
    const order = roleLimits(this.config, 'pm').providers;
    const rank = (a: string): number => {
      const i = order.indexOf(runtimeOf(a));
      return i < 0 ? order.length : i;
    };
    return this.wakingAgents()
      .filter((a) => roleOf(a) === 'pm' && runtimeOf(a) !== mine)
      .filter((a) => !roleInactive(ws.agent(a)) && !this.signIn[runtimeOf(a)]?.out)
      .sort((a, b) => rank(a) - rank(b))[0];
  }

  /**
   * Files a finding for the PM on a stuck run's failure, or adds the task to the open finding on
   * the same kind of failure, so one broken sandbox across many tasks is one finding. Returns its
   * id, or undefined when it cannot write it.
   */
  private stuckFinding(
    r: RunRecord,
    ref: string,
    streak: number,
    failure: RunFailure,
    pm: string | undefined,
  ): string | undefined {
    try {
      const ws = this.ws(WATCH_ACTOR);
      const key = failureKey(failure);
      const title = `${r.agent} runs end without finishing: ${key}`;
      const open = ws
        .views()
        .find(
          (v) => v.meta.type === 'finding' && v.meta.title === title && OPEN_STATUSES.has(v.status),
        );
      const line = `${ref}: ${streak} runs in a row, the last run ${r.id}.`;
      if (open) {
        const id = `${open.root}/${open.meta.id}`;
        ws.comment(id, `Also stuck: ${line}`, pm);
        return id;
      }
      const body = [
        `swarmupd stopped a task after ${streak} runs of ${r.agent} in a row ended without ` +
          `finishing and with no work on it. The same failure on other tasks is added here.`,
        [`- ${line}`, failureNote(failure), `- Log: \`swarmup logs ${r.id}\``]
          .filter(Boolean)
          .join('\n'),
        `Triage: find why the runs fail (sandbox, sign-in, tools, prompt), fix it or file the fix, ` +
          `then unblock the stopped tasks.`,
      ].join('\n\n');
      const { meta } = ws.finding({ title, body, owner: pm, priority: 'p1', task: ref });
      return meta.id;
    } catch (err) {
      this.emit('warn', `run ${r.id}: cannot file a finding for stuck ${ref}: ${String(err)}`);
      return undefined;
    }
  }

  /** A run's wrap-up is over: it no longer counts as live, and who waited for it goes on. */
  private ended(id: string): void {
    // What a Codex sandbox session made, the next session cannot replace (AO-0287). The repair
    // starts before the run leaves `ending`, so `repairHold` holds Codex runs with no gap
    // between; a wrap-up that failed gets its repair too.
    const r = this.ending.get(id);
    if (r && runtimeOf(r.agent) === 'codex') void this.repairStores();
    // An Electron the run downloaded into its worktree becomes the shared copy (AO-0306). Not
    // from a checkout that is no linked worktree: a person may run the app from that one.
    if (r && !r.parent && !r.chat) {
      const top = this.gitTopOf(resolve(r.cwd));
      if (top && worktreeAt(top) === 'worktree') this.shareElectron(top);
    }
    this.ending.delete(id);
    const waiters = this.endWaiters.get(id) ?? [];
    this.endWaiters.delete(id);
    for (const w of waiters) w();
  }

  /** Resolves once the run has ended and finished its wrap-up. */
  private whenEnded(id: string): Promise<void> {
    if (!this.live.has(id) && !this.ending.has(id)) return Promise.resolve();
    return new Promise((res) => {
      const list = this.endWaiters.get(id) ?? [];
      list.push(res);
      this.endWaiters.set(id, list);
    });
  }

  /**
   * A run whose leftovers swarmupd commits: a top-level run of a role that writes, or any other
   * top-level run that started on a clean checkout and so has a start commit (AO-0136).
   */
  private writesLeftovers(r: RunRecord): boolean {
    return !r.parent && (this.writingRun(r) || r.base !== undefined);
  }

  /** True when git reads the checkout `top` and finds no changes outside task stores. */
  private cleanCheckout(top: string): boolean {
    const changes = this.changesIn(top);
    return !(changes instanceof Error) && changes.length === 0;
  }

  /** The git checkout a run's leftovers would be committed in, or null when it has none. */
  private leftoverTop(r: RunRecord): string | null {
    const top = this.gitTopOf(resolve(r.cwd));
    if (!top) return null;
    const co = this.checkout(top);
    return co.isStore ? null : top;
  }

  /**
   * Commits what a top-level run of a role that writes left in its checkout (outside task
   * stores) on a new branch `<runtime>/<task>-<run>` from the commit the run started on, and
   * restores those files there. Null when the run left nothing, as runs that commit themselves
   * do. Rejects when the checkout's HEAD is no longer that commit, or the run has none recorded.
   * Git runs off the event loop, so the API keeps answering while a run wraps up (AO-0205).
   */
  private async commitLeftovers(r: RunRecord): Promise<Leftovers | null> {
    if (!this.writesLeftovers(r)) return null;
    const top = this.gitTopOf(resolve(r.cwd));
    if (!top) return null;
    // Another writing run in the checkout owns changes there too; leave them to a person.
    const other = this.liveRecords().find(
      (o) => o.id !== r.id && this.writingRun(o) && samePath(this.checkoutTop(o.cwd), top),
    );
    if (other) {
      this.emit('warn', `run ${r.id}: ${other.id} works in ${top}; its changes stay uncommitted`);
      return null;
    }
    const co = this.checkout(top);
    let title = `Run ${r.id}`;
    if (r.task && r.root) {
      const ref = `${r.root}/${r.task}`;
      this.safe(() => {
        title = this.ws().view(ref).meta.title;
      });
    }
    const into = await co.branchAsync();
    const commit = await co.commitLeftovers(
      leftoverBranch(runtimeOf(r.agent), r.id, r.task),
      `${title}\n\nChanges left by run ${r.id} (${r.agent}).\n`,
      r.base ?? null,
    );
    return commit ? { ...commit, top, into } : null;
  }

  /**
   * The reviewer to name for what a run left, or undefined to let `ws.review` route it. It routes a
   * task whose type or labels need the person (AO-0173), the reviewer of the delegation or of the plan item, and the default
   * reviewer of another provider itself; naming one here would skip the person's categories.
   * Without a reviewer role, the first active `qa` agent of another provider, else the person.
   */
  private reviewerFor(ws: Workspace, v: TaskView, author: string): string | undefined {
    if (
      needsHumanReview(v.meta) ||
      v.delegation?.review ||
      v.meta.review ||
      ws.defaultReviewer(author)
    ) {
      return undefined;
    }
    const mine = runtimeOf(author);
    for (const provider of Object.keys(this.config.runtimes)) {
      if (provider === mine) continue;
      const id = `${provider}:qa`;
      if (ws.agent(id)?.status === 'active') return id;
    }
    return undefined;
  }

  /**
   * Queues the commit and push of what a run changed. The run's wrap-up does not wait for it: git
   * runs off the event loop, after any sync already under way.
   */
  private syncAfterRun(r: RunRecord): Promise<void> {
    return this.syncWork(async () => {
      const ws = this.ws();
      const roots = ws.roots.filter((root) => !r.root || root.name === r.root);
      const targets = [
        ...new Set(roots.flatMap((root) => mirrorPartners(root, ws.roots, this.user))),
      ];
      const results = await syncAllAsync(targets, this.user, {
        sessionEnd: true,
        siblings: ws.roots.map((root) => root.dir),
        approved: this.approved(),
        now: this.now(),
      });
      for (const { root, result } of results) this.synced(root.name, result);
      // What the run committed to its branch leaves this machine with the sync.
      await this.pushBranches(roots);
    });
  }

  /**
   * Reports a sync and stops live runs whose claim lost to one pushed first from another clone.
   * The run writes nothing more and no release is written: the task belongs to the winner.
   */
  private synced(root: string, res: SyncResult): void {
    this.emit('sync', { root, ...res });
    for (const lost of res.lost) {
      for (const l of [...this.live.values()]) {
        const r = l.record;
        // A claim can lose in a mirror root, reported by its Master Repo's sync.
        if (r.root === (lost.root ?? root) && r.task === lost.task && r.agent === lost.actor) {
          this.emit('warn', `run ${r.id}: ${r.agent} lost the claim on ${lost.task}; stopping it`);
          this.safe(() => this.kill(r.id, 'lost-claim'));
        }
      }
    }
  }

  /** Reads everything the run wrote since the last read, in bounded chunks, and counts tokens. */
  private readLog(l: LiveRun): void {
    let size: number;
    try {
      size = statSync(l.record.log).size;
    } catch {
      return;
    }
    if (size <= l.offset) return;
    const fd = openSync(l.record.log, 'r');
    try {
      const buf = Buffer.alloc(Math.min(size - l.offset, 1024 * 1024));
      while (l.offset < size) {
        const n = readSync(fd, buf, 0, Math.min(buf.length, size - l.offset), l.offset);
        if (n <= 0) break;
        l.offset += n;
        l.meter.feed(l.decoder.write(buf.subarray(0, n)));
      }
    } finally {
      closeSync(fd);
    }
    l.record.tokens = l.meter.tokens;
    this.safe(() => this.readUsage(l));
  }

  // ---- Processes -----------------------------------------------------------------------------

  /**
   * Queues process work. The chain never breaks: a failure becomes a `warn`. With `rethrow`, the
   * caller also gets the error.
   */
  private procWork(fn: () => Promise<void>, rethrow = false): Promise<void> {
    const run = this.procChain.then(fn);
    const safe = run.catch((err: unknown) => {
      if (!rethrow) {
        this.emit('warn', `processes: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    this.procChain = safe;
    return rethrow ? run : safe;
  }

  /** Queues sync work: store syncs and branch pushes. A failure becomes a `warn`. */
  /** @internal Used by the Merger. */
  syncWork(fn: () => Promise<void>): Promise<void> {
    const safe = this.syncChain.then(fn).catch((err: unknown) => {
      this.emit('warn', err instanceof Error ? err.message : String(err));
    });
    this.syncChain = safe;
    return safe;
  }

  private procLister(): ProcLister {
    if (this.closed) throw new Error('swarmupd is stopping');
    this.lister ??= this.listerOpt ?? systemLister();
    return this.lister;
  }

  private snapshot(): Promise<ProcInfo[]> {
    try {
      return this.procLister().list();
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /** Ledgers need exact creation times; elsewhere swarmupd keeps none (fail closed). */
  private ledgerOn(): boolean {
    return !this.closed && this.procLister().precise;
  }

  /** Kills each entry only if its PID still runs the recorded process at the moment of the kill. */
  private async killVerified(entries: ProcEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const results = await this.procLister().kill(entries);
    applyKills(entries, results, Date.now());
  }

  private ledgerOf(r: RunRecord): ProcLedger {
    const ledger = this.store.procs(r.id);
    if (!ledger) {
      return { run: r.id, root_pid: r.pid, root_start: startMs(r.proc_start), entries: [] };
    }
    // Windows: the launcher takes over from the hidden cmd.exe as the root, so a ledger that
    // never saw it while the shell lived still finds it and what it started.
    if (r.shim_pid !== undefined && ledger.root_pid === r.shim_pid && r.pid !== r.shim_pid) {
      ledger.root_pid = r.pid;
      ledger.root_start = startMs(r.proc_start);
    }
    return ledger;
  }

  /** Adds the processes live runs started since the last look to their ledgers. */
  trackProcs(): Promise<void> {
    return this.procWork(async () => {
      const merge = this.mergeProc;
      if ((this.live.size === 0 && !merge) || !this.ledgerOn()) return;
      // The time before the snapshot: a process it shows alive was alive at that time or later.
      const now = Date.now();
      const snap = await this.snapshot();
      for (const l of [...this.live.values()]) {
        const ledger = this.ledgerOf(l.record);
        track(ledger, snap, now, this.lister?.ownPids?.() ?? [], this.lister?.clockSlack ?? 0);
        this.store.saveProcs(ledger);
      }
      if (merge) this.trackMerge(merge, snap, now);
    });
  }

  /**
   * Adds a merge command's processes from a snapshot to its ledger. The shell joins by PID while
   * the runner still holds it unreaped, so its creation time comes from the snapshot.
   */
  private trackMerge(
    m: { ledger: ProcLedger; running: () => boolean },
    snap: ProcInfo[],
    now: number,
  ): void {
    if (m.ledger.root_start === null && m.running()) {
      m.ledger.root_start = snap.find((p) => p.pid === m.ledger.root_pid)?.start ?? null;
    }
    track(m.ledger, snap, now, this.lister?.ownPids?.() ?? [], this.lister?.clockSlack ?? 0);
  }

  /**
   * Off Windows, where each merge command runs in a job object of its own instead (see
   * `CommandRunner`): follows each merge command's processes in a ledger, like a run's. A stop kills every one of
   * them, checked by creation time, and what a command leaves behind is killed when it exits.
   * What survives every kill is kept in `merge-procs.json`, and no merge or build starts in this
   * or the next swarmupd until it is gone, so a leftover build never races a new one.
   */
  /** @internal Used by the Merger. */
  mergeWatch(): CommandWatch {
    let m: { ledger: ProcLedger; running: () => boolean } | null = null;
    const look = async (): Promise<ProcInfo[] | null> => {
      if (!m || !this.ledgerOn()) return null;
      const now = Date.now();
      const snap = await this.snapshot();
      this.trackMerge(m, snap, now);
      return snap;
    };
    return {
      started: (pid, running) => {
        m = { ledger: { run: 'merge', root_pid: pid, root_start: null, entries: [] }, running };
        this.mergeProc = m;
        void this.procWork(async () => void (await look()));
      },
      stop: () =>
        this.procWork(async () => {
          const snap = await look();
          if (m && snap) await this.killVerified(survivors(m.ledger, snap));
        }),
      ended: () =>
        this.procWork(async () => {
          const ledger = m?.ledger;
          for (let round = 0; ledger; round++) {
            const snap = await look();
            if (!snap) break;
            const left = survivors(ledger, snap);
            if (left.length === 0) break;
            if (round >= REAP_ROUNDS) {
              const list = left.map((e) => `${e.name} ${e.pid}`).join(', ');
              this.emit('warn', `merge: still alive after ${REAP_ROUNDS} kills: ${list}`);
              this.saveMergeLeftovers([...this.mergeLeftovers(), ...left]);
              break;
            }
            await this.killVerified(left);
            await sleep(500);
          }
          if (this.mergeProc === m) this.mergeProc = null;
          m = null;
        }),
    };
  }

  /** Processes merge commands left behind that no kill ended, by PID and creation time. */
  /** @internal Used by the Merger. */
  mergeLeftovers(): ProcEntry[] {
    return this.store.readJson<ProcEntry[]>('merge-procs.json', []);
  }

  private saveMergeLeftovers(left: ProcEntry[]): void {
    this.store.writeJson('merge-procs.json', left);
  }

  /**
   * Looks at the leftovers of earlier merge commands, kills the ones still running and keeps
   * those no kill ends; the next merge starts once none is left.
   */
  /** @internal Used by the Merger. */
  clearMergeLeftovers(): void {
    this.mergeClearing = this.procWork(async () => {
      if (this.closed) return;
      // Without exact creation times no ledger was kept, so nothing can be told apart.
      if (!this.procLister().precise) return this.saveMergeLeftovers([]);
      const ledger: ProcLedger = {
        run: 'merge',
        root_pid: 0,
        root_start: null,
        entries: this.mergeLeftovers(),
      };
      let alive = survivors(ledger, await this.snapshot());
      if (alive.length > 0) {
        await this.killVerified(alive);
        await sleep(500);
        alive = survivors(ledger, await this.snapshot());
      }
      this.saveMergeLeftovers(alive);
      if (alive.length > 0) {
        const list = alive.map((e) => `${e.name} ${e.pid}`).join(', ');
        this.emit('warn', `merge: waiting for what an earlier merge left running: ${list}`);
      }
    }).finally(() => {
      this.mergeClearing = null;
      if (this.mergeLeftovers().length === 0) void this.merger.mergeTick();
    });
  }

  /**
   * Windows: once the launcher reports in, the record names it (PID, image and creation time,
   * read while it waits for the command), and only then does the launcher get the command. An
   * swarmupd that adopts the run later follows a process that outlives this one; if this swarmupd exits
   * first, the launcher starts nothing. A launch that fails here ends the run.
   */
  private async handOver(l: LiveRun, launch: Launch, prompt: string): Promise<void> {
    const r = l.record;
    try {
      const pid = await launch.ready;
      const start = await processStart(pid);
      if (l.launch !== launch) return;
      if (!start) throw new Error(`launcher ${pid} is gone`);
      r.pid = pid;
      r.image = launch.image;
      r.proc_start = start;
      this.store.save(r);
      l.launch = undefined;
      launch.go(prompt);
      // A stop while it launched left this run's handle referenced; it now outlives swarmupd.
      if (this.stopping) l.child?.unref();
      this.emit('run', r);
    } catch (err) {
      if (l.launch !== launch) return;
      this.emit('warn', `run ${r.id}: ${err instanceof Error ? err.message : String(err)}`);
      l.killReason ??= 'launch-failed';
      this.abortLaunch(l);
    }
  }

  /** Ends a run whose launcher has not had the command: it exits without starting anything. */
  private abortLaunch(l: LiveRun): void {
    l.launch?.abort();
    l.launch = undefined;
    if (l.child && l.child.exitCode === null) l.child.kill('SIGKILL');
  }

  /**
   * After a run ends: one last look for its processes, including children whose parent already
   * exited, then kill every one still alive, checking each again until none is left or
   * `REAP_ROUNDS` kills failed. Leftovers stay on the run as `procs_left`.
   */
  reap(id: string): Promise<void> {
    return this.procWork(async () => {
      for (let round = 0; ; round++) {
        const r = this.store.get(id);
        if (!r || r.status !== 'ended' || !this.ledgerOn()) return;
        const now = Date.now();
        const snap = await this.snapshot();
        const ledger = this.ledgerOf(r);
        track(ledger, snap, now, this.lister?.ownPids?.() ?? [], this.lister?.clockSlack ?? 0);
        const left = survivors(ledger, snap);
        const give = left.length > 0 && round >= REAP_ROUNDS;
        if (left.length > 0 && !give) await this.killVerified(left);
        this.store.saveProcs(ledger);
        // Only a checked result counts: none left, or what survived every kill round.
        const settled = left.length === 0 || give;
        if (settled && (r.procs_left ?? 0) !== left.length) {
          r.procs_left = left.length || undefined;
          this.store.save(r);
          this.emit('run', r);
        }
        if (left.length === 0) return;
        if (give) {
          const list = left.map((e) => `${e.name} ${e.pid}`).join(', ');
          this.emit('warn', `run ${id}: still alive after ${REAP_ROUNDS} kills: ${list}`);
          return;
        }
        await sleep(500);
      }
    });
  }

  /** At startup: reaps ended runs of the last days whose ledgers still have processes alive. */
  sweep(): Promise<void> {
    const since = Date.now() - SWEEP_DAYS * 24 * 60 * 60_000;
    const due = this.store.list().filter((r) => {
      if (r.status !== 'ended' || Date.parse(r.ended_at ?? r.started_at) < since) return false;
      return this.store.procs(r.id)?.entries.some((e) => !e.gone_at) ?? false;
    });
    return Promise.all(due.map((r) => this.reap(r.id))).then(() => undefined);
  }

  /** The run's processes, each marked alive or not from a fresh snapshot. */
  async procs(id: string): Promise<ProcView[]> {
    const r = this.run(id);
    const snap = await this.snapshot();
    return viewLedger(this.ledgerOf(r), snap);
  }

  /**
   * Kills what an ended run left behind; a live run is stopped with `kill` instead. With `pid`,
   * kills that one ledger process, unsure ones included, after a human checked it.
   */
  async reapNow(id: string, pid?: number): Promise<ProcView[]> {
    const r = this.run(id);
    if (r.status !== 'ended') {
      throw new OpsError(`run ${id} is live: kill the run to stop its processes`);
    }
    if (pid === undefined) {
      await this.reap(id);
      return this.procs(id);
    }
    await this.procWork(async () => {
      const ledger = this.ledgerOf(r);
      const snap = await this.snapshot();
      const hit = survivors(ledger, snap, { unsure: true }).filter((e) => e.pid === pid);
      if (hit.length === 0) throw new OpsError(`no live process ${pid} in run ${id}'s ledger`);
      const results = await this.procLister().kill(hit);
      applyKills(hit, results, Date.now());
      const res = results.get(pid);
      if (res === 'other') throw new OpsError(`PID ${pid} runs another process now; left alone`);
      if (res === 'error') throw new OpsError(`could not kill ${pid}`);
      this.store.saveProcs(ledger);
    }, true);
    return this.procs(id);
  }

  // ---- The loop ------------------------------------------------------------------------------

  /**
   * Picks up runs an earlier swarmupd started that are still alive; the rest are marked lost. Runs
   * that ended under it before their wrap-up was over finish it here.
   */
  adopt(): void {
    const records = this.store.list();
    // In `ending` before any run is adopted, so a parent that turns out to have ended waits for
    // its helpers' wrap-ups.
    const unwrapped = records.filter(
      (r) =>
        r.status === 'ended' &&
        r.wrap_up !== undefined &&
        r.wrap_up !== 'done' &&
        !this.ending.has(r.id),
    );
    for (const r of unwrapped) this.ending.set(r.id, r);
    for (const r of records) {
      if (r.status !== 'running' || this.live.has(r.id)) continue;
      const l: LiveRun = {
        record: r,
        meter: new UsageMeter(),
        offset: 0,
        decoder: new StringDecoder('utf8'),
      };
      this.live.set(r.id, l);
      const same = sameProcess(r);
      if (same === false) this.finish(r.id, null);
      else if (same === 'unknown') void this.recheckAdopted(l);
    }
    for (const r of unwrapped) {
      this.emit('warn', `run ${r.id}: resuming its wrap-up (${r.wrap_up}) after a restart`);
      this.startWrapUp(r, true);
    }
  }

  /**
   * An adopted run whose creation time could not be read at adoption: reads it again without
   * blocking, and ends the run as lost once it shows another process. Until then it counts as the
   * run's; a kill checks the creation time at the moment of the kill either way. `stop` cancels
   * the wait and the pending read, so neither keeps swarmupd from exiting; the next swarmupd checks again.
   */
  private async recheckAdopted(l: LiveRun): Promise<void> {
    const r = l.record;
    const signal = this.stopAbort.signal;
    this.emit(
      'warn',
      `run ${r.id}: could not read the creation time of PID ${r.pid}; checking again`,
    );
    for (let attempt = 0; attempt < ADOPT_RECHECKS; attempt++) {
      if (attempt > 0) await sleepUnless(ADOPT_RECHECK_MS, signal);
      if (this.stopping || this.live.get(r.id) !== l) return;
      const now = await processStart(r.pid, signal);
      if (this.stopping || this.live.get(r.id) !== l) return;
      if (now === r.proc_start) return;
      if (now !== null || !isAlive(r.pid)) {
        this.finish(r.id, null);
        return;
      }
    }
    this.emit('warn', `run ${r.id}: creation time of PID ${r.pid} still unreadable; kept adopted`);
  }

  start(): void {
    this.adopt();
    this.safe(() => this.startSignInChecks());
    this.safe(() => this.chat.resume());
    void this.sweep();
    this.timer = setInterval(() => void this.tick(), this.config.tick_seconds * 1000);
    // Processes are looked at more often than the tick, so short-lived parents are seen.
    this.procTimer = setInterval(() => void this.trackProcs(), this.config.proc_seconds * 1000);
    this.watchLag();
  }

  /**
   * Warns when swarmupd's event loop was held for more than {@link LAG_WARN_MS}, with what it was
   * doing. While it is held, the API answers nothing: the app's New task waited 100 s for a
   * synchronous cleanup on 2026-11-21. The warning names such a step, so it can be fixed.
   */
  private watchLag(): void {
    let last = Date.now();
    this.lagTimer = setInterval(() => {
      const now = Date.now();
      const held = now - last - LAG_TICK_MS;
      last = now;
      if (held < LAG_WARN_MS) return;
      const doing = [
        this.housekeeping ? 'housekeeping' : '',
        this.merger.merging ? `a merge of ${this.merger.merging.ref}` : '',
        this.live.size > 0 ? `${this.live.size} live run(s)` : '',
      ].filter(Boolean);
      this.emit(
        'warn',
        `swarmupd was busy for ${(held / 1000).toFixed(1)} s and answered nothing meanwhile` +
          (doing.length > 0 ? ` (during ${doing.join(', ')})` : ''),
      );
    }, LAG_TICK_MS);
    this.lagTimer.unref?.();
  }

  /**
   * Stops the loop. Runs keep going unless `killRuns`; the next swarmupd adopts them. Where runs
   * cannot outlive swarmupd (`runsOutlive` off), they are stopped like `killRuns`, so they end with
   * their claims released instead of being cut off when this process exits.
   */
  stop(opts: { killRuns?: boolean } = {}): void {
    this.stopping = true;
    this.stopAbort.abort();
    // Closed once the merge under way, if any, has recorded how it ended; at once without one, so
    // the state folder can go right after a stop (Windows keeps an open file's folder).
    if (this.merger.merging) void this.merger.merging.done.finally(() => this.closeState());
    else this.closeState();
    // A merge stops before the base moves; the next swarmupd starts it again.
    this.merger.merging?.runner.stop();
    // Review checks stop too; the next swarmupd runs them again before the review starts.
    this.reviewChecking?.runner.stop();
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    if (this.procTimer) clearInterval(this.procTimer);
    this.procTimer = undefined;
    if (this.lagTimer) clearInterval(this.lagTimer);
    this.lagTimer = undefined;
    this.chat.close();
    if (opts.killRuns || !this.runsOutlive) {
      this.killingAll = true;
      for (const id of [...this.live.keys()]) this.kill(id, 'shutdown');
      return;
    }
    // Live runs stay with the next swarmupd: their handles must not keep this process alive, or
    // a stop or restart waits for every run to end. A run still launching keeps its handle
    // until `close` settles it.
    for (const l of this.live.values()) {
      if (l.launch) continue;
      l.child?.unref();
      (l.child?.stdin as unknown as { unref?: () => void } | null)?.unref?.();
    }
  }

  /**
   * Stops accepting launches if no run is live, and says whether it did. Checked and set in one
   * step, so no launch can slip in between; for a shutdown that must not stop agents.
   */
  quiesceIfIdle(): boolean {
    if (this.live.size > 0 || this.ending.size > 0) return false;
    this.stopping = true;
    return true;
  }

  /**
   * After `stop`: waits for killed runs to end (up to 10 s) and for the cleanup of their
   * processes, then closes the process lister. Windows: a run left to the next swarmupd whose
   * launcher has not had its command yet gets up to 5 s to finish launching; after that it ends
   * here, with its claim released, since only a recorded launcher outlives swarmupd.
   */
  async close(): Promise<void> {
    const deadline = Date.now() + 10_000;
    while (this.killingAll && this.live.size > 0 && Date.now() < deadline) await sleep(50);
    const launching = (): LiveRun[] => [...this.live.values()].filter((l) => l.launch);
    const settle = Date.now() + 5_000;
    while (launching().length > 0 && Date.now() < settle) await sleep(50);
    const cut = launching();
    for (const l of cut) {
      l.killReason ??= 'shutdown';
      this.abortLaunch(l);
    }
    const ends = Date.now() + 10_000;
    while (cut.some((l) => this.live.get(l.record.id) === l) && Date.now() < ends) await sleep(50);
    // Ended runs finish their wrap-up: reaping, helpers, the leftover commit, the task events.
    const wrapped = Date.now() + HELPER_END_MS + 10_000;
    while (this.ending.size > 0 && Date.now() < wrapped) await sleep(50);
    // A merge plan under way starts nothing once swarmupd stops; it ends at its next git answer.
    await this.merger.mergePlan;
    await this.merger.merging?.done;
    await this.reviewChecking?.done;
    // A sync or push under way finishes, so no rebase or commit is cut off halfway.
    await this.syncChain;
    // A definitions commit lookup writes its snapshot to state.db before it closes.
    await this.defsState.settled();
    await this.procChain;
    // A worktree under way is finished, so git leaves no half-made one behind.
    await Promise.all([...this.makingWorktrees.values()]);
    // A reclaim under way stops at its next worktree; the one git is removing is finished.
    await this.housekeeping;
    // `stop` aborted them; each ends at once.
    await Promise.all([...this.signInRuns]);
    this.closed = true;
    this.lister?.close();
    this.lister = undefined;
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.trackProcs();
      this.watchRuns();
      this.safe(() => this.writePresences());
      // Before anything reads limits or models, so a changed swarm.yaml applies this tick.
      this.safe(() => this.defsTick());
      if (this.config.sync) await this.syncRoots();
      // Before the wake plan, so a build swarmupd starts again holds its checkout from this tick.
      await this.merger.mergeTick();
      // Before every launch-producing path. It marks a due repair even when git work delays the
      // sweep, and starts the repair hold before schedules, chat, wake or API work can race it.
      this.housekeepingTick();
      // After the merge step, which may move a checkout; the rest of the tick runs no await, so
      // the states hold for its launches.
      // Before the wake plan, off the event loop, so a review run that starts in this tick has
      // the list in its prompt.
      await this.testChangesTick();
      // Before the wake plan too, so a Codex PM run that starts in this tick has the releases.
      await this.releasesTick();
      // Before the wake plan, so a run an experiment gives a `from_ref` variant reads no git.
      await keepRefVariants(this.defsRoots());
      const states = await this.readCheckouts();
      this.tickStates = states;
      this.dirtyHolds = new Map();
      try {
        this.safe(() => this.signInTick());
        // Before wake, so work handed over from a signed-out provider starts this tick.
        if (!this.stopping) this.safe(() => this.signedOutHandoffs());
        // Before wake, so a review moved to the author's provider starts this tick (AO-0341).
        if (!this.stopping) this.safe(() => this.trackHolds());
        if (!this.stopping) this.safe(() => this.reviewFallbacks());
        this.runSchedules();
        // Before wake, so a task a repeat creates now can start this tick.
        this.safe(() => this.runRepeats());
        // Before wake: a person waiting for a reply comes before inbox work of the same agent.
        if (!this.stopping) this.safe(() => this.chat.tick());
        // Before wake, so a plan a crash left half applied is whole before its tasks start.
        if (!this.stopping) this.applyPlans();
        // Before wake, so an accepted finding gets its owner and starts in the same tick.
        if (!this.stopping) this.routeOwners();
        // Before wake, so the author of a task at its review limit is not started again.
        if (!this.stopping) this.stopReviewLoops();
        // Before wake, so the check gets its run before inbox work of the same PM.
        if (!this.stopping) this.safe(() => this.planCheck());
        this.wake();
      } finally {
        const holds = this.dirtyHolds;
        this.dirtyHolds = null;
        this.safe(() => this.dirtyTick(holds));
        this.tickStates = null;
      }
      this.safe(() => this.notifyTick());
      this.scoresTick();
      this.safe(() => this.improveTick());
      this.rubricTick();
      this.emit('tick');
    } finally {
      this.ticks++;
      this.ticking = false;
    }
  }

  /** This machine's presence in each root it syncs, so other clones see it alive. */
  private writePresences(): void {
    if (!presenceSlug(this.user.machine)) return;
    const live = this.liveRecords();
    const p = {
      machine: this.user.machine!,
      last_seen: new Date(this.now()).toISOString(),
      live_runs: live.length,
      version: this.version,
      build: this.build,
      agents: [...new Set(live.map((r) => r.agent))].sort(),
    };
    for (const root of this.ws().roots) {
      if (root.isMirror) continue;
      writePresence(root, p, undefined, this.now());
    }
  }

  /**
   * Tells the human, once per checkout until it is clean again, that its uncommitted changes
   * hold a writing run while no run works there to commit them (AO-0137). Before, the hold
   * showed only in `swarmup waits` and the app's Waiting list. A checkout with a live or ending run
   * is left alone: the changes may be that run's work, which its wrap-up commits.
   */
  private dirtyTick(holds: Map<string, DirtyHold>): void {
    const told = this.store.readJson<DirtyNotices>('dirty-checkouts.json', {});
    let changed = false;
    // A checkout no run waits on any more is forgotten once clean, so new changes there are news.
    for (const top of Object.keys(told)) {
      if (holds.has(top)) continue;
      const changes = this.changesIn(top);
      if (!(changes instanceof Error) && changes.length === 0) {
        delete told[top];
        changed = true;
      }
    }
    const live = this.liveRecords();
    for (const [top, hold] of holds) {
      if (told[top]) continue;
      if (live.some((r) => r.cwd !== undefined && samePath(this.checkoutTop(r.cwd), top))) continue;
      const ws = this.ws(DIRTY_ACTOR);
      const human = this.user.me ?? ws.roots[0]?.config.human;
      if (!human) continue;
      const what = hold.task ? ` on ${hold.task}` : '';
      const more = hold.count > 1 ? ` and ${hold.count - 1} more` : '';
      const text =
        `${hold.agent} waits to work${what} in ${top}, but that checkout has uncommitted ` +
        `changes and no run works in it: ${hold.file}${more}. Commit, stash or discard them, ` +
        `and writing runs start there again.`;
      try {
        ws.post(DIRTY_CHANNEL, text, { to: [human], task: hold.task });
      } catch (err) {
        // Recorded anyway, so a refused post warns once instead of every tick.
        this.emit('warn', `cannot tell ${human} about the changes in ${top}: ${String(err)}`);
      }
      told[top] = { file: hold.file, at: new Date(this.now()).toISOString() };
      changed = true;
    }
    if (changed) this.store.writeJson('dirty-checkouts.json', told);
  }

  private notifier?: Notifier;

  /** Offers new inbox items for the human and failed runs to the webhook, if one is set. */
  /**
   * Computes the scores again once a minute at most, off the tick: a refresh does work only when
   * a task or run changed since the last one, such as a run end, a verdict or a merge.
   */
  private scoresTick(): void {
    if (this.stopping || this.closed || this.now() - this.scoresAt < 60_000) return;
    this.scoresAt = this.now();
    this.refreshScores().catch((err: unknown) => {
      this.emit('warn', `scores: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * The self-improvement loop, once a minute at most: the trigger (itself at most every
   * `improve.check_hours`, and only when `improve.enabled`) and the benchmark gate.
   */
  private improveTick(): void {
    if (this.stopping || this.closed || this.now() - this.improveAt < 60_000) return;
    this.improveAt = this.now();
    for (const t of this.improver.triggerTick()) {
      this.emit('warn', `improve: filed ${t.id} for ${t.owner}: ${t.title}`);
    }
    this.improver.gateTick();
    this.safe(() => this.recordBenchResults());
  }

  /** What `bench_results` holds of each run, by run id; read from `state.db` once. */
  private benchRecorded: Map<string, string> | null = null;

  /**
   * Writes the attempts of bench runs that finished, or were judged again, since the last look
   * into `state.db` `bench_results` (W5 phase 5): runs the app or the improvement gate started,
   * and those in `swarmupd.bench.results`. Returns how many rows it wrote.
   */
  recordBenchResults(): number {
    if (!this.state) return 0;
    this.benchRecorded ??= this.state.benchRecorded();
    const rows = this.bench.unrecorded(this.benchRecorded);
    if (rows.length === 0) return 0;
    this.state.saveBenchResults(rows);
    for (const r of rows) this.benchRecorded.set(r.run, r.summary_at);
    return rows.length;
  }

  /** What the bench runner needs: the state folder, the roots, `swarmupd.bench` and the env. */
  benchHost(): BenchHost {
    let roots: Array<{ name: string; dir: string }> = [];
    try {
      roots = this.ws()
        .roots.filter((r) => !r.isMirror)
        .map((r) => ({ name: r.name, dir: r.dir }));
    } catch {
      // No root set up: no root's sets.
    }
    return {
      stateDir: this.store.dir,
      roots,
      config: this.config.bench,
      configPath: this.configPath,
      env: this.context.env,
      runtimes: this.config.runtimes,
    };
  }

  /**
   * The rubric scorers (W5 phase 5), once a minute at most and one pass at a time, off the tick:
   * only with `swarmupd.judge.scorers` on, since each judgment spends tokens.
   */
  private rubricTick(): void {
    if (this.stopping || this.closed || !this.config.judge.scorers || this.rubricBusy) return;
    if (this.now() - this.rubricAt < 60_000) return;
    this.rubricAt = this.now();
    this.rubricBusy = this.judgeRubrics()
      .catch((err: unknown) => {
        this.emit('warn', `rubric scorers: ${err instanceof Error ? err.message : String(err)}`);
        return 0;
      })
      .finally(() => {
        this.rubricBusy = null;
      });
  }

  /**
   * One pass of the rubric scorers: judges up to `max` closed tasks they take, records each in
   * `state.db`, and scores again when it judged any. Returns how many it judged.
   */
  async judgeRubrics(max = 5): Promise<number> {
    const stop = new AbortController();
    const watch = setInterval(() => {
      if (this.stopping) stop.abort();
    }, 1000);
    let settings: Record<string, ScorerSetting> = {};
    try {
      settings = scorerSettings(this.user);
    } catch {
      // `refreshScores` warns about it.
    }
    try {
      const n = await runRubricScorers(
        {
          now: () => this.now(),
          ws: () => this.ws(),
          runs: () => this.runs(),
          judge: () => this.config.judge,
          runtimes: () => this.config.runtimes,
          merging: () => Object.keys(this.config.merge),
          machine: () => this.user.machine,
          settings: () => settings,
          db: this.state,
          repos: (root) => [this.codeDirOf(root), root.dir],
          env: () => this.commandEnv(),
          held: (runtime) => this.providerHold(runtime)?.text ?? null,
          ...(this.judgeRunner ? { runner: this.judgeRunner } : {}),
          signal: stop.signal,
          warn: (m) => this.emit('warn', m),
        },
        { max },
      );
      if (n > 0) await this.refreshScores(true);
      return n;
    } finally {
      clearInterval(watch);
    }
  }

  /** The score rows rubric scorers gave (W5 phase 5), kept in state.db; none when it fails. */
  rubricResults(): ScoreResult[] {
    try {
      return this.state?.rubricResults<ScoreResult>() ?? [];
    } catch {
      return [];
    }
  }

  /** The scores, computed again first when something changed, or always with `force`. */
  refreshScores(force = false): Promise<ScoreResult[]> {
    let settings = {};
    try {
      settings = scorerSettings(this.user);
    } catch (err) {
      this.emit('warn', `${(err as Error).message}; scoring with the defaults`);
    }
    return this.scores.refresh(this.ws(), this.runs(), settings, force);
  }

  private notifyTick(): void {
    const cfg = this.config.notify;
    if (!cfg.webhook) return;
    this.notifier ??= new Notifier(this.store, (m) => this.emit('warn', m));
    const items: NotifyItem[] = [];
    const me = this.user.me;
    if (me) {
      const ws = this.ws();
      for (const it of ws.inbox(me)) {
        // Asks and reviews come from the task's state: key them by the event that started this
        // round, so a second round on the same task is news too.
        let event = it.event;
        if (!event && (it.kind === 'ask' || it.kind === 'review')) {
          const types = it.kind === 'ask' ? ['ask', 'block'] : ['review'];
          event = [...ws.showEvents(it.task).events]
            .reverse()
            .find((e) => types.includes(e.type))?.id;
        }
        items.push({
          key: `${it.kind}:${it.task}:${event ?? ''}`,
          kind: it.kind,
          line: `${it.task} ${it.kind}: ${it.summary || it.title}`,
        });
      }
    }
    const day = this.now() - 86_400_000;
    for (const r of this.store.list()) {
      if (r.status !== 'ended' || !r.ended_at || Date.parse(r.ended_at) < day) continue;
      const failed =
        (r.reason === 'exit' && r.exit !== 0) ||
        r.reason === 'lost' ||
        r.reason === 'budget' ||
        r.reason === 'tokens';
      if (!failed) continue;
      items.push({
        key: `run:${r.id}`,
        kind: 'run-failed',
        line: `run of ${r.agent}${r.task ? ` on ${r.root}/${r.task}` : ''} ended: ${r.reason === 'exit' ? `exit ${r.exit}` : r.reason}`,
      });
    }
    this.notifier.offer(items, cfg);
    // flush never throws, but nothing a webhook does may reach the tick.
    this.notifier.flush(cfg, this.now()).catch(() => this.emit('warn', 'notify: send failed'));
  }

  /** Sends a sample message to the webhook; the result never holds the URL. */
  async notifyTest(): Promise<{ ok: boolean; error?: string }> {
    const cfg = this.config.notify;
    if (!cfg.webhook) return { ok: false, error: 'no webhook set' };
    let error: string | undefined;
    const n = new Notifier(this.store, (m) => {
      error = m;
    });
    const ok = await n.send(
      cfg.webhook,
      'SwarmUp: test message from swarmupd. Notifications work.',
    );
    return ok ? { ok } : { ok, error };
  }

  private watchRuns(): void {
    const now = this.now();
    for (const [id, l] of [...this.live]) {
      // A helper whose parent is gone (also after a swarmupd restart) ends with it.
      if (l.record.parent && !this.live.has(l.record.parent)) {
        if (!l.killReason) this.safe(() => this.kill(id, 'parent-ended'));
        continue;
      }
      if (!l.child && !isAlive(l.record.pid)) {
        this.finish(id, null);
        continue;
      }
      const before = l.record.tokens;
      this.readLog(l);
      const r = l.record;
      if (now - Date.parse(r.started_at) > r.budget_minutes * 60_000) {
        this.kill(id, 'budget');
        continue;
      }
      if (r.token_budget && r.tokens > r.token_budget) {
        this.kill(id, 'tokens');
        continue;
      }
      if (r.tokens !== before) {
        this.store.save(r);
        this.emit('run', r);
      }
      if (r.task && r.root) this.safe(() => this.renewLease(r, now));
    }
  }

  /** Renews the run's claim when less than half of the lease is left. */
  private renewLease(r: RunRecord, now: number): void {
    const ws = this.ws(r.agent, r.id);
    const ref = `${r.root}/${r.task}`;
    const v = ws.view(ref);
    if (!ws.holdsClaim(ref) || !v.leaseUntil) return;
    const leases = ws.resolve(ref).root.config.leases;
    const full = (v.status === 'claimed' ? leases.claim_minutes : leases.work_minutes) * 60_000;
    if (Date.parse(v.leaseUntil) - now < full / 2) ws.renew(ref, r.id);
  }

  /** Syncs the roots whose pull or push is due, then pushes task branches where a push is. */
  private syncRoots(): Promise<void> {
    const ws = this.ws();
    const pushing: Root[] = [];
    const due = ws.roots.filter((root) => {
      const d = syncDue(root, this.now());
      if (d.push) pushing.push(root);
      return d.pull || d.push;
    });
    if (due.length === 0) return Promise.resolve();
    // A due root brings its mirror partner, so the copy in the Master Repo keeps up.
    const targets = [...new Set(due.flatMap((root) => mirrorPartners(root, ws.roots, this.user)))];
    void this.syncWork(async () => {
      const results = await syncAllAsync(targets, this.user, {
        auto: true,
        siblings: ws.roots.map((root) => root.dir),
        approved: this.approved(),
        now: this.now(),
      });
      for (const { root, result } of results) this.synced(root.name, result);
    });
    return this.syncWork(() => this.pushBranches(pushing));
  }

  // ---- Pushing task branches ------------------------------------------------------------------

  /**
   * Pushes the task branches of each repo the roots live in, those with commits no base and no
   * remote branch holds, so unmerged work is not only on this machine. Then deletes the remote
   * branches of merged work whose base the remote has. A repo is skipped when any of its roots
   * has `swarmupd.push_branches.<root>` set to false.
   */
  private async pushBranches(roots: Root[]): Promise<void> {
    const repos = new Map<string, Root[]>();
    // Each root's code checkout: the store's own repo, or `swarmupd.code` (AO-0252).
    for (const root of roots) {
      const top = await this.codeTopAsync(root);
      if (!top) continue;
      const key = [...repos.keys()].find((t) => samePath(t, top)) ?? top;
      repos.set(key, [...(repos.get(key) ?? []), root]);
    }
    if (repos.size === 0) return;
    const state = this.branchState();
    const prefixes = Object.keys(this.config.runtimes).map((r) => `${r}/`);
    for (const [top, inRepo] of repos) {
      if (inRepo.some((r) => this.config.push_branches[r.name] === false)) continue;
      const pusher = new BranchPusher(top, this.commandEnv());
      const head = await pusher.headBranch();
      const bases = [
        ...new Set([
          ...(head ? [head] : []),
          ...inRepo.flatMap((r) => this.config.merge[r.name]?.base ?? []),
        ]),
      ];
      const round = await pusher.pushNew({
        prefixes,
        bases,
        merged: state.merged[top] ?? {},
        seen: state.seen[top] ?? {},
      });
      state.seen[top] = round.seen;
      this.emit('branches', { top, ...round });
      for (const h of round.held) this.emit('warn', `push of ${h.branch}: ${h.why}`);
      if (round.error) this.emit('warn', round.error);
      if (round.remote && !round.error) {
        const remote = round.remote;
        const tracking = await pusher.tips([`refs/remotes/${remote}`]);
        const kept: PendingDelete[] = [];
        for (const d of state.deletes) {
          const baseTip = tracking.get(`refs/remotes/${remote}/${d.base}`);
          if (d.top !== top || !(await this.deleteMerged(pusher, remote, d, baseTip))) kept.push(d);
        }
        state.deletes = kept;
      }
      // Merged tips that are no longer a branch's tip need no remembering. One ref listing
      // answers the common cases, a branch still at its approved tip or gone, without a git call
      // per branch: on Windows each costs about 60 ms (AO-0164).
      const merged = state.merged[top];
      if (merged && Object.keys(merged).length > 0) {
        const tips = await pusher.tips(['refs/heads']);
        for (const [b, approved] of Object.entries(merged)) {
          const tip = tips.get(`refs/heads/${b}`);
          if (tip === approved) continue;
          if (!tip || !(await pusher.isAncestor(tip, approved))) delete merged[b];
        }
      }
    }
    this.store.writeJson('branches.json', state);
  }

  /** Pushes a merged `commit` as `base` from a code checkout with no task store (AO-0252). */
  /** @internal Used by the Merger. */
  async pushBase(ref: string, top: string, base: string, commit: string): Promise<void> {
    const why = await new BranchPusher(top, this.commandEnv()).pushBase(base, commit);
    if (why) this.emit('warn', `merge of ${ref}: ${why}`);
    else this.emit('merge', `${ref}: pushed ${base} (${short(commit)}) from ${top}`);
  }

  /**
   * Deletes the remote branch of work swarmupd merged, once the remote's base has the merged commit.
   * Returns true when the delete is settled: done, not needed, or refused for good. `baseTip` is
   * the remote base's tip from this round's ref listing; while it is the one a round already
   * found without the commit, nothing is asked of git.
   */
  private async deleteMerged(
    pusher: BranchPusher,
    remote: string,
    d: PendingDelete,
    baseTip: string | undefined,
  ): Promise<boolean> {
    if (baseTip && d.remote_tip === baseTip) return false;
    if (!(await pusher.isAncestor(d.commit, `refs/remotes/${remote}/${d.base}`))) {
      if (baseTip) d.remote_tip = baseTip;
      return false;
    }
    try {
      const r = await pusher.deleteRemote(remote, d.branch, d.approved);
      if (r === 'deleted') {
        this.emit('warn', `push: deleted ${remote}/${d.branch}, merged into ${d.base} (${d.ref})`);
      } else if (r !== 'absent') {
        this.emit('warn', `push: ${r} (${d.ref})`);
      }
      return true;
    } catch (err) {
      this.emit('warn', `push: could not delete ${remote}/${d.branch}: ${gitError(err)}`);
      return false;
    }
  }

  /**
   * Remembers commits swarmupd merged into `base` of the repo at `top`, by {@link patchKey}, for
   * {@link approved}. Keys older than {@link APPROVED_DAYS} days go: by then the sync has pushed
   * the commit, or a person has to.
   */
  /** @internal Used by the Merger. */
  approveCommits(top: string, base: string, keys: string[]): void {
    if (keys.length === 0) return;
    const scopes = this.approvedScopes();
    let scope = scopes.find((s) => s.base === base && samePath(s.top, top));
    if (!scope) {
      scope = { top, base, keys: {} };
      scopes.push(scope);
    }
    const at = new Date(this.now()).toISOString();
    for (const k of keys) scope.keys[k] = at;
    this.store.writeJson('approved.json', { scopes } satisfies ApprovedState);
  }

  /**
   * The approvals in `approved.json` younger than {@link APPROVED_DAYS} days, per repo and base.
   * A file without `scopes` (AO-0193's first, unscoped form) approves nothing.
   */
  private approvedScopes(): ApprovedScope[] {
    const s = this.store.readJson<Partial<ApprovedState>>('approved.json', {});
    const now = this.now();
    const out: ApprovedScope[] = [];
    for (const scope of Array.isArray(s.scopes) ? s.scopes : []) {
      if (typeof scope?.top !== 'string' || typeof scope.base !== 'string') continue;
      const keys: Record<string, string> = {};
      for (const [k, at] of Object.entries(scope.keys ?? {})) {
        // An unreadable date is NaN, which fails the test: such a key goes too.
        if (now - Date.parse(at) < APPROVED_DAYS * 86_400_000) keys[k] = at;
      }
      if (Object.keys(keys).length > 0) out.push({ top: scope.top, base: scope.base, keys });
    }
    return out;
  }

  /**
   * For the task store sync, the patch keys of commits swarmupd merged into a branch of a repo: a
   * base that holds merged code is pushed with its store commits instead of held back for good
   * (AO-0193). Read when the sync asks, so expiry and merges since the sync began count.
   */
  private approved(): (top: string, branch: string) => ReadonlySet<string> {
    return (top, branch) =>
      new Set(
        this.approvedScopes()
          .filter((s) => s.base === branch && samePath(s.top, top))
          .flatMap((s) => Object.keys(s.keys)),
      );
  }

  /** What branch pushing keeps between rounds, in `branches.json`. */
  private branchState(): BranchState {
    const s = this.store.readJson<Partial<BranchState>>('branches.json', {});
    return { seen: s.seen ?? {}, merged: s.merged ?? {}, deletes: s.deletes ?? [] };
  }

  /**
   * Remembers a branch swarmupd merged: its approved tip is not pushed again, and its remote branch
   * is deleted once the remote's base has `commit`.
   */
  /** @internal Used by the Merger. */
  branchMerged(
    ref: string,
    rootName: string,
    branch: string,
    approved: string,
    base: string,
    commit: string,
  ): void {
    if (this.config.push_branches[rootName] === false) return;
    // A review that names a base as its branch (`<commit> on branch v2`) merges nothing to clean
    // up: the base's remote branch is never deleted (AO-0193).
    if (branch === base || Object.values(this.config.merge).some((m) => m.base === branch)) return;
    const root = this.ws().roots.find((r) => r.name === rootName);
    const top = root ? this.codeTopOf(root) : null;
    if (!top) return;
    // Queued: a push round under way holds `branches.json` until it ends.
    void this.syncWork(async () => {
      const state = this.branchState();
      state.merged[top] = { ...state.merged[top], [branch]: approved };
      state.deletes = [
        ...state.deletes.filter((d) => d.top !== top || d.branch !== branch),
        { top, branch, approved, base, commit, ref },
      ];
      this.store.writeJson('branches.json', state);
    });
  }

  // ---- Checks for reviewers that cannot run them (AO-0296) -------------------------------------

  /**
   * The merge setting whose checks swarmupd still has to run before a review run of `agent` on
   * the review request `key` starts, or null: the reviewer runs its own checks, the root names
   * none, or they ran already. Reads no file and runs no git, so wake plans may ask.
   */
  private reviewChecksDue(
    agent: string,
    rootName: string | undefined,
    key: string | undefined,
  ): MergeConfig | null {
    if (!rootName || !key || this.reviewChecks.has(key)) return null;
    const cfg = this.config.merge[rootName];
    const writes = roleLimits(this.config, roleOf(agent)).writes;
    return needsReviewChecks(agent, writes, this.config.review_checks, cfg) ? cfg : null;
  }

  /**
   * Starts the checks of the review request `key` on task `ref`, unless checks or a merge are
   * under way: then a later tick starts them. The review run starts once they are over, whatever
   * their result; when swarmupd cannot run them, the run's prompt says why.
   */
  private startReviewChecks(key: string, ref: string, cfg: MergeConfig): void {
    if (this.stopping || this.reviewChecking || this.merger.merging || this.merger.mergePlan)
      return;
    const runner = new CommandRunner(this.commandEnv(), { now: this.now });
    const startedAt = this.now();
    const line = (text: string): void => {
      this.emit('review-checks', `${ref}: ${text}`);
    };
    const keep = (c: ReviewChecks): void => {
      this.reviewChecks.set(key, c);
      // Oldest first out: a review request's checks are read once, when its run starts.
      for (const k of this.reviewChecks.keys()) {
        if (this.reviewChecks.size <= REVIEW_CHECKS_KEPT) break;
        this.reviewChecks.delete(k);
      }
    };
    line('starts');
    const done = this.runReviewChecks(ref, cfg, runner, line)
      .then((c) => {
        if (c) keep(c);
      })
      .catch((err: unknown) => {
        const msg = redactSecrets(err instanceof Error ? err.message : String(err));
        this.emit('warn', `review checks of ${ref}: ${msg}`);
        // The review is not held for a fault of swarmupd's own: its run starts and is told.
        if (!this.stopping) {
          keep({
            at: this.now(),
            commands: (cfg.checks ?? []).map(checkCommand),
            results: [],
            note: firstLines(msg),
          });
        }
      })
      .finally(() => {
        line(`ends after ${elapsed(this.now() - startedAt)}`);
        this.reviewChecking = null;
        this.waitsMemo = null;
      });
    this.reviewChecking = { key, ref, runner, done };
  }

  /**
   * Checks out the commit the newest review request of `ref` names, in swarmupd's review worktree
   * (`<state>/review/<root>`, kept between reviews so installed packages stay), and runs the
   * root's merge checks there. Null when the checks were stopped with swarmupd or broken by the
   * PC's sleep: a later tick runs them again.
   */
  private async runReviewChecks(
    ref: string,
    cfg: MergeConfig,
    runner: CommandRunner,
    line: (text: string) => void,
  ): Promise<ReviewChecks | null> {
    const ws = this.ws();
    const commands = (cfg.checks ?? []).map(checkCommand);
    const none = (note: string): ReviewChecks => ({ at: this.now(), commands, results: [], note });
    const root = ws.resolve(ref).root;
    const top = cfg.checkout ? resolve(cfg.checkout) : this.codeTopOf(root);
    if (!top) return none(`${root.name} has no code checkout`);
    const repo = new MergeRepo(
      top,
      join(this.store.dir, 'review', root.name.replace(/[^A-Za-z0-9._-]/g, '-')),
      ws.roots.map((r) => r.dir),
      this.commandEnv(),
      this.mergeGitTimeoutMs,
    );
    const texts = ws
      .showEvents(ref)
      .events.filter((e) => e.type === 'review')
      .reverse()
      .map((e) => e.body);
    const src = await this.merger.pickSource(repo, texts, () => this.stopping);
    if (src === 'halted') return null;
    if (!src) return none('no review request names a commit or a branch');
    const what = src.commit ? `${src.commit} on branch ${src.branch}` : `branch ${src.branch}`;
    const commit = src.commit
      ? await repo.commit(src.commit)
      : ((await repo.commit(`refs/heads/${src.branch}`)) ?? (await repo.commit(src.branch!)));
    if (!commit) {
      const missing = src.commit ? `commit ${src.commit}` : `branch ${src.branch}`;
      return none(`${missing} is not in ${top}`);
    }
    await repo.ensureWorktree(commit);
    await repo.checkOut(commit);
    if (this.stopping) return null;
    line(`checks ${what} (${short(commit)}) in ${repo.worktree}`);
    const results = await runner.runAll(
      commands,
      repo.worktree,
      mergeTimeout(cfg),
      (s) => {
        const label = `check ${s.index + 1}/${s.count} \`${s.command}\``;
        if (!s.result) line(`${label} starts`);
        else line(`${label} ${s.result.ok ? 'passed' : `failed (${s.result.why ?? 'exit ?'})`}`);
      },
      this.electronEnv(this.commandEnv(), repo.worktree, top),
    );
    this.shareElectron(repo.worktree);
    const failed = results.find((r) => !r.ok);
    if (failed?.why === 'stopped') return null;
    // Tests and timeouts fail when the PC wakes, which says nothing about the code (AO-0151).
    if (failed?.interrupted) {
      this.emit(
        'warn',
        `review checks of ${ref}: \`${failed.command}\` failed (${failed.why}) after the PC slept or swarmupd stopped responding; running them again`,
      );
      return null;
    }
    return { commit, what, at: this.now(), commands, results };
  }

  /** Resolves once the review checks under way, if any, are over. */
  async reviewChecksSettled(): Promise<void> {
    await this.reviewChecking?.done;
  }

  /** The checks swarmupd ran for the newest review request of `ref`, if any. */
  private reviewChecksOf(ws: Workspace, ref: string): ReviewChecks | undefined {
    if (this.reviewChecks.size === 0) return undefined;
    const request = [...ws.showEvents(ref).events].reverse().find((e) => e.type === 'review');
    return request ? this.reviewChecks.get(`${ref}:${request.id}`) : undefined;
  }

  // ---- Changes to tests and check configuration, for the reviewer (AO-0291) --------------------

  /**
   * Reads, for each task that waits for a review, what its work changes in tests and check
   * configuration, once per review request. Only where an agent wakes: a review started by hand
   * reads its own in `launchFresh`.
   */
  private async testChangesTick(): Promise<void> {
    if (this.stopping || this.wakingAgents().length === 0) return;
    let ws: Workspace;
    let views: TaskView[];
    try {
      ws = this.ws();
      views = ws.list();
    } catch {
      return;
    }
    const waiting = new Set<string>();
    for (const v of views) {
      if (v.status !== 'needs-review') continue;
      const ref = `${v.root}/${v.meta.id}`;
      waiting.add(ref);
      if (this.testChanges.get(ref)?.last === v.lastEvent) continue;
      await this.readTestChangesOf(ws, ref, v.lastEvent);
      if (this.stopping) return;
    }
    for (const ref of this.testChanges.keys()) if (!waiting.has(ref)) this.testChanges.delete(ref);
  }

  /**
   * Reads what the work of the newest review request of `ref` changes in tests and check
   * configuration, with git off the event loop, and keeps the lines for the review run's prompt.
   * Read-only. A review that names no work the repo has gets no list; neither does a root with
   * `swarmupd.test_changes.<root>: false`.
   */
  private async readTestChangesOf(ws: Workspace, ref: string, last: string | null): Promise<void> {
    let request = '';
    let note = '';
    try {
      const root = ws.resolve(ref).root;
      const { events } = ws.showEvents(ref);
      request = [...events].reverse().find((e) => e.type === 'review')?.id ?? '';
      const known = this.testChanges.get(ref);
      if (known && known.request === request) {
        // A comment after the review request changes nothing about the work.
        known.last = last;
        return;
      }
      const patterns = this.config.test_changes[root.name];
      if (request) {
        const cfg = this.config.merge[root.name];
        const top = cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
        if (top) {
          const env = this.commandEnv();
          const range = await reviewRange({ top, env, events, base: cfg?.base });
          if (patterns !== false) {
            note = testChangesNote(await readTestChanges(gitIn(top, env), range, patterns));
          }
          // A review after a conflict send-back covers only the resolution, whatever test_changes.
          note += await resolutionNote(gitIn(top, env), events, range.to, range.base);
        }
      }
    } catch (err) {
      if (!(err instanceof NoDiff)) {
        const msg = redactSecrets(err instanceof Error ? err.message : String(err));
        this.emit('warn', `test changes of ${ref}: ${firstLines(msg)}`);
      }
    }
    this.testChanges.set(ref, { request, last, note });
  }

  /** The lines about test and check changes for a review run of `ref`, or an empty string. */
  private testChangesNoteOf(ws: Workspace, ref: string): string {
    const known = this.testChanges.get(ref);
    if (!known?.note) return '';
    const request = [...ws.showEvents(ref).events].reverse().find((e) => e.type === 'review');
    return request?.id === known.request ? known.note : '';
  }

  // ---- Releases and tags, for Codex PM runs (AO-0350) ------------------------------------------

  private readingReleases: Promise<void> | undefined;

  /**
   * Reads the releases and tags of every root's code checkout, off the event loop, when a Codex
   * provider is set up and the last read is older than `RELEASES_TTL_MS`. A Codex run has no
   * network, so its PM gets them in the prompt instead of running `gh`. Read-only.
   */
  private releasesTick(): Promise<void> {
    if (this.stopping || !this.config.runtimes.codex) return Promise.resolve();
    if (this.releasesAt && this.now() - this.releasesAt < RELEASES_TTL_MS) {
      return Promise.resolve();
    }
    if (!this.readingReleases) {
      const reading = this.readReleasesNow().finally(() => {
        if (this.readingReleases === reading) this.readingReleases = undefined;
      });
      this.readingReleases = reading;
    }
    return this.readingReleases;
  }

  private async readReleasesNow(): Promise<void> {
    try {
      const tops: string[] = [];
      for (const root of this.ws().roots) {
        const cfg = this.config.merge[root.name];
        const top = cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
        if (top && !tops.some((t) => samePath(t, top))) tops.push(top);
      }
      const snaps: ReleaseSnapshot[] = [];
      for (const top of tops) {
        if (this.stopping) return;
        snaps.push(await this.readReleasesOf(top));
      }
      this.releases = snaps;
      this.releasesAt = this.now();
    } catch (err) {
      const msg = redactSecrets(err instanceof Error ? err.message : String(err));
      this.emit('warn', `releases: ${firstLines(msg)}`);
      // Read again after the TTL, not at every tick.
      this.releasesAt = this.now();
    }
  }

  /** Whether a top-level writing run is live in the checkout `top`. */
  /** @internal Used by the Merger. */
  writerIn(top: string): boolean {
    return this.liveRecords().some(
      (r) => this.writingRun(r) && samePath(this.checkoutTop(r.cwd), top),
    );
  }

  /**
   * The merge under way, if any: the task, its checkout, and whether it holds the checkout from
   * new writing runs now.
   */
  mergeStatus(): MergeStatus | null {
    return this.merger.mergeStatus();
  }

  async mergeSettled(): Promise<void> {
    return this.merger.mergeSettled();
  }

  mergeAttempts(ref?: string, limit?: number): MergeAttempt[] {
    return this.merger.mergeAttempts(ref, limit);
  }

  mergeCounts(since?: string): MergeCount[] {
    return this.merger.mergeCounts(since);
  }

  get merge(): { ref: string; top: string; base: string; holds: boolean } | null {
    if (!this.merger.merging) return null;
    const { ref, top, base, holds } = this.merger.merging;
    return { ref, top, base, holds };
  }

  /**
   * The diff of the work the reviews of `ref` name, read from the root's code checkout (AO-0106).
   * Read-only. Rejects with {@link NoDiff} when no review names work the repo has.
   */
  async taskDiff(ref: string): Promise<TaskDiff> {
    const ws = this.ws();
    const root = ws.resolve(ref).root;
    const cfg = this.config.merge[root.name];
    const top = cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
    if (!top) throw new NoDiff(`The code of ${root.name} is in no git checkout on this PC.`);
    const { events } = ws.showEvents(ref);
    return taskDiff({ top, env: this.commandEnv(), events, base: cfg?.base });
  }

  /** One file of a task's review at the reviewed commit, for the **Work** section (W8). */
  async taskArtifact(ref: string, path: string, commit?: string): Promise<TaskArtifact> {
    const ws = this.ws();
    const root = ws.resolve(ref).root;
    const cfg = this.config.merge[root.name];
    const top = cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
    if (!top) throw new NoArtifact(`The work of ${root.name} is in no git checkout on this PC.`);
    return readArtifact({
      top,
      env: this.commandEnv(),
      events: ws.showEvents(ref).events,
      path,
      ...(commit ? { commit } : {}),
      bases: [...new Set([...(cfg?.base ? [cfg.base] : []), 'main', 'master'])],
    });
  }

  /**
   * Records that `actor`, a person, published a task's work (W8): tags the workspace commit (the
   * root's merge base, else HEAD, or `input.commit`) `published/<ID>` off the event loop, writes
   * the `publish` event, then runs the task's post-publish criteria.
   */
  async recordPublished(
    ref: string,
    actor: string,
    input: { url: string; artifact?: string; commit?: string; message?: string },
  ): Promise<PublishTarget & { url: string; results: CriteriaResults; view: TaskView }> {
    const ws = this.ws(actor);
    const { root, id } = ws.resolve(ref);
    const cfg = this.config.merge[root.name];
    const top = cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
    if (!top) throw new OpsError(`the workspace of ${root.name} is in no git checkout on this PC`);
    const env = this.commandEnv();
    const git = (args: string[]) => gitAsync(top, args, { env, timeoutMs: 60_000 });
    const target = await publishTarget(git, id, {
      rev: input.commit ?? cfg?.base ?? 'HEAD',
      ...(input.artifact ? { path: input.artifact } : {}),
    });
    const edits = await editsOfPublish(ws, ref, git, target);
    const res = ws.published(ref, {
      url: input.url,
      ...target,
      ...(edits ? { edits } : {}),
      message: input.message,
    });
    const results = await ws.publishChecks(ref, input.url, { cwd: top });
    return { ...target, url: input.url, results, view: res.view };
  }

  /**
   * Publishes a `publish` task with its adapter for `actor`, a person (W8 phase 3): see
   * `publishWithAdapter`. The adapter runs in the root's workspace checkout, off the event loop.
   */
  async publishTask(
    ref: string,
    actor: string,
    opts: PublishOptions = {},
  ): Promise<PublishOutcome> {
    const ws = this.ws(actor);
    const { root } = ws.resolve(ref);
    const cfg = this.config.merge[root.name];
    const top = cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
    if (!top) throw new OpsError(`the workspace of ${root.name} is in no git checkout on this PC`);
    const env = this.commandEnv();
    return publishWithAdapter({
      ws,
      ref,
      publish: this.config.publish,
      mcp: this.config.mcp,
      top,
      git: (args) => gitAsync(top, args, { env, timeoutMs: 60_000 }),
      env,
      ...(cfg?.base ? { base: cfg.base } : {}),
      opts,
      stateDir: this.store.dir,
    });
  }

  /**
   * A preview of a `publish` task's approved files (W8 phase 3), read from the root's workspace
   * checkout off the event loop: see `taskPreview`. Writes nothing.
   */
  async previewTask(
    ref: string,
    opts: Pick<PublishOptions, 'paths' | 'commit'> = {},
  ): Promise<TaskPreview> {
    const ws = this.ws();
    const { root } = ws.resolve(ref);
    const cfg = this.config.merge[root.name];
    const top = cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
    if (!top) throw new NoArtifact(`The work of ${root.name} is in no git checkout on this PC.`);
    const env = this.commandEnv();
    return taskPreview({
      ws,
      ref,
      top,
      git: (args) => gitAsync(top, args, { env, timeoutMs: 60_000 }),
      env,
      ...(cfg?.base ? { base: cfg.base } : {}),
      opts,
    });
  }

  /**
   * The adapter a `publish` task names and this machine defines, for the app's **Publish**
   * button: its name and kind, or null when the task names none.
   */
  publishAdapterOf(ref: string): { name: string; kind: string | null } | null {
    const ws = this.ws();
    const v = ws.view(ref);
    const name = taskAdapter(v.meta.labels);
    if (!name) return null;
    return { name, kind: this.config.publish[v.root]?.[name]?.kind ?? null };
  }

  /**
   * The folder the app's **Run checks** runs a task's criteria in: the task's linked worktree,
   * else the root's code checkout. Null when the code is in no git checkout on this PC.
   */
  async criteriaDir(ref: string): Promise<string | null> {
    const ws = this.ws();
    const wt = this.taskWorktree(ws, ws.view(ref));
    if (wt) return wt.path;
    const root = ws.resolve(ref).root;
    const cfg = this.config.merge[root.name];
    return cfg?.checkout ? resolve(cfg.checkout) : await this.codeTopAsync(root);
  }

  private closeState(): void {
    try {
      this.state?.close();
    } catch {
      // Already closed.
    }
  }

  /**
   * `env` for commands in the checkout `dir`: with `ELECTRON_OVERRIDE_DIST_PATH` naming the one
   * unpacked Electron of the version `dir` installs, so that tests and smoke scripts there
   * download none into its `node_modules` (AO-0306). `from` is another checkout of the repo that
   * may hold that version already. Never throws; `env` as given when there is nothing to name.
   */
  /** @internal Used by the Merger. */
  electronEnv(env: NodeJS.ProcessEnv, dir: string, from?: string): NodeJS.ProcessEnv {
    try {
      const out = withElectronDist(env, this.store.dir, dir, from ? [from] : []);
      const dist = out[ELECTRON_DIST_ENV];
      if (out !== env && dist && !this.electronDists.has(dist)) {
        this.electronDists.add(dist);
        this.emit('electron', `commands in checkouts use the Electron in ${dist}`);
      }
      return out;
    } catch (err) {
      this.emit('warn', `no shared Electron for ${dir}: ${String(err)}`);
      return env;
    }
  }

  /** Moves an Electron unpacked in swarmupd's worktree `dir` to the shared folder, if that has none. */
  /** @internal Used by the Merger. */
  shareElectron(dir: string): void {
    try {
      const dist = shareElectronDist(this.store.dir, dir);
      if (dist) this.emit('electron', `moved the Electron unpacked in ${dir} to ${dist}`);
    } catch (err) {
      this.emit('warn', `cannot share the Electron in ${dir}: ${String(err)}`);
    }
  }

  /**
   * The environment merge commands run with: swarmupd's, without any run's identity. As for an
   * agent run (`runEnv`), without the desktop app's host flags and its `SWARMUP_DAEMON_ENTRY`: a
   * check that starts swarmupd (this repo's own tests) must start its checkout's build, not the
   * installed app's (AO-0235).
   */
  /** @internal Used by the Merger. */
  commandEnv(): NodeJS.ProcessEnv {
    const env = runEnv(this.env, {});
    deleteEnvVars(env, ['AGENT', 'RUN', 'PARENT_RUN', 'ROOTS']);
    return env;
  }

  /**
   * Creates the tasks of due repeats (AO-0142). Paused swarmupd creates none; on resume or the next
   * start each repeat fires once for the latest slot it missed.
   */
  private runRepeats(): void {
    if (!this.config.repeats || this.config.paused || this.stopping) return;
    const fired = this.ws().fireRepeats();
    if (fired.length > 0) this.emit('repeats', fired);
  }

  private runSchedules(): void {
    this.safe(() => this.runTriggers());
    if (this.config.schedules.length === 0) return;
    const last = this.store.readJson<Record<string, number>>('schedules.json', {});
    const now = this.now();
    let changed = false;
    for (const s of this.config.schedules) {
      if (s.paused || !scheduleDue(s, last[s.name], now)) continue;
      this.safe(() => {
        const ws = this.ws(s.agent);
        if (this.scheduleBlocker(ws, s)) return;
        if (s.task && this.liveRecords().some((r) => r.task === ws.resolve(s.task!).id)) return;
        this.launch({
          agent: s.agent,
          task: s.task,
          extra: s.prompt || undefined,
          schedule: s.name,
        });
        // Recorded only after the launch worked, so a failed launch is retried next tick.
        last[s.name] = now;
        changed = true;
      });
    }
    if (changed) this.store.writeJson('schedules.json', last);
  }

  /**
   * Fires the git triggers due on this machine (W5 phase 4): those of the roots it turned triggers
   * on for (`swarmupd.triggers.<root>`) whose `runs_on` names it. Paused swarmupd fires none; on
   * resume each fires once for the latest time it missed. A `run` trigger is recorded once its run
   * started, so one that waits for room starts later; a `workflow` or `repeat` trigger is recorded
   * before it acts, so a failure never repeats it every tick.
   */
  private runTriggers(): void {
    if (this.config.paused || this.stopping) return;
    if (!Object.values(this.config.triggers).some(Boolean)) return;
    const state = this.store.readJson<Record<string, number>>(TRIGGERS_STATE, {});
    const now = this.now();
    const { due, baselines, active, untrusted } = dueTriggers(
      this.defsRoots(),
      this.config,
      this.user.machine,
      state,
      now,
    );
    for (const u of untrusted) {
      const told = `triggers\0${u.root}\0${u.hash}`;
      if (this.triggerWarned.has(told)) continue;
      this.triggerWarned.add(told);
      this.emit('warn', untrustedTriggersText(u.root, u.trust, u.count));
    }
    const record = (key: string): void => {
      state[key] = now;
      this.store.writeJson(TRIGGERS_STATE, state);
    };
    // A trigger that stopped firing here loses its record, so when it fires again it starts
    // from then: never for a time it missed while off, untrusted or disabled.
    const live = new Set(active);
    let changed = false;
    for (const key of Object.keys(state)) {
      if (!live.has(key)) {
        delete state[key];
        changed = true;
      }
    }
    for (const key of baselines) {
      state[key] = now;
      changed = true;
    }
    if (changed) this.store.writeJson(TRIGGERS_STATE, state);
    for (const t of due) {
      if (this.stopping) return;
      if (t.def.action === 'run') {
        this.safe(() => this.fireRunTrigger(t, () => record(t.key)));
        continue;
      }
      record(t.key);
      this.safe(() => this.fireTrigger(t));
    }
  }

  /**
   * Starts a `run` trigger's run under the usual limits, on a task of the trigger's own store
   * only. `record` marks the fire just before the launch, so a crash never starts it twice; a
   * trigger that waits for room is not recorded and starts once there is room.
   */
  private fireRunTrigger(t: DueTrigger, record: () => void): void {
    const agent = t.def.agent!;
    if (t.def.task?.includes('/')) {
      throw new OpsError(`trigger ${t.key}: task ${t.def.task} is not a task of ${t.root}`);
    }
    const task = t.def.task ? `${t.root}/${t.def.task}` : undefined;
    const ws = this.ws(agent);
    if (task && ws.resolve(task).root.name !== t.root) {
      throw new OpsError(`trigger ${t.key}: task ${t.def.task} is not a task of ${t.root}`);
    }
    const s: ScheduleConfig = { name: t.key, agent, ...(task ? { task } : {}) };
    if (this.scheduleBlocker(ws, s)) return;
    if (task && this.liveRecords().some((r) => r.task === ws.resolve(task).id)) return;
    record();
    this.launch({ agent, task, extra: t.def.prompt || undefined, schedule: `trigger ${t.key}` });
  }

  /**
   * Why a run of `agent` on `task` may not start now under the usual limits, as for a schedule,
   * or null. A webhook delivery's approved run checks it first (W8 phase 4, `hooks.ts`).
   */
  launchBlocker(agent: string, task?: string): string | null {
    return this.scheduleBlocker(this.ws(agent), { name: 'hook', agent, ...(task ? { task } : {}) });
  }

  /** Starts a `workflow` trigger's workflow, or creates a `repeat` trigger's task. */
  private fireTrigger(t: DueTrigger): void {
    const ws = this.ws(TRIGGER_ACTOR);
    if (t.def.action === 'workflow') {
      const res = ws.workflowStart(t.def.workflow!, {
        root: t.root,
        ...(t.def.params ? { params: t.def.params } : {}),
        ...(t.def.title ? { title: t.def.title } : {}),
        message: `Started by trigger \`${t.key}\`.`,
      });
      this.emit('trigger', { key: t.key, action: 'workflow', task: res.milestone.id });
      return;
    }
    const meta = ws.runRepeat(`${t.root}/${t.def.repeat!}`, { trigger: t.key });
    this.emit('trigger', { key: t.key, action: 'repeat', task: meta.id });
  }

  /**
   * Bottleneck first: approved work whose merge conflicts; reviews; then tasks that resume after
   * an answer or a change request; then new claims; last, runs that only read an inbox, since they
   * name no work. Within each, priority, then the project with the fewest live runs, then age.
   */
  private sortCandidates(pending: WakeCandidate[], live: PlannedRun[]): void {
    // Someone waits for a question's answer, as for resumed work.
    const rank = (c: WakeCandidate): number =>
      c.conflict
        ? 0
        : c.kind === 'review'
          ? 1
          : c.kind === 'task'
            ? c.resume || c.question
              ? 2
              : 3
            : 4;
    const order: Record<Priority, number> = { p0: 0, p1: 1, p2: 2, p3: 3 };
    const liveIn = (project: string): number =>
      live.filter((r) => !r.question && (r.project ?? r.root) === project).length;
    pending.sort(
      (x, y) =>
        rank(x) - rank(y) ||
        (order[x.priority] ?? 9) - (order[y.priority] ?? 9) ||
        liveIn(x.project) - liveIn(y.project) ||
        (x.created < y.created ? -1 : x.created > y.created ? 1 : 0),
    );
  }

  /**
   * Tasks in a project that wait for review by an agent swarmupd runs. Reviews that wait for a
   * person, or for an agent with no swarmupd entry, do not load the agent reviewers; counting them
   * held every writer until the person reviewed (AO-0094).
   */
  private reviewBacklog(views: TaskView[], project: string): number {
    const agents = Object.keys(this.config.agents);
    const held = new Map<string, boolean>();
    const canRun = (reviewer: string): boolean => {
      const p = runtimeOf(reviewer);
      if (!held.has(p)) held.set(p, this.providerHold(p) !== null);
      return !held.get(p);
    };
    return views.filter(
      (v) =>
        v.status === 'needs-review' &&
        (v.meta.project ?? v.root) === project &&
        v.reviewer !== null &&
        !isHuman(v.reviewer) &&
        agents.some((a) => ownerMatches(v.reviewer, a)) &&
        // A review whose reviewer cannot start does not catch up by holding work (AO-0341).
        canRun(v.reviewer),
    ).length;
  }

  private wakingAgents(): string[] {
    return Object.entries(this.config.agents)
      .filter(([, c]) => c.wake)
      .map(([a]) => a);
  }

  /**
   * The routes `routeOwners` writes: ownerless work and the role group that wakes for it. Uses
   * the role limits `wakeCandidates` filters by, so a routed task has an agent it may start.
   */
  private plannedRoutes(ws: Workspace = this.ws()): Route[] {
    const waking = this.wakingAgents().filter((a) => !roleInactive(ws.agent(a)));
    return ws.routes(waking, (a) => roleLimits(this.config, roleOf(a)));
  }

  /**
   * Gives each open task without a working owner a role group from its type and labels (AO-0140):
   * a finding a person accepted, or work whose owner no configured agent answers to. Recorded as
   * an `assign` event from `ROUTE_ACTOR` with the reason.
   */
  /** The last refusal of a plan application per milestone, so a task that holds it warns once. */
  private readonly planStuck = new Map<string, string>();

  /**
   * Finishes the plan applications a crash left incomplete (AO-0110), as `swarmup plan apply`
   * does: a milestone with a plan key that has no task, or a changed key without its marker.
   * Until then the plan's tasks are not claimable (`planHold`), so no run starts on the old plan.
   * A task the change may not touch yet (claimed, in review, waiting on a question) refuses the
   * application; it is tried again each tick and warned about once.
   */
  private applyPlans(): void {
    this.safe(() => {
      const ws = this.ws(PLAN_ACTOR);
      for (const ref of ws.planIncomplete()) {
        try {
          ws.planApply(ref);
          this.planStuck.delete(ref);
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err);
          if (this.planStuck.get(ref) !== why) this.emit('warn', why);
          this.planStuck.set(ref, why);
        }
      }
    });
  }

  private routeOwners(): void {
    this.safe(() => {
      const ws = this.ws(ROUTE_ACTOR);
      for (const r of this.plannedRoutes(ws)) {
        if (r.blocker) continue;
        this.safe(() => ws.route(`${r.view.root}/${r.view.meta.id}`, r.to, r.reason));
      }
    });
  }

  /**
   * What the waking agents could start now: review requests (one run each, no claim), new inbox
   * items an agent was not started for (one run per agent), and claimable tasks (one candidate
   * per task). A task more than one agent may take (owned by `*:<role>` or by nobody) lists its
   * agents in the role's provider order.
   */
  private wakeCandidates(
    agents: string[],
    reviewed: Record<string, string[]>,
    state: Record<string, WakeState>,
    inboxItems: Map<string, InboxKey[]> = new Map(),
  ): WakeCandidate[] {
    const byTask = new Map<string, WakeCandidate>();
    const now = this.now();
    // Every task read once for all agents: each inbox and queue read them all again (AO-0171).
    const views = this.ws().snapshot();
    // The tasks `stopReviewLoops` blocked for a PM, and the author of each.
    const roundStops = new Map<string, string>();
    for (const v of views) {
      if (v.status === 'blocked' && v.askedBy === WATCH_ACTOR && v.owner) {
        roundStops.set(`${v.root}/${v.meta.id}`, v.owner);
      }
    }
    // The session outside swarmupd that worked on a task last, read once per task.
    const outside = new Map<string, OutsideSession | null>();
    const outsideOf = (ws: Workspace, ref: string, events?: OpsEvent[]): OutsideSession | null => {
      let found = outside.get(ref);
      if (found === undefined) {
        try {
          const { root, id } = ws.resolve(ref);
          found = outsideSession(events ?? ws.showEvents(ref).events, root.claimRecord(id));
        } catch {
          // Not a task: a channel or a vote.
          found = null;
        }
        outside.set(ref, found);
      }
      return found;
    };
    for (const agent of agents) {
      this.safe(() => {
        const ws = this.ws(agent);
        const inbox = ws.inbox(agent, { views });
        for (const item of inbox) {
          if (item.kind !== 'review') continue;
          const v = ws.view(item.task);
          if (v.status !== 'needs-review' || !ownerMatches(v.reviewer, agent)) continue;
          const ref = `${v.root}/${v.meta.id}`;
          // Keyed by the review request itself, so a later request after changes gets a run too.
          const request = [...ws.showEvents(ref).events].reverse().find((e) => e.type === 'review');
          const key = `${ref}:${request?.id ?? item.event ?? ''}`;
          if (reviewed[agent]?.includes(key)) continue;
          byTask.set(`review:${ref}`, {
            kind: 'review',
            ref,
            root: v.root,
            id: v.meta.id,
            project: v.meta.project ?? v.root,
            title: v.meta.title,
            priority: v.meta.priority,
            created: v.meta.created_at,
            key,
            agents: [agent],
          });
        }
        // Mentions of the chat agent continue the chat instead of waking an inbox run.
        const chatMentions = this.config.chat.mentions && agent === this.config.chat.agent;
        const items = inbox
          .filter((i) => i.kind !== 'review' && !(chatMentions && i.kind === 'mention'))
          .map((i) => ({
            key: `${i.task}:${i.event ?? i.kind}`,
            root: i.root,
            id: i.task.split('/').pop() ?? i.task,
          }))
          // The change request on a task stopped at its review limit wakes its author for no
          // inbox run either; the item is new again after the PM's answer (AO-0288).
          .filter((i) => {
            const owner = roundStops.get(`${i.root}/${i.id}`);
            return !(owner && ownerMatches(owner, agent));
          });
        inboxItems.set(agent, items);
        const keys = items.map((i) => i.key);
        const prev = state[agent] ?? { keys: [], at: 0 };
        // An item about a task that a session outside swarmupd may still work on wakes no inbox
        // run either: that run would take the task up beside the session (AO-0236).
        const fresh = items
          .filter((i) => {
            const s = outsideOf(ws, `${i.root}/${i.id}`);
            return !(s && this.outsideHold(s));
          })
          .map((i) => i.key)
          .filter((k) => !prev.keys.includes(k));
        const cooled = now - prev.at >= this.config.wake_cooldown_minutes * 60_000;
        if (fresh.length > 0 && cooled) {
          byTask.set(`inbox:${agent}`, {
            kind: 'inbox',
            project: this.projectOf(ws),
            title: `${fresh.length} new inbox item(s) for ${agent}`,
            priority: 'p1',
            created: '',
            keys,
            agents: [agent],
          });
        }
        for (const v of ws.queue(agent, { views })) {
          const ref = `${v.root}/${v.meta.id}`;
          const events = ws.showEvents(ref).events;
          // Work that comes back after an answer or a change request finishes before new work.
          const last = [...events]
            .reverse()
            .find((e) =>
              ['answer', 'verdict', 'unblock', 'claim', 'release', 'handoff', 'delegate'].includes(
                e.type,
              ),
            );
          const resume =
            last?.type === 'answer' ||
            last?.type === 'unblock' ||
            (last?.type === 'verdict' && last.verdict === 'changes');
          const conflict = last ? isMergeConflictBack(last) : false;
          const c = byTask.get(ref) ?? {
            kind: 'task' as const,
            resume,
            conflict: conflict || undefined,
            ref,
            root: v.root,
            id: v.meta.id,
            project: v.meta.project ?? v.root,
            title: v.meta.title,
            priority: v.meta.priority,
            created: v.meta.created_at,
            owner: v.owner ?? null,
            avoid: v.delegation?.review ?? v.meta.review,
            question: v.meta.type === QUESTION_TYPE || undefined,
            type: v.meta.type,
            outside: outsideOf(ws, ref, events) ?? undefined,
            agents: [],
          };
          c.agents.push(agent);
          byTask.set(ref, c);
        }
      });
    }
    for (const c of byTask.values()) {
      // A task owned by one agent, or by one provider (`claude:*`), stays with it.
      if (c.kind !== 'task' || (c.owner && !c.owner.startsWith('*:'))) continue;
      // `*:<role>` and unowned tasks: only the role's providers, in their order; never the
      // provider of the reviewer the task expects; without overflow, only the first provider.
      const order = (x: string): string[] => roleLimits(this.config, roleOf(x)).providers;
      c.agents = c.agents.filter((x) => {
        if (c.avoid && !isHuman(c.avoid) && runtimeOf(c.avoid) === runtimeOf(x)) return false;
        return takesGroupWork(x, roleLimits(this.config, roleOf(x)));
      });
      c.agents.sort((x, y) => order(x).indexOf(runtimeOf(x)) - order(y).indexOf(runtimeOf(y)));
    }
    return [...byTask.values()];
  }

  /**
   * Plans what wake starts, without starting anything: candidates bottleneck first, re-sorted
   * after each planned run, which counts against the limits like a live one. `wake` carries the
   * plan out and `waits` reports it, so both always agree.
   */
  private planWake(): {
    steps: PlanStep[];
    state: Record<string, WakeState>;
    reviewed: Record<string, string[]>;
    inboxItems: Map<string, InboxKey[]>;
  } {
    const state = this.store.readJson<Record<string, WakeState>>('wake.json', {});
    const reviewed = this.store.readJson<Record<string, string[]>>('reviews.json', {});
    const inboxItems = new Map<string, InboxKey[]>();
    const agents = this.wakingAgents();
    if (agents.length === 0) return { steps: [], state, reviewed, inboxItems };
    const planWs = this.ws();
    const views = planWs.list();
    const live: PlannedRun[] = [...this.liveRecords()];
    const pending = this.wakeCandidates(agents, reviewed, state, inboxItems);
    const steps: PlanStep[] = [];
    // A tick plans from the checkout states it read at its start (`tickStates`).
    this.planSteps(pending, live, views, planWs, steps);
    return { steps, state, reviewed, inboxItems };
  }

  /** Plans each pending candidate in turn into `steps`; see `planWake`. */
  private planSteps(
    pending: WakeCandidate[],
    live: PlannedRun[],
    views: TaskView[],
    planWs: Workspace,
    steps: PlanStep[],
  ): void {
    while (pending.length > 0) {
      this.sortCandidates(pending, live);
      const c = pending.shift()!;
      if (c.kind === 'inbox') {
        // One run reads an agent's inbox; a live or planned run of the agent comes back to it.
        const agent = c.agents[0]!;
        if (live.some((r) => r.agent === agent)) {
          steps.push({ c, agent: null, reason: `a run of ${agent} is live or starting` });
          continue;
        }
      } else if (live.some((r) => r.root === c.root && r.task === c.id)) {
        continue;
      }
      // No agent starts beside a session outside swarmupd that may still work on the task.
      const outside = c.kind === 'task' && c.outside ? this.outsideHold(c.outside) : null;
      if (outside) {
        steps.push({ c, agent: null, reason: outside });
        continue;
      }
      const backlog = this.reviewBacklog(views, c.project);
      const held = backlog >= this.config.review_backlog;
      const reasons: string[] = [];
      let chosen: string | null = null;
      let chosenCwd: string | undefined;
      /** The worktree swarmupd makes before the chosen run starts, when it is not there yet. */
      let chosenWorktree: string | undefined;
      for (const agent of c.agents) {
        // An inbox run reads the agent's whole inbox, across projects, so it may already work on
        // this task; a second run beside it duplicates that work (AO-0128). This one starts
        // after it. A run with its own prompt, such as a schedule's, reads no inbox.
        if (live.some((r) => r.agent === agent && r.inbox)) {
          reasons.push(`${agent}: an inbox run of ${agent} is live or starting`);
          continue;
        }
        if (
          c.kind === 'task' &&
          !c.question &&
          !c.conflict &&
          held &&
          roleLimits(this.config, roleOf(agent)).writes
        ) {
          reasons.push(`${agent}: ${backlog} reviews wait in ${c.project}; new work there waits`);
          continue;
        }
        // A paused or proposed role still lists its reviews and inbox here, so `swarmup waits`
        // shows why they wait; it starts no run until a person sets it active.
        const role = planWs.agent(agent);
        const inactive = roleInactive(role);
        if (inactive) {
          reasons.push(`${agent}: ${inactive}`);
          continue;
        }
        // The queue lists a task owned by `*:<role>` whatever its type; a run must not start
        // on a type the role file does not allow. A task assigned to the agent by name stays
        // claimable whatever its type, as in core, so its run starts.
        if (
          c.kind === 'task' &&
          c.type !== undefined &&
          (!c.owner || isWildcard(c.owner)) &&
          !canClaimType(role, c.type, agent)
        ) {
          const types = role?.can_claim?.length ? role.can_claim : READ_ONLY_CAN_CLAIM;
          reasons.push(`${agent}: role takes only ${types.join(', ')}`);
          continue;
        }
        // A code task's run works in the task's worktree, which holds no other writer (AO-0168).
        const wt =
          c.kind === 'task' && !c.question
            ? this.codeWorktree(planWs, agent, c.root, c.id, c.type)
            : null;
        const cwd = wt ? wt.path : this.checkoutOf(planWs, agent, c.root);
        const why = this.blocker(agent, c.project, {
          burst: c.kind === 'review' && held,
          finish: c.conflict,
          question: c.question,
          live,
          cwd,
          task: c.kind === 'inbox' ? undefined : c.ref,
          def: role,
        });
        if (!why) {
          chosen = agent;
          chosenCwd = cwd;
          if (wt && !wt.ready) chosenWorktree = wt.path;
          break;
        }
        reasons.push(`${agent}: ${why}`);
      }
      if (c.agents.length === 0) {
        reasons.push(
          'no waking agent may take it (role providers, overflow or the expected reviewer)',
        );
      }
      if (chosen) {
        live.push({
          agent: chosen,
          project: c.project,
          root: c.root,
          task: c.id,
          question: c.question,
          inbox: c.kind === 'inbox' || undefined,
          cwd: chosenCwd,
        });
        steps.push({
          c,
          agent: chosen,
          reason: chosenWorktree
            ? `starts once swarmupd has made its worktree ${chosenWorktree}`
            : c.kind === 'review' && this.reviewChecksDue(chosen, c.root, c.key)
              ? 'starts once swarmupd has run the checks of the reviewed commit'
              : 'starts at the next tick',
        });
      } else {
        steps.push({ c, agent: null, reason: reasons.join('; ') });
      }
    }
  }

  /**
   * Why a task waits for the session outside swarmupd that worked on it last, or null once
   * `outside_session_minutes` have passed since that session's last event (AO-0236).
   */
  private outsideHold(s: OutsideSession): string | null {
    const wait = this.config.outside_session_minutes;
    const ago = Math.max(0, Math.floor((this.now() - s.at) / 60_000));
    if (wait <= 0 || ago >= wait) return null;
    return (
      `a session of ${s.agent} outside swarmupd worked on it ${ago} min ago and may still do; ` +
      `a run starts in ${wait - ago} min unless that session claims it (outside_session_minutes)`
    );
  }

  /**
   * What waking agents could start, in wake order, with why each waits. Starts nothing. Then the
   * tasks that wait on an id no configured agent answers to, which no wake ever starts.
   */
  waits(): WaitItem[] {
    const ws = this.ws();
    // The plan holds until a tick ends, the tasks, roles, live runs, merge or worktrees change,
    // or a tick's time passes, so free memory, usage and cooldowns count again (AO-0166).
    const sig = this.waitsSignature(ws);
    const memo = this.waitsMemo;
    if (memo && memo.sig === sig && this.now() - memo.at < this.config.tick_seconds * 1000) {
      return [...memo.items];
    }
    const items = this.planWaits(ws);
    this.waitsMemo = { sig, at: this.now(), items };
    return [...items];
  }

  /**
   * What `waits` plans from, as a string that changes when it does: the tick count, swarmupd's
   * settings, live runs, the merge under way, the worktrees being made, and the stamps of each
   * root's settings, roles, inbox read markers, channels, votes and tasks. Stats files only, so it costs a few ms, not a plan.
   */
  private waitsSignature(ws: Workspace): string {
    const stamp = (path: string): string => {
      try {
        const s = statSync(path);
        return `${s.mtimeMs}:${s.size}`;
      } catch {
        return '-';
      }
    };
    const files = (dir: string): string[] => {
      try {
        return readdirSync(dir).sort();
      } catch {
        return [];
      }
    };
    const m = this.merger.merging;
    const parts: string[] = [
      String(this.ticks),
      JSON.stringify(this.config),
      this.liveRecords()
        .map((r) => `${r.id}:${r.status}`)
        .join(','),
      m ? `${m.ref}>${m.base}:${m.step}` : '',
      [...this.makingWorktrees.keys()].sort().join(','),
      `${this.reviewChecking?.key ?? ''}|${[...this.reviewChecks.keys()].join(',')}`,
      [...this.reclaiming].sort().join(','),
      this.repairHold() ?? '',
      [...this.worktreeFailed].map(([p, at]) => `${p}@${at}`).join(','),
    ];
    for (const root of ws.roots) {
      parts.push(root.dir, stamp(join(root.dir, 'config.yml')), stamp(join(root.dir, 'tasks')));
      const agents = join(root.dir, 'agents');
      for (const f of files(agents)) parts.push(f, stamp(join(agents, f)));
      // Inbox read markers: an agent that read its inbox has no new items to wake for.
      const read = join(root.opsDir, 'read');
      for (const f of files(read)) parts.push(f, stamp(join(read, f)));
      // Channel mentions and votes reach the inbox too. A message is a new file in its channel's
      // folder; a ballot is a file in `ballots`, and `outcome.md` records the decision.
      const channels = join(root.dir, 'channels');
      parts.push(stamp(channels));
      for (const c of files(channels)) {
        parts.push(c, stamp(join(channels, c)), stamp(join(channels, c, 'channel.yml')));
      }
      const decisions = join(root.dir, 'decisions');
      parts.push(stamp(decisions));
      for (const d of files(decisions)) {
        const dir = join(decisions, d);
        const ballots = join(dir, 'ballots');
        parts.push(d, stamp(dir), stamp(join(dir, 'decision.md')), stamp(join(dir, 'outcome.md')));
        parts.push(stamp(ballots));
        for (const b of files(ballots)) parts.push(b, stamp(join(ballots, b)));
        // An outcome is a new file in `outcomes`: a redecision adds one (AO-0109).
        parts.push(stamp(join(dir, 'outcomes')));
      }
      // An event is a new file in the task's `events` folder, which changes the folder's stamp.
      for (const id of root.listTaskIds()) {
        const dir = root.liveDir(id);
        parts.push(id, stamp(join(dir, 'task.md')), stamp(join(dir, 'events')));
      }
    }
    return parts.join('\n');
  }

  /** Plans what `waits` reports; see there. */
  private planWaits(ws: Workspace): WaitItem[] {
    const key = (v: TaskView): string => `${v.root}/${v.meta.id}`;
    // Ownerless work: swarmupd routes it at the next tick, or says why it cannot (AO-0140).
    const routes = new Map(this.plannedRoutes(ws).map((r) => [key(r.view), r]));
    const routeNote = (r: Route | undefined): string =>
      !r
        ? ''
        : r.blocker
          ? `; swarmupd cannot route it: ${r.blocker}`
          : `; swarmupd routes it to ${r.to} at the next tick`;
    const held = this.merger.mergeHoldStart();
    // The plan only reports: the checkout states a tick read before do, so it runs no git.
    this.staleStatesOk = true;
    let steps: PlanStep[];
    try {
      steps = this.planWake().steps;
    } finally {
      this.staleStatesOk = false;
    }
    const planned: WaitItem[] = steps.map(({ c, agent, reason }) => ({
      kind: c.kind,
      task: c.ref,
      title: c.title,
      project: c.project,
      review: c.kind === 'review',
      agents: c.agents,
      // An unowned task no agent may take says what routing does about it.
      reason: reason + (c.kind === 'task' && !agent && c.ref ? routeNote(routes.get(c.ref)) : ''),
      // Work that waits for the merge under way says so, so the app shows it with the merge.
      ...(!agent && reason.includes(held) ? { merge: true as const } : {}),
    }));
    const stranded: WaitItem[] = ws.stranded().map((s) => ({
      kind: s.role === 'reviewer' ? 'review' : 'task',
      task: key(s.view),
      title: s.view.meta.title,
      project: s.view.meta.project ?? s.view.root,
      review: s.role === 'reviewer',
      agents: [],
      reason: s.reason + (s.role === 'owner' ? routeNote(routes.get(key(s.view))) : ''),
    }));
    const listed = new Set([...planned, ...stranded].map((w) => w.task));
    const unrouted: WaitItem[] = [...routes.values()]
      .filter((r) => r.blocker && !listed.has(key(r.view)))
      .map((r) => ({
        kind: 'task',
        task: key(r.view),
        title: r.view.meta.title,
        project: r.view.meta.project ?? r.view.root,
        review: false,
        agents: [],
        reason: `${r.why}${routeNote(r)}`,
      }));
    const all = [...planned, ...stranded, ...unrouted];
    // Work that waits only for a provider that cannot run is one line of `stalls` (AO-0341).
    for (const p of Object.keys(this.config.runtimes)) {
      if (!this.providerHold(p)) continue;
      for (const w of all) {
        if (
          !w.stall &&
          w.agents.length > 0 &&
          w.agents.every((a) => runtimeOf(a) === p) &&
          !w.reason.startsWith('starts ')
        ) {
          w.stall = p;
        }
      }
    }
    return all;
  }

  /**
   * One line per provider that cannot run and leaves work waiting (AO-0341): the pause, the
   * reviews and tasks it holds, and when the review fallback moves the reviews. `waits` marks
   * those items with `stall`, so `swarmup waits` and the app show this line instead of one each.
   */
  stalls(items: WaitItem[] = this.waits()): WaitStall[] {
    const out: WaitStall[] = [];
    for (const p of Object.keys(this.config.runtimes)) {
      const hold = this.providerHold(p);
      if (!hold) continue;
      const mine = items.filter((w) => w.stall === p);
      if (mine.length === 0) continue;
      const ids = (ws: WaitItem[]): string[] => ws.map((w) => (w.task ?? '').split('/').pop()!);
      const reviews = ids(mine.filter((w) => w.kind === 'review'));
      const tasks = ids(mine.filter((w) => w.kind === 'task'));
      const inbox = mine.filter((w) => w.kind === 'inbox').length;
      const waiting = [
        reviews.length > 0 ? `${count(reviews.length, 'review')} (${reviews.join(', ')})` : null,
        tasks.length > 0 ? `${count(tasks.length, 'task')} (${tasks.join(', ')})` : null,
        inbox > 0 ? `${count(inbox, 'inbox run')}` : null,
      ]
        .filter((w): w is string => w !== null)
        .join(', ');
      const hours = this.config.review_fallback_hours;
      const fallback =
        reviews.length === 0
          ? ''
          : hours > 0
            ? `; reviews move to the author's provider from ${clock(this.holdSince(p, hold) + hours * 3_600_000)}`
            : '; review fallback is off (`review_fallback_hours: 0`)';
      out.push({
        provider: p,
        reviews,
        tasks,
        text: `${hold.text}: ${waiting} wait${fallback}`,
      });
    }
    return out;
  }

  /** Starts the runs `planWake` plans, recording reviews and inbox items only once started. */
  private wake(): void {
    const { steps, state, reviewed, inboxItems } = this.planWake();
    let reviewsChanged = false;
    let stateChanged = false;
    /** Inbox keys each agent's started runs read: all for an inbox run, a task's own for others. */
    const read = new Map<string, Set<string>>();
    const inboxRun = new Set<string>();
    let wakeWs: Workspace | undefined;
    for (const { c, agent } of steps) {
      if (!agent) continue;
      // A code task's worktree is made off the event loop first; the run starts at a later tick.
      if (c.kind === 'task' && !c.question && c.ref) {
        wakeWs ??= this.ws();
        const wt = this.codeWorktree(wakeWs, agent, c.root, c.id, c.type);
        if (wt && !wt.ready) {
          this.makeWorktree(wt, c.ref);
          continue;
        }
      }
      // A reviewer that cannot run the checks gets them run first, off the event loop (AO-0296);
      // its run starts at a later tick, with the results in its prompt.
      if (c.kind === 'review' && c.ref && c.key) {
        const cfg = this.reviewChecksDue(agent, c.root, c.key);
        if (cfg) {
          this.startReviewChecks(c.key, c.ref, cfg);
          continue;
        }
      }
      let ok = false;
      this.safe(() => {
        if (c.kind === 'inbox') this.launch({ agent });
        else this.launch({ agent, task: c.ref, review: c.kind === 'review' });
        ok = true;
      });
      if (!ok) continue;
      const seen = read.get(agent) ?? new Set<string>();
      for (const item of inboxItems.get(agent) ?? []) {
        // An inbox run reads every item; a task or review run reads its task's history only.
        if (c.kind === 'inbox' || (item.root === c.root && item.id === c.id)) seen.add(item.key);
      }
      read.set(agent, seen);
      if (c.kind === 'inbox') inboxRun.add(agent);
      if (c.kind === 'review' && c.key) {
        (reviewed[agent] ??= []).push(c.key);
        reviewed[agent] = reviewed[agent]!.slice(-500);
        reviewsChanged = true;
      }
    }
    // Items count as seen only once a run read them, so a message on another task still wakes
    // an inbox run later; a failed launch uses none up.
    for (const [agent, seen] of read) {
      if (seen.size === 0 && !inboxRun.has(agent)) continue;
      const prev = state[agent] ?? { keys: [], at: 0 };
      const current = (inboxItems.get(agent) ?? []).map((i) => i.key);
      state[agent] = {
        keys: current.filter((k) => prev.keys.includes(k) || seen.has(k)),
        at: inboxRun.has(agent) ? this.now() : prev.at,
      };
      stateChanged = true;
    }
    if (reviewsChanged) this.store.writeJson('reviews.json', reviewed);
    if (stateChanged) this.store.writeJson('wake.json', state);
  }

  /** @internal Used by the Merger. */

  safe(fn: () => unknown): void {
    try {
      fn();
    } catch (err) {
      this.emit('warn', err instanceof Error ? err.message : String(err));
    }
  }
}

/**
 * Stops a process this swarmupd just started. Windows: closes the launcher's channel, so it exits
 * without starting the command, and ends the hidden `cmd.exe` through Node's own handle.
 * Unix: its process group, which an unreaped child keeps.
 */
function killOwnChild(spawned: Spawned): void {
  if (spawned.launch) {
    spawned.launch.abort();
    spawned.child.kill('SIGKILL');
  } else killTree(spawned.pid);
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function scheduleDue(
  s: { every?: string; at?: string },
  last: number | undefined,
  now: number,
): boolean {
  if (s.every) return last === undefined || now - last >= parseDuration(s.every) * 60_000;
  if (!s.at) return false;
  const [h, m] = s.at.split(':').map(Number);
  const today = new Date(now);
  today.setHours(h!, m!, 0, 0);
  return now >= today.getTime() && (last === undefined || last < today.getTime());
}

/**
 * Whether the record's PID still runs the process swarmupd started. True: alive, with the recorded
 * creation time. False: gone, another creation time, or none on record. `unknown`: alive, but its
 * creation time cannot be read now (Windows asks PowerShell, which a loaded machine can hold past
 * its timeout); `adopt` then reads it again in the background. Kills check the creation time at
 * the moment of the kill either way.
 */
function sameProcess(r: RunRecord): boolean | 'unknown' {
  if (!isAlive(r.pid) || !r.proc_start) return false;
  const now = processStartSync(r.pid);
  if (now === null) return isAlive(r.pid) ? 'unknown' : false;
  return now === r.proc_start;
}

/**
 * Whether a run of `agent` gets the releases and tags swarmupd read (AO-0350): a Codex PM, whose
 * sandbox has no network for `gh`. A Claude PM runs `gh` itself (AO-0349).
 */
function needsReleases(agent: string): boolean {
  try {
    return runtimeOf(agent) === 'codex' && roleOf(agent) === 'pm';
  } catch {
    return false;
  }
}

function gitTop(dir: string): string | null {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: dirname(dir) === dir ? dir : dir,
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .trim()
      .replace(/\//g, process.platform === 'win32' ? '\\' : '/');
  } catch {
    return null;
  }
}

/**
 * The git folders a writing Codex run in `dir` may write; git names them now, synchronously.
 * A launch takes them from the checkout's state instead ({@link codexGitDirsOf}).
 */
export function codexGitDirs(dir: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const top = gitTop(dir);
  return top ? codexGitDirsOf(new Checkout(top, [], env).gitDirs()) : [];
}

/**
 * The git folders a writing Codex run may write in a checkout whose git dirs are `found`: in a
 * worktree, its own git dir (`<common>/worktrees/<name>`) and the {@link CODEX_GIT_DIRS} of the
 * repo's common dir; none when git named no repo. In the main checkout they all lie under the
 * checkout's read-only `.git`, so {@link codexWritableDirs} leaves them out. `logs` is made when
 * missing, since the run cannot make folders in the common dir itself.
 *
 * `found` must be git's own answer. Reading `.git` and `commondir` as files skips git's checks
 * (a valid git dir, `safe.directory`), and a malformed pointer then makes folders outside the
 * repo writable.
 */
export function codexGitDirsOf(found: GitDirs | null): string[] {
  if (!found) return [];
  const { own, common: abs } = found;
  const dirs: string[] = [];
  if (own !== abs && existsSync(own)) dirs.push(own);
  for (const name of CODEX_GIT_DIRS) {
    const d = join(abs, name);
    if (name === 'logs') {
      try {
        mkdirSync(d, { recursive: true });
      } catch {
        // Left out below; the run then reports what it could not write.
      }
    }
    if (existsSync(d)) dirs.push(d);
  }
  return dirs;
}

/** The run-end note on what swarmupd committed for the run. */
function leftoverNote(l: Leftovers): string {
  const n = l.files.length;
  let note = `left ${n} changed file(s); swarmupd committed them as ${l.commit.slice(0, 7)} on branch ${l.branch}`;
  if (l.kept.length > 0) {
    note += `. ${l.kept.length} file(s) changed again after the commit and stay in ${l.top}: ${l.kept.slice(0, 5).join(', ')}`;
  }
  return note;
}

/**
 * The run-end note for paths that appeared next to the run's checkout while it worked (AO-0230).
 * Another run or a person may have made them, so the note names them and changes nothing.
 */
export function straysNote(paths: string[]): string {
  const shown = paths.slice(0, 10).map((p) => `\`${p.replace(/\\/g, '/')}\``);
  const more = paths.length > 10 ? `, and ${paths.length - 10} more` : '';
  return (
    `new next to the checkout while the run worked (it, another run or a person made them): ` +
    `${shown.join(', ')}${more}. Scratch belongs in the run's scratch folder.`
  );
}

/** How a run-end note starts when swarmupd left what the run changed uncommitted (`commitStep`). */
const NOT_COMMITTED = /^(cannot commit what it left in |left changes uncommitted: )/m;

/** The exact start of a run-end note for files swarmupd committed during wrap-up. */
const COMMITTED_LEFTOVERS =
  /^left \d+ changed file\(s\); swarmupd committed them as ([0-9a-f]{7,40}) on branch ([^\s.]+(?:\.[^\s.]+)*)/m;

/**
 * The run-end of the run that made the approved review, when it lies between that review and its
 * verdict. Events from another run or author do not describe work that approval covered.
 */
function approvedReviewRunEnd(events: OpsEvent[]): { review: OpsEvent; end: OpsEvent } | null {
  let at = events.length - 1;
  while (at >= 0 && events[at]!.type !== 'verdict') at--;
  let asked = at - 1;
  while (asked >= 0 && events[asked]!.type !== 'review') asked--;
  if (asked < 0) return null;
  const review = events[asked]!;
  if (!review.run) return null;
  const ends = events
    .slice(asked + 1, at)
    .filter((e) => e.type === 'run-end' && e.run === review.run);
  const end = ends[0];
  if (ends.length !== 1 || !end || end.actor !== review.actor) return null;
  return { review, end };
}

/**
 * What swarmupd committed during wrap-up of the run that made the approved review. This source is
 * newer than the review's branch: sandboxed runs cannot put these files on that branch themselves.
 */
export function committedRunSource(events: OpsEvent[]): MergeSource | null {
  const pair = approvedReviewRunEnd(events);
  const match = pair ? COMMITTED_LEFTOVERS.exec(pair.end.body ?? '') : null;
  return match ? { commit: match[1]!, branch: match[2]! } : null;
}

/**
 * The run that made the approved review, when its `run-end` says that swarmupd could not commit
 * what it left; else null. Only that run's changes are swarmupd's to commit before a merge: the
 * review asked for them to be checked, and the approval covers them (AO-0300).
 *
 * The review names its run (`run`), and only the `run-end` of that run counts, between the
 * review and its verdict. The order of events alone does not tell which run made a review: the
 * `run-end` of an earlier run of the same author can arrive after a later run's review. A review
 * without a run (made by hand, or written before reviews named their run) ties to no run, so
 * nothing is committed for it.
 */
export function uncommittedRun(events: OpsEvent[]): { id: string; agent: string } | null {
  const pair = approvedReviewRunEnd(events);
  if (!pair) return null;
  const { review, end } = pair;
  if (!NOT_COMMITTED.test(end.body ?? '')) return null;
  return { id: review.run!, agent: review.actor };
}

/**
 * The comment for the reviewer when a run asked for review and swarmupd could not commit what it
 * left: the commit the review names lacks those changes (AO-0300).
 */
function notCommittedReview(r: RunRecord, why: string): string {
  return (
    `run ${r.id} (${r.agent}) asked for review, and swarmupd ${why}. The commit or branch the review ` +
    `names lacks those changes: review them in ${r.cwd} too. After an approval, swarmupd commits ` +
    'them before the merge when that folder is still on the reviewed commit; else the task comes ' +
    'back to its author.'
  );
}

/** The review request (or, when the run already asked for one, the comment) for what it left. */
function leftoverReview(r: RunRecord, l: Leftovers, asked: boolean): string {
  const how = asked
    ? `run ${r.id} (${r.agent}) asked for review with ${l.files.length} file(s) it could not commit`
    : `run ${r.id} (${r.agent}) ended without \`swarmup review\` and left ${l.files.length} changed file(s)`;
  const into = l.into ? ` Merge into ${l.into} after approval.` : '';
  return `${l.commit.slice(0, 7)} on branch ${l.branch}: ${how} in ${l.top}; swarmupd committed them from ${l.base.slice(0, 7)} and restored the checkout.${into}`;
}

/** A commit id in short form. */
export function short(commit: string): string {
  return commit.slice(0, 7);
}

/** How long each check or build command of a merge may run. */
export function mergeTimeout(cfg: MergeConfig): number {
  return (cfg.timeout_minutes ?? 30) * 60_000;
}

/** How many approved tasks one merge of `cfg`'s root takes together (AO-0381). */
export function mergeBatchSize(cfg: MergeConfig): number {
  return cfg.batch ?? DEFAULT_MERGE_BATCH;
}

/** A time span for opsd.log: `45s` under a minute, else `1h30m`. */
export function elapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : formatMinutes(Math.round(s / 60));
}

/** The first lines of an error message, for a task event. */
export function firstLines(text: string, n = 3): string {
  return text.trim().split('\n').slice(0, n).join(' ').slice(0, 500);
}

/** The end of a command's output, for a task event; the whole of it goes to a log file. */
export function lastLines(text: string, n = 40, max = 3_000): string {
  const tail = text.replace(/\r\n/g, '\n').trimEnd().split('\n').slice(-n).join('\n');
  return tail.length > max ? tail.slice(-max) : tail;
}

/** One folder, compared as the file system does: case-insensitively on Windows. */
export function samePath(a: string, b: string): boolean {
  const x = resolve(a);
  const y = resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/** How often swarmupd checks that its event loop answers in time. */
const LAG_TICK_MS = 500;
/** How long the event loop may be held before swarmupd says so in its log. */
const LAG_WARN_MS = 2_000;

/** How long swarmupd waits before it tries a scratch folder it could not remove again. */
const SCRATCH_RETRY_MS = 24 * 3_600_000;

function inside(child: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel === '' || (!rel.startsWith('..') && !rel.includes(':'));
}

/**
 * Opens `state.db` in the state folder of `store`, mirrors each run record `store` saves into it,
 * and imports the run files kept before it. Null when it cannot be opened: swarmupd then works
 * from its JSON files alone, as before `state.db`.
 */
/**
 * `other` (an agent from a variant or a git ref) with every {@link ALWAYS_FROZEN_KEYS} key
 * (`tools`, `mcp`, `writes`, `can_claim`, `id`) taken from `base`, the store's own agent; a key
 * the base lacks is dropped. Returns the keys whose values differed.
 */
export function withFrozenKeys(
  other: AgentDef,
  base: AgentDef | undefined,
): { def: AgentDef; changed: string[] } {
  const out: Record<string, unknown> = { ...other };
  const from = (base ?? {}) as Record<string, unknown>;
  const changed: string[] = [];
  for (const k of ALWAYS_FROZEN_KEYS) {
    if (k === 'id') continue;
    if (JSON.stringify(out[k]) !== JSON.stringify(from[k])) changed.push(k);
    if (from[k] === undefined) delete out[k];
    else out[k] = from[k];
  }
  return { def: out as unknown as AgentDef, changed };
}

/**
 * Machine agent settings (`swarmupd.agents.<id>.model` and `effort`) that override a value the
 * agent's file gives, as `agents.<id>.model`, for a run's definitions stamp.
 */
function localAgentKeys(
  agent: string,
  machine: { model?: string; effort?: string },
  def: AgentDef | undefined,
): string[] {
  if (!def) return [];
  const file = agentRuntimeValues(def, runtimeOf(agent));
  const out: string[] = [];
  if (ownModel(machine.model) && ownModel(file.model) && machine.model !== file.model) {
    out.push(`agents.${agent}.model`);
  }
  if (machine.effort && file.effort && machine.effort !== file.effort) {
    out.push(`agents.${agent}.effort`);
  }
  return out;
}

function openState(store: RunStore): StateDb | null {
  let db: StateDb;
  try {
    db = new StateDb(store.dir);
  } catch {
    return null;
  }
  const row = (r: unknown): RunRow | null => {
    const x = r as Partial<RunRecord>;
    if (typeof x.id !== 'string' || typeof x.agent !== 'string') return null;
    return {
      id: x.id,
      agent: x.agent,
      task: x.task,
      root: x.root,
      status: x.status ?? 'ended',
      started_at: x.started_at ?? '',
      ended_at: x.ended_at,
    };
  };
  try {
    db.importRunFiles(row);
    // swarmupd reads its runs from here from now on, held in memory: no run file is read again.
    store.hold(db.runs().filter((r): r is RunRecord => row(r) !== null));
  } catch {
    // The runs come in as they are saved from now on; reads stay on the run files.
  }
  store.mirror = (r) => {
    const rr = row(r);
    if (!rr) return;
    try {
      db.saveRun(rr, r);
    } catch {
      // The run file holds it.
    }
  };
  return db;
}
