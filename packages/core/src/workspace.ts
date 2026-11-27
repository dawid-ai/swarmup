import { randomBytes } from 'node:crypto';
import type { ActivityItem, ActivityOptions, ActivityPage } from './activity.js';
import type {
  CompiledWorkflow,
  PromotedSummary,
  ProposalBenchmark,
  ProposalMeta,
  SwarmWorkType,
  VariantInfo,
} from './defs/index.js';
import {
  applyVariantToBase,
  checkVariantName,
  assertWorkflowUnchanged,
  checkWorkflowText,
  compileWorkflow,
  gateBody,
  readWorkflow,
  removeWorkflowFile,
  workflowFile,
  writeWorkflowFile,
  formatProblem,
  improvementPolicy,
  listVariantNames,
  listPromoted,
  listVariants,
  loadDefinitions,
  overlayAgents,
  overlayFrom,
  overlayFromFiles,
  policyProblems,
  readPromoted,
  readProposal,
  removeVariant,
  requiresProblems,
  rollbackPromoted,
  shortHash,
  writePromoted,
  writeProposal,
  writeVariantFiles,
} from './defs/index.js';
import { activityPage } from './activity.js';
import { likelyDuplicate } from './similar.js';
import type {
  AgentDef,
  AgentFileProblem,
  AgentFiles,
  GroupProviders,
  RoleInput,
  RoleScope,
} from './agents.js';
import type { Attachment } from './attachments.js';
import { attachmentRefs, copyAttachment, findAttachment, saveAttachment } from './attachments.js';
import type { Brief } from './brief.js';
import { BRIEF_TYPE, foldBrief } from './brief.js';
import {
  canClaimType,
  checkRole,
  DEFAULT_PROVIDERS,
  inAgentsDir,
  readAgentFiles,
  roleGroupFor,
  roleInactive,
  takesGroupWork,
  writeAgent,
} from './agents.js';
import type { ChannelInfo, ChannelMessage } from './channels.js';
import {
  assertChannel,
  createChannel as writeChannel,
  findMentions,
  listChannels,
  messagesSince,
  postMessage,
  readChannel,
} from './channels.js';
import type { UserConfig } from './config.js';
import { daemonSection, DEFAULT_WORKSPACE_TYPES, discoverRoots, readUserConfig } from './config.js';
import { envVar } from './env.js';
import type { NoteMapping } from './decision-import.js';
import { readDecisionTable } from './decision-import.js';
import type {
  ChatSourceMessage,
  Decision,
  DecisionMeta,
  DecisionScope,
  LogEntry,
  ScopeOf,
  ScopeTask,
} from './decisions.js';
import {
  chatQuote,
  chatSourceRefusal,
  covers,
  createDecision,
  DECISION_TEXT_MAX,
  decisionConflicts,
  decisionLog,
  DECISIONS_TOPIC,
  defaultQuorum,
  hasDecision,
  inForce,
  listDecisionIds,
  matchOption,
  mayVote,
  noteRecords,
  parseDecisionId,
  readDecision,
  readDecisionFiles,
  recordedNoteSlugs,
  scopeRelation,
  scopeText,
  taskScope,
  unforcedOutcomes,
  writeBallot,
  writeOutcome,
} from './decisions.js';
import {
  derive,
  detailText,
  fold,
  isClaimable,
  planChild,
  planLookup,
  summaryLine,
} from './fold.js';
import type { CheckDeps, CriteriaResults, Criterion, DoneWhenEntry } from './criteria.js';
import {
  checkResultIds,
  criteriaHint,
  criterionWhat,
  criteriaCheckMessage,
  currentDoneWhen,
  hasCheckable,
  JUDGED_KINDS,
  parseDoneWhen,
  runCriteria,
  TYPE_CRITERIA,
} from './criteria.js';
import {
  assertActor,
  assertOwner,
  isHuman,
  isOrchestrator,
  isPm,
  messageNotes,
  evidenceNotes,
  OpsError,
  ownerMatches,
  parseTaskId,
  roleOf,
  runtimeOf,
  isActorId,
  isWildcard,
} from './ids.js';
import type { ArchivedNote, KbHit, KbNote } from './kb.js';
import { archiveNote, kbTopic, readNotes, relatedNotes, searchNotes, writeNote } from './kb.js';
import type { PromoteCandidate } from './kb-promote.js';
import { PROMOTE_DAYS, promotionCandidates } from './kb-promote.js';
import type { KbRead, KbShown, NoteUsage } from './kb-reads.js';
import { noteUsage, readReads, readShown, writeRead, writeShown } from './kb-reads.js';
import type { RootedPost, SearchHit, SearchResult } from './search.js';
import { parseQuery, runSearch, wantedKinds } from './search.js';
import { searchBudget, searchSources } from './search-index.js';
import type { Timeline, TimelineTask } from './timeline.js';
import { buildTimeline } from './timeline.js';
import type {
  EffectivePlanItem,
  OpsEvent,
  PlanChild,
  PlanItem,
  PlanLookup,
  PlanOrigin,
  PlanState,
  Priority,
  ReviewArtifact,
  Status,
  TaskMeta,
  TaskState,
  TaskView,
} from './model.js';
import {
  ARTIFACT_KINDS,
  ASK_REASONS,
  MERGE_ACTOR,
  MILESTONE_TYPE,
  OPEN_STATUSES,
  PLAN_CHECKER,
  PLAN_FIX_ROUNDS,
  PRIORITIES,
  PUBLISH_TYPE,
  type PublishEdits,
  GATE_TYPE,
  PERSON_TYPES,
} from './model.js';
import type { GateSpec } from './model.js';

import type { PlanDoc } from './plan.js';
import {
  checkPlan,
  estimateMinutes,
  minutesText,
  PLAN_SUBTASK_SHARE,
  planBody,
  planNote,
  planChangedKeys,
  planDiffLines,
  planMinutes,
  planOrder,
  planYaml,
  readPlanBody,
  refuseInPlaceEdits,
  validatePlan,
} from './plan.js';
import { type ReviewRepo, reviewSourcesOf } from './review-source.js';
import type {
  Condition,
  FiredRepeat,
  RepeatDef,
  RepeatInput,
  RepeatMeta,
  RepeatRule,
  RepeatTask,
  RepeatView,
} from './repeats.js';
import {
  archivedRepeatTasks,
  assertRepeatName,
  closesTask,
  describeRule,
  hasRepeat,
  latestSlot,
  listRepeatNames,
  localStamp,
  nextSlot,
  normalizeStart,
  parseCondition,
  parseLocal,
  parseWeekdays,
  readRepeat,
  readRepeatCache,
  removeRepeat,
  validateRule,
  writeRepeat,
  writeRepeatCache,
} from './repeats.js';
import { Root } from './root.js';
import { assertNoSecret } from './secrets.js';
import type { SyncResult } from './sync.js';
import { mirrorCopies, mirrorPartners, syncAll } from './mirror.js';
import { ulidTime, ulidTimePrefix } from './ulid.js';
import { parseDuration, parseTokens, parseWhen } from './units.js';

export interface WorkspaceOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** Acting id; defaults to `SWARMUP_AGENT`, then the user config's `me`. */
  actor?: string;
  /** Root name for new tasks and bare task numbers; defaults to `SWARMUP_ROOT`, then the first root. */
  root?: string;
  /** Skip ownership checks; the event records `forced: true`. */
  force?: boolean;
  now?: () => number;
  user?: UserConfig;
  /** The supervised run acting; defaults to `SWARMUP_RUN`. Claims record it. */
  run?: string;
  /**
   * A helper run (`swarmup spawn`), which may comment on tasks but never change their state; defaults
   * to whether `SWARMUP_PARENT_RUN` is set.
   */
  helper?: boolean;
  /**
   * Under `coordinated` sync, takes the roots a write must sync now, instead of syncing them
   * before the write returns. For swarmupd: it queues the sync with git off the event loop, so its API
   * answers at once, and a claim that lost the race stops its run when that sync reports it.
   */
  queueConfirm?: (roots: Root[]) => void;
}

export interface NewTaskInput {
  title: string;
  body?: string;
  type?: string;
  priority?: Priority;
  owner?: string;
  /** Default: the project of `parent`, if it has one. */
  project?: string;
  parent?: string;
  labels?: string[];
  blockedBy?: string[];
  /**
   * Criteria that say when the task is done: text (one command or observable behavior per line)
   * or typed criteria (`command`, `check`, `rubric`, `human`, `map`).
   */
  doneWhen?: unknown[] | string;
  /** The plan item the task is created for: `<milestone>#<key>` (AO-0110). */
  planItem?: string;
  /** The reviewer the plan item names: a concrete actor. */
  review?: string;
  /** A milestone started from a workflow (W5): its id, recorded in `task.md`. */
  workflow?: string;
  /** With `workflow`: the store's definition hash at the start. */
  defsHash?: string;
}

/** What `swarmup workflow start` takes (W5). */
export interface WorkflowStartInput {
  /** Values by parameter name. */
  params?: Record<string, string>;
  /** The milestone title instead of the workflow's. */
  title?: string;
  /** The root whose workflow starts, and where the milestone goes; default the default root. */
  root?: string;
  project?: string;
  priority?: Priority;
  /** A note for the plan event. */
  message?: string;
}

/** What `swarmup workflow start` did (W5). */
export interface WorkflowStartResult {
  milestone: TaskMeta;
  compiled: CompiledWorkflow;
  /** The plan proposal, and the approval when a person started a `starter` workflow. */
  proposed: PlanResult;
  approved?: PlanResult;
}

export interface DelegateInput {
  /** Time budget such as `2h` or `90m`. */
  budget?: string;
  /** Token budget such as `400k`. */
  tokens?: string;
  /** Due time: `18:00`, `+2h`, a date or an ISO timestamp. */
  due?: string;
  /** The reviewer the delegator expects; must come from another provider than the delegate. */
  review?: string;
  message?: string;
}

export interface ProposeInput {
  question: string;
  options: string[];
  voters?: string[];
  quorum?: number;
  /** `+2h`, `18:00`, a date or an ISO timestamp. */
  deadline?: string;
  task?: string;
  body?: string;
}

/** `swarmup decision`: a decision a person made, written to the log (AO-0109). */
export interface RecordInput {
  /** The one line that prompts and checks use. */
  text: string;
  /** Optional context. */
  body?: string;
  project?: string;
  task?: string;
  /** `project` or `tree`. */
  scope?: string;
  supersedes?: string[];
  narrows?: string[];
  /** The root the record goes in when no task or source names one. Default: the default root. */
  root?: string;
  /** `ID#<event id>`, a file, or `chat:<message id>`. */
  source?: string;
  /** For a `chat:<id>` source: the message as the local swarmupd returned it. */
  chat?: ChatSourceMessage;
}

/**
 * `--decision` on `answer`, `verdict`, `comment`, `retype` and `park`: the event marks a decision
 * (AO-0109). The record is written with the event as its source, and the event names the record.
 */
export interface MarkInput {
  /** The one line; the event's message holds the discussion. */
  text: string;
  /** `project` or `tree`. Default: `tree` at the event's task, or the widest superseded scope. */
  scope?: string;
  supersedes?: string[];
  narrows?: string[];
}

/** An event a mark is about to write: the source of the record that is written first. */
interface PendingEvent {
  root: Root;
  task: string;
  /** The id the event gets. */
  event: string;
  at: string;
}

export interface RecordResult {
  root: string;
  meta: DecisionMeta;
  /** True when the same chat message with the same text was recorded before: nothing was written. */
  existing: boolean;
  warnings: string[];
}

export interface DecisionImportItem {
  /** A table source (`file#heading, row N`) or note slug. */
  label: string;
  source: string;
  status: 'would-import' | 'imported' | 'skipped';
  reason?: string;
  id?: string;
  text?: string;
  body?: string;
  created_at?: string;
  scope?: string;
  supersedes?: string[];
  narrows?: string[];
  /** Dry-run details, including the part of an old scope a mapped record leaves in force. */
  notes?: string[];
}

export interface DecisionImportResult {
  root: string;
  dry_run: boolean;
  items: DecisionImportItem[];
}

export interface TableDecisionImportInput {
  file: string;
  project: string;
  dryRun?: boolean;
}

export interface NoteDecisionImportInput {
  project?: string;
  dryRun?: boolean;
  except?: string[];
  supersedes?: NoteMapping[];
  narrows?: NoteMapping[];
}

interface ImportCandidate {
  label: string;
  source: string;
  text: string;
  body: string;
  createdAt?: string;
  task?: string;
  duplicate: 'source' | 'source-text';
  skip?: string;
  supersedes?: string[];
  narrows?: string[];
}

/** What `swarmup decisions --log` lists. */
export interface LogFilter {
  /** Decisions that apply to this project: its own, the whole root's, and trees in it. */
  project?: string;
  /** Only what is in force for this task. */
  task?: string;
  /** Superseded decisions too. */
  all?: boolean;
}

/** A decision `swarmup doctor` reports: a person looks at it. */
export interface DecisionProblem {
  root: string;
  id: string;
  /**
   * `outcomes`: decided twice without `--force`. `conflict`: the mirror's two sides differ.
   * `source`: the task event the record names as its source does not exist.
   */
  kind: 'outcomes' | 'conflict' | 'source';
  detail: string;
}

/** A recorded decision an event of a task carries: its mark, or a record that quotes it. */
export interface EventMark {
  id: string;
  text: string;
  /** `project v2`, `root` or `tree AO-0051`. */
  scope: string;
  /** Who decided. */
  by: string;
  /** Who wrote the record down, when that is not the decider. */
  recorded_by?: string;
}

/** What `swarmup defs propose` takes (W6). */
export interface DefsProposeInput {
  /** The folder that holds the overlay, laid out as the definitions are. */
  dir?: string;
  /** Or the overlay itself: file texts by store path, such as `agents/claude-engineer.md`. */
  files?: Record<string, string>;
  /** The variant's name: `variants/<name>/`. */
  name: string;
  /** Why: the start of the event body. */
  message: string;
  /** The scorers it addresses; by default the `Scorers:` line of the task's body. */
  scorers?: string[];
  /** The agents it changes; by default the agent files of the overlay. */
  agents?: string[];
}

export interface DefsProposeResult extends ActResult {
  variant: string;
  root: string;
  dir: string;
  proposal: ProposalMeta;
}

/** What `swarmup defs promote` and `reject` did. */
export interface DefsDecisionResult {
  variant: string;
  root: string;
  /** The `defs-promote` or `defs-reject` event; none for a variant without a linked task. */
  events: OpsEvent[];
  proposal?: ProposalMeta;
  /** Promote: the hashes before and after, and the paths written or removed. */
  from?: string;
  to?: string;
  written?: string[];
  removed?: string[];
  /**
   * Promote: the learn notes the proposal names on a `Notes:` line of its task or message that
   * still exist (W6). A person archives them with `swarmup kb archive`; the promote does not.
   */
  notes?: string[];
}

export interface ActResult {
  view: TaskView;
  events: OpsEvent[];
  /** The decision the write recorded with `--decision`; the first event carries its id. */
  decision?: DecisionMeta;
  /**
   * Things the caller should know, printed as `note:` lines: what the immediate sync reported
   * under `coordinated` sync, such as a failed push, and soft warnings about the message.
   */
  notes?: string[];
  /** Ids the write names that no configured agent answers to, such as an unmatched `*:role`. */
  warnings?: string[];
}

/** An open task that waits on an id no configured agent answers to, so no run picks it up. */
export interface StrandedTask {
  view: TaskView;
  /** What the id is to the task: the owner of `todo` work, the reviewer, or who an ask waits for. */
  role: 'owner' | 'reviewer' | 'addressee';
  who: string;
  /** Such as `owner claude:release is not a configured agent`. */
  reason: string;
}

/** Ownerless work and the role group swarmupd gives it (AO-0140); see `Workspace.routes`. */
export interface Route {
  view: TaskView;
  /** The role group, such as `*:engineer`. */
  to: string;
  /** Why it needs an owner, such as `AO-0140 has no owner`. */
  why: string;
  /** The assign event's text: `why` and where swarmupd routes it. */
  reason: string;
  /** Why swarmupd cannot route it yet, such as `no waking agent answers to *:qa`. */
  blocker?: string;
}

function withNotes(res: ActResult, notes: string[]): ActResult {
  return notes.length > 0 ? { ...res, notes: [...(res.notes ?? []), ...notes] } : res;
}

/** An event as a state change plans it, before the write stamps its id, actor and time. */
type PlannedEvent = Omit<OpsEvent, 'id' | 'actor' | 'at'>;

/** A `holder` that names no claim, so the event never counts as the standing claim's. */
const NO_CLAIM = 'none';

/**
 * Task types that are not work: `swarmup next`, swarmupd wake and `swarmup waits` skip them. A finding waits
 * for a person to triage it (accept, set aside as an idea, or park); agents woke on findings
 * before triage and sent their reviews to the person (AO-0095).
 */
const NOT_WORK_TYPES = new Set(['idea', 'finding']);

/**
 * A question (AO-0063): a person or agent asks one chosen agent something, with tasks and
 * projects referenced in the text. Only the addressed agent sees it in its queue; it answers
 * with `swarmup done ID "answer"`, and the answer goes to the asker's inbox. It differs from
 * `swarmup ask`, where an agent working a task asks a person and the task blocks until the answer.
 */
export const QUESTION_TYPE = 'question';
/**
 * Events by a human, the orchestrator or the PM that approve a task an agent created (AO-0107,
 * AO-0173).
 */
const APPROVING_EVENTS = new Set(['retype', 'assign', 'delegate', 'reopen']);

/**
 * Whether a review request owes the commands it ran (AO-0290) rather than the work to read (W8):
 * a task with a `command` criterion, or code work whose criteria are all prose, such as
 * "npm test passes". Copy, posts and other work with typed criteria and no command name artifacts.
 */
function expectsCommands(v: TaskView): boolean {
  const criteria = v.criteria ?? [];
  if (criteria.some((c) => c.kind === 'command')) return true;
  return criteria.every((c) => c.kind === 'prose') && DEFAULT_WORKSPACE_TYPES.includes(v.meta.type);
}

/**
 * Refuses an agent as the one who claims or owns a publish task (W8) or a gate (W5), unless
 * --force, which the event records: publishing and a gate's decision are a person's steps.
 */
function refuseAgentPublisher(v: TaskView, ctx: ActCtx, who: string, what: 'claim' | 'own'): void {
  if (isHuman(who)) return;
  // No --force for a gate: a gate an agent holds can reach a verdict without the person.
  if (isGate(v)) {
    throw new OpsError(`${who} cannot ${what} ${v.meta.id}: a gate is a person's decision`);
  }
  if (!PERSON_TYPES.includes(v.meta.type)) return;
  ctx.needForce(
    `${who} cannot ${what} ${v.meta.id}: a publish task is a person's; only a person publishes`,
  );
}

/**
 * Whether a task is a gate (W5). `gate` is fixed when the plan creates the task, so a retype can't
 * turn a gate into a task an agent closes; retyping a gate is a person's step too (`retype`).
 */
function isGate(v: TaskView): boolean {
  return v.meta.type === GATE_TYPE || v.meta.gate !== undefined;
}

/** Refuses an agent or a run closing a gate (W5): only a person approves or rejects one. */
function refuseAgentGate(v: TaskView, ctx: ActCtx, run: string | null, verb: string): void {
  if (!isGate(v)) return;
  if (isHuman(ctx.actor) && !run) return;
  throw new OpsError(
    `${v.meta.id} is a gate: only a person can ${verb} it, outside any run; ${run ? `run ${run}` : ctx.actor} cannot`,
  );
}

/** swarmupd's improvement loop, the only actor that records a proposal's benchmark (W6). */
export const IMPROVE_BENCH_ACTOR = 'opsd:improve';

/** A pass-rate change as points, such as `+5 pts`; `-` when unknown. */
function deltaPts(x: number | null | undefined): string {
  if (x === null || x === undefined) return '-';
  return `${x > 0 ? '+' : ''}${Math.round(x * 1000) / 10} pts`;
}

function privileged(actor: string | undefined): boolean {
  return actor !== undefined && (isHuman(actor) || isOrchestrator(actor));
}

/** Who triages findings and approves new work: a person, the orchestrator or a PM (AO-0173). */
function triager(actor: string | undefined): boolean {
  return actor !== undefined && (privileged(actor) || isPm(actor));
}

/**
 * Task labels (or types) whose review goes to the person, not an agent reviewer (AO-0173): money,
 * accounts, credentials, publishing and releases, client-facing output, deleting data, and
 * anything irreversible.
 */
export const HUMAN_REVIEW_LABELS: readonly string[] = [
  'release',
  'publish',
  'money',
  'billing',
  'payment',
  'account',
  'accounts',
  'credentials',
  'client',
  'delete-data',
  'irreversible',
  // A content project's yardsticks (W8): the voice, the claims and the rubrics work is judged by.
  'yardstick',
];

/** Whether a task's type or labels name a category only the person reviews (AO-0173). */
export function needsHumanReview(meta: Pick<TaskMeta, 'type' | 'labels'>): boolean {
  return [meta.type, ...(meta.labels ?? [])].some((l) =>
    HUMAN_REVIEW_LABELS.includes(l.toLowerCase()),
  );
}

/**
 * Days a decision a person recorded stays in the PM's inbox as a `record` item (AO-0109), unless
 * the PM marks its inbox read sooner.
 */
export const RECORD_INBOX_DAYS = 7;

/** Events that a `coordinated` root pushes at once; others wait for the batched sync. */
const IMMEDIATE_SYNC = new Set([
  'claim',
  // Another machine must see that a publish adapter ran before it could start the same one.
  'publish-attempt',
  'handoff',
  'delegate',
  'verdict',
  'ask',
  // The plan events (AO-0110): another machine must not claim a task on the plan they replace.
  'plan',
  'plan-approve',
  'plan-amend',
  'plan-reject',
]);

export interface InboxItem {
  kind:
    | 'message'
    | 'ask'
    | 'review'
    | 'owned'
    | 'mention'
    | 'vote'
    | 'decide'
    | 'stranded'
    | 'triage'
    | 'record'
    | 'gate';
  /**
   * A task id, a channel as `#name`, or a decision id. Task and decision ids are written
   * `root/id` when more than one root is visible, so the ref is unique and resolvable.
   */
  task: string;
  /** The root the item comes from. */
  root: string;
  title: string;
  event?: string;
  from?: string;
  type?: string;
  summary: string;
  /** When the event behind the item was written: the review request, for a review. */
  at?: string;
  /**
   * The full text (cut to 4000 characters) when it says more than `summary`, its first line: a
   * review request, message, question or channel mention. The inbox renders it as Markdown.
   */
  detail?: string;
  /** review: the pull request, commit and branch the request names. */
  pr?: string;
  commit?: string;
  branch?: string;
  /** triage: the finding's owner and priority, for the triage actions. */
  owner?: string;
  priority?: string;
  /** triage: an open question to the person, answered together with Accept. */
  question?: {
    event: string;
    from: string;
    summary: string;
    detail?: string;
    recommend?: string;
  };
  /** ask, review: the decision the asker recommends (AO-0065). */
  recommend?: string;
  /** ask, review, triage: the open tasks that wait on this one (AO-0066). */
  blocks?: BlockedSet;
  /**
   * review of a milestone whose plan waits for approval (AO-0110): the `plan` event, its item
   * count and estimate sum in minutes, and whether it revises an approved plan. The verdict on
   * it is `swarmup plan approve` or `swarmup plan reject`, never `swarmup verdict`.
   */
  plan?: { event: string; items: number; minutes: number; change: boolean };
  /**
   * gate (W5): a gate of a plan whose tasks before it are done, waiting for this person's
   * decision. Approve with `swarmup done`, reject with `swarmup park`.
   */
  gate?: GateSpec;
  /** gate: the milestone the gate belongs to. */
  milestone?: string;
}

/**
 * The open tasks that wait on a task (AO-0066). `direct` wait on it: blocked with `--on` it or
 * `blocked_by` it, or its open children. `indirect` wait on one of those, at any depth. Refs are
 * written `root/id` when more than one root is visible, like inbox refs.
 */
export interface BlockedSet {
  direct: string[];
  indirect: string[];
}

/** The pull request, commit and branch a review request names, for a link in the inbox. */
export function reviewRefs(text: string): { pr?: string; commit?: string; branch?: string } {
  const pr = /https?:\/\/[^\s)>\]]+\/(?:pull|merge_requests)\/\d+/.exec(text)?.[0];
  // A commit is 7 to 40 hex characters with a digit and a letter, so neither words such as
  // "defaced" nor plain numbers count.
  const commit = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/.exec(text)?.[0];
  // A branch name after "branch" with a slash or hyphen, so prose such as "the branch is" doesn't.
  const branch = /\bbranch\s+`?([\w.]*[/-][\w./-]*[\w-])`?/i.exec(text)?.[1];
  return {
    ...(pr ? { pr } : {}),
    ...(commit ? { commit } : {}),
    ...(branch ? { branch } : {}),
  };
}

/** A commit: 7 to 40 hex characters with a digit and a letter, as in `reviewRefs`. */
const COMMIT = '(?=[0-9a-f]*\\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}';

/**
 * The commits a review request or verdict names: its `<commit> on branch <name>` commit, else
 * every commit in it, without repeats.
 */
export function namedCommits(text: string): string[] {
  const named = new RegExp(`\\b(${COMMIT})\\s+on\\s+branch\\b`, 'i').exec(text)?.[1];
  if (named) return [named.toLowerCase()];
  const all = [...text.matchAll(new RegExp(`\\b${COMMIT}\\b`, 'g'))].map((m) => m[0]);
  return [...new Set(all)];
}

/** Two commit names for the same commit: one is a prefix of the other. */
function sameCommit(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a);
}

/** The one commit a `changes` verdict judged: its review request's, else the verdict's own. */
function judgedCommit(events: OpsEvent[], verdictAt: number): string | undefined {
  for (let i = verdictAt - 1; i >= 0; i--) {
    if (events[i]!.type !== 'review') continue;
    const commits = namedCommits(events[i]!.body);
    if (commits.length === 1) return commits[0];
    break;
  }
  const own = namedCommits(events[verdictAt]!.body);
  return own.length === 1 ? own[0] : undefined;
}

/**
 * The `changes` verdicts a new review request repeats (AO-0159): the request names only the
 * commit they judged, so no new commit followed them and the reviewer would see the same work
 * again. Oldest first; empty when the request names no commit, or the newest verdict approved or
 * judged another commit.
 */
export function repeatedVerdicts(events: OpsEvent[], message: string): OpsEvent[] {
  const commits = namedCommits(message);
  if (commits.length === 0) return [];
  const out: OpsEvent[] = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.type !== 'verdict') continue;
    if (e.verdict !== 'changes') break;
    const judged = judgedCommit(events, i);
    if (!judged || !commits.every((c) => sameCommit(c, judged))) break;
    out.unshift(e);
  }
  return out;
}

/** Most characters of one quoted verdict in a redirected review request. */
const QUOTE_CHARS = 600;

/**
 * A review request that goes to the person instead of `reviewer` because it repeats `verdicts`:
 * the request as written, then what to decide and the verdicts quoted.
 */
function repeatNotice(
  task: string,
  message: string,
  reviewer: string,
  commit: string,
  verdicts: OpsEvent[],
): string {
  const quotes = verdicts.map((e) => {
    const text = e.body.replace(/\s+/g, ' ').trim();
    const cut = text.length > QUOTE_CHARS ? `${text.slice(0, QUOTE_CHARS)}…` : text;
    return `- ${task}#${e.id}, \`changes\` from ${e.actor}:\n  > ${cut}`;
  });
  return [
    message.trimEnd(),
    '',
    '---',
    '',
    `${task}: this review came to you instead of ${reviewer}, because it names commit ` +
      `\`${commit}\` again with no new commit since ${verdicts.length === 1 ? 'the' : 'these'} ` +
      `\`changes\` verdict${verdicts.length === 1 ? '' : 's'} on it. Decide: approve it, send it ` +
      'back with what to change, or make the change yourself (such as a commit no agent can make).',
    '',
    ...quotes,
  ].join('\n');
}

/** The open question a blocked task waits on, if the ask or block addressed someone. */
export function openQuestion(
  v: TaskView,
): { event: string; from: string; to: string; summary: string; detail?: string } | undefined {
  if (v.status !== 'blocked' || v.blockedOn.length > 0 || !v.waitEvent) return undefined;
  const a = v.addressed.find((x) => x.event === v.waitEvent);
  if (!a) return undefined;
  const { event, actor: from, to, summary, detail } = a;
  return { event, from, to, summary, ...(detail !== undefined ? { detail } : {}) };
}

/** A finding a person has not yet accepted, set aside or parked. */
function untriaged(v: TaskView): boolean {
  return v.meta.type === 'finding' && OPEN_STATUSES.has(v.status);
}

export interface ListFilter {
  status?: Status[];
  owner?: string;
  project?: string;
  type?: string;
  /** Include done and parked tasks. */
  all?: boolean;
}

const PRIORITY_RANK: Record<string, number> = { p0: 0, p1: 1, p2: 2, p3: 3 };

function byQueueOrder(a: TaskView, b: TaskView): number {
  const p = (PRIORITY_RANK[a.meta.priority] ?? 2) - (PRIORITY_RANK[b.meta.priority] ?? 2);
  if (p !== 0) return p;
  return a.meta.created_at < b.meta.created_at ? -1 : a.meta.created_at > b.meta.created_at ? 1 : 0;
}

/**
 * The blocked set of the task keyed `key` in a waiters index: its direct waiters, then every
 * task that waits on one of those, at any depth. A cycle ends where it meets a task already seen;
 * the task itself is never in its own set.
 */
function blockedSet(
  waiters: Map<string, string[]>,
  key: string,
  show: (key: string) => string,
): BlockedSet {
  const direct = [...(waiters.get(key) ?? [])].sort();
  const seen = new Set([key, ...direct]);
  const indirect: string[] = [];
  const queue = [...direct];
  for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
    for (const w of waiters.get(k) ?? []) {
      if (seen.has(w)) continue;
      seen.add(w);
      indirect.push(w);
      queue.push(w);
    }
  }
  return { direct: direct.map(show), indirect: indirect.sort().map(show) };
}

/** A blocked set as the `freed` fields of an event, after the task itself when `self` is given. */
function freedFields(
  set: BlockedSet,
  self?: string,
): Pick<PlannedEvent, 'freed' | 'freed_indirect'> {
  const freed = self === undefined ? set.direct : [self, ...set.direct];
  return { freed, ...(set.indirect.length > 0 ? { freed_indirect: set.indirect } : {}) };
}

/**
 * Where a review's work is (AO-0384): the checkout `swarmup review` ran in, or what `--commit`
 * and `--branch` name. The merge reads these fields before the review's prose.
 */
export interface ReviewSourceFields {
  commit?: string;
  branch?: string;
  repo?: ReviewRepo;
  /** The work the reviewer reads (W8): files at the commit, URLs, images and documents. */
  artifacts?: ReviewArtifact[];
}

/** What `swarmup published` records (W8): where the work went live and what was published. */
export interface PublishInput {
  url: string;
  /** The workspace commit that was published. */
  commit?: string;
  /** The file published, from the top of the workspace, and its blob at `commit`. */
  path?: string;
  blob?: string;
  /** The tag put on `commit`, such as `published/LC-0004`. */
  tag?: string;
  /** The publish adapter that published it, when one did. */
  adapter?: string;
  /** What the person changed between the approval and the publish. */
  edits?: PublishEdits;
  message?: string;
}

/** What a person hands a publish adapter (W8 phase 3): the commit and the files at it. */
export interface PublishAttemptInput {
  adapter: string;
  commit: string;
  /** The files, as `file` or `image` artifacts with their blobs at `commit`. */
  artifacts: ReviewArtifact[];
  /** Run again for content an earlier attempt already had, or on a closed task. */
  again?: boolean;
}

/** The files of an attempt as one key: `path:blob` pairs, sorted. */
export function publishContentKey(artifacts: readonly ReviewArtifact[] | undefined): string {
  return (artifacts ?? [])
    .map((a) => `${a.ref}:${a.blob ?? ''}`)
    .sort()
    .join('\n');
}

/** The most artifacts one review names. */
export const MAX_REVIEW_ARTIFACTS = 50;

/** Review artifacts checked: a known kind, a one-line ref, a hex blob; refuses others with exit 2. */
export function checkArtifacts(list: readonly ReviewArtifact[]): ReviewArtifact[] {
  if (list.length > MAX_REVIEW_ARTIFACTS) {
    throw new OpsError(`a review names ${MAX_REVIEW_ARTIFACTS} artifacts at most`, 2);
  }
  const line = (v: unknown, what: string, max: number): string | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'string' || /[\r\n]/.test(v) || v.length > max) {
      throw new OpsError(`artifact ${what}: one line of ${max} characters at most`, 2);
    }
    return v.trim() || undefined;
  };
  return list.map((a) => {
    if (!ARTIFACT_KINDS.includes(a.kind)) {
      throw new OpsError(
        `artifact kind must be ${ARTIFACT_KINDS.join(', ')}, not '${String(a.kind)}'`,
        2,
      );
    }
    const ref = line(a.ref, 'ref', 2000);
    if (!ref) throw new OpsError('an artifact needs a ref: a path or a URL', 2);
    if (a.blob !== undefined && !/^[0-9a-f]{40,64}$/i.test(a.blob)) {
      throw new OpsError(`artifact ${ref}: blob must be a git object id`, 2);
    }
    const rev = line(a.rev, 'rev', 200);
    const label = line(a.label, 'label', 200);
    const run: Partial<ReviewArtifact> = {};
    if (a.kind === 'run') {
      // A file a run kept (W4): its name in the run's kept folder, never a path.
      if (!a.run || !/^[0-9A-Za-z]{10,40}$/.test(a.run)) {
        throw new OpsError(`artifact ${ref}: a run artifact names its run id`, 2);
      }
      if (/[\\/]/.test(ref) || ref === '.' || ref === '..') {
        throw new OpsError(`artifact ${ref}: a run artifact is a file name, not a path`, 2);
      }
      run.run = a.run;
      if (a.bytes !== undefined) {
        if (!Number.isInteger(a.bytes) || a.bytes < 0) {
          throw new OpsError(`artifact ${ref}: bytes must be a whole number`, 2);
        }
        run.bytes = a.bytes;
      }
      const type = line(a.type, 'type', 200);
      if (type) run.type = type;
      if (a.sha256 !== undefined) {
        if (!/^[0-9a-f]{64}$/i.test(a.sha256)) {
          throw new OpsError(`artifact ${ref}: sha256 must be 64 hex digits`, 2);
        }
        run.sha256 = a.sha256.toLowerCase();
      }
    }
    return {
      kind: a.kind,
      ref,
      ...(a.blob ? { blob: a.blob.toLowerCase() } : {}),
      ...(rev ? { rev } : {}),
      ...(label ? { label } : {}),
      ...run,
    };
  });
}

/** `ReviewSourceFields` checked: a commit is 7 to 40 hex digits, a branch one line. */
function reviewSourceFields(src: ReviewSourceFields | undefined): ReviewSourceFields {
  if (!src) return {};
  const commit = src.commit?.trim();
  const branch = src.branch?.trim();
  if (commit && !/^[0-9a-f]{7,40}$/i.test(commit)) {
    throw new OpsError(`--commit: '${commit}' is no commit id (7 to 40 hex digits)`, 2);
  }
  if (branch && !/^[^\s~^:?*[\\]+$/.test(branch)) {
    throw new OpsError(`--branch: '${branch}' is no branch name`, 2);
  }
  if (src.repo && src.repo !== 'code' && src.repo !== 'store') {
    throw new OpsError(`repo must be 'code' or 'store', not '${String(src.repo)}'`, 2);
  }
  return {
    ...(commit ? { commit: commit.toLowerCase() } : {}),
    ...(branch ? { branch } : {}),
    ...(src.repo ? { repo: src.repo } : {}),
    ...(src.artifacts?.length ? { artifacts: checkArtifacts(src.artifacts) } : {}),
  };
}

/** A recommendation (AO-0065) trimmed to one line of at most 500 characters; undefined if empty. */
function recommendText(text: string | undefined): string | undefined {
  const t = text?.trim().replace(/\s*\n\s*/g, ' ');
  if (!t) return undefined;
  if (t.length > 500) {
    throw new OpsError('a recommendation is one decision in 500 characters at most', 2);
  }
  return t;
}

/** Whether an answer is the recommendation, ignoring case, spacing and a final full stop. */
function sameDecision(answer: string, recommend: string): boolean {
  const norm = (s: string): string =>
    s
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[.!]+$/, '')
      .toLowerCase();
  return norm(answer) === norm(recommend);
}

/**
 * The one line of a recorded decision, trimmed. Refuses an empty one, a line break and more than
 * {@link DECISION_TEXT_MAX} characters; `where` says where the discussion goes instead.
 */
function decisionLine(raw: string, where: string): string {
  const text = raw.trim();
  if (!text) throw new OpsError('a decision needs its one line', 2);
  if (/[\r\n]/.test(text)) throw new OpsError(`a decision is one line; ${where}`, 2);
  if ([...text].length > DECISION_TEXT_MAX) {
    throw new OpsError(
      `a decision is one line of ${DECISION_TEXT_MAX} characters at most (this one has ${[...text].length}); ` +
        `say the decision; ${where}`,
      2,
    );
  }
  return text;
}

/** A decision's source that is a task event: `AO-0107#<event id>` or `root/AO-0107#<event id>`. */
const EVENT_SOURCE = /^((?:[A-Za-z0-9._-]+\/)?[A-Za-z][A-Za-z0-9]*-\d+)#(\S+)$/;

/** All data roots the current process can see, plus the acting id. The API behind `swarmup`. */
export class Workspace {
  readonly roots: Root[];
  readonly user: UserConfig;
  readonly actor: string | null;
  readonly force: boolean;
  /** The supervised run this workspace acts for, if any. */
  readonly run: string | null;
  /** A helper run: task-state writes are refused. */
  readonly helper: boolean;
  private readonly now: () => number;
  private readonly rootName?: string;
  private readonly queueConfirm?: (roots: Root[]) => void;
  private agentCache?: AgentFiles;

  constructor(opts: WorkspaceOptions = {}) {
    const env = opts.env ?? process.env;
    this.user = opts.user ?? readUserConfig(env);
    this.roots = discoverRoots(opts.cwd ?? process.cwd(), env, this.user).map((d) => new Root(d));
    const actor = opts.actor ?? envVar(env, 'AGENT') ?? this.user.me ?? null;
    this.actor = actor ? assertActor(actor) : null;
    this.force = opts.force ?? false;
    this.run = opts.run ?? envVar(env, 'RUN') ?? null;
    this.helper = opts.helper ?? Boolean(envVar(env, 'PARENT_RUN'));
    this.now = opts.now ?? Date.now;
    this.rootName = opts.root ?? envVar(env, 'ROOT');
    this.queueConfirm = opts.queueConfirm;
  }

  requireActor(): string {
    if (!this.actor) {
      throw new OpsError(
        'no acting id: set SWARMUP_AGENT (claude:engineer) or `me` in the user config',
        2,
      );
    }
    return this.actor;
  }

  defaultRoot(): Root {
    if (this.roots.length === 0) {
      throw new OpsError('no data root found: run `swarmup init` or set SWARMUP_ROOTS', 2);
    }
    if (!this.rootName) return this.roots[0]!;
    const r = this.roots.find((x) => x.name === this.rootName);
    if (!r) throw new OpsError(`no root named '${this.rootName}'`, 2);
    return r;
  }

  /** The one root that commands listing work are limited to (`root` or SWARMUP_ROOT), if any. */
  get scope(): string | undefined {
    return this.rootName;
  }

  /** Roots selected for commands that enumerate work; explicit task references stay unscoped. */
  private scopedRoots(): Root[] {
    return this.rootName ? [this.defaultRoot()] : this.roots;
  }

  /** Finds the root and canonical id for `T-0012`, `t-12`, `12` or `name/T-0012`. */
  resolve(ref: string): { root: Root; id: string } {
    let rootPart: string | undefined;
    let idPart = ref.trim();
    const slash = idPart.indexOf('/');
    if (slash > 0) {
      rootPart = idPart.slice(0, slash);
      idPart = idPart.slice(slash + 1);
    }
    let candidates = rootPart ? this.roots.filter((r) => r.name === rootPart) : this.roots;
    if (rootPart && candidates.length === 0) throw new OpsError(`no root named '${rootPart}'`, 2);
    let parsed = parseTaskId(idPart);
    if (!parsed && /^\d+$/.test(idPart)) {
      const r = rootPart ? candidates[0]! : this.defaultRoot();
      parsed = { prefix: r.prefix, n: Number(idPart) };
      candidates = [r];
    }
    if (!parsed) throw new OpsError(`bad task id '${ref}'`, 2);
    const id = `${parsed.prefix}-${String(parsed.n).padStart(4, '0')}`;
    const matches = candidates.filter((r) => r.prefix === parsed.prefix && r.hasTask(id));
    if (matches.length === 0) throw new OpsError(`no task ${id}`, 2);
    if (matches.length > 1) {
      throw new OpsError(`${id} exists in several roots; write <root>/${id}`, 2);
    }
    return { root: matches[0]!, id };
  }

  /**
   * The form a task in `from` stores a dependency in: the bare id in the same root, `root/id` in
   * another, so equal ids in two roots stay apart.
   */
  private depRef(from: Root, ref: string): string {
    const dep = this.resolve(ref);
    return dep.root === from ? dep.id : `${dep.root.name}/${dep.id}`;
  }

  /**
   * The roots whose approved work swarmupd merges on this machine (`swarmupd.merge.<root name>` in
   * the user config). A task blocked on approved work of such a root waits for the merge (AO-0228).
   */
  private mergeRoots(): Set<string> {
    const merge = daemonSection(this.user)?.merge;
    return new Set(merge && typeof merge === 'object' ? Object.keys(merge) : []);
  }

  /**
   * The task a dependency stored on a task in `from` points at, if it still exists. `known` holds
   * the `root/id` keys of tasks the caller has just read: those need no look at the disk, which
   * costs two or three file checks per dependency (AO-0278).
   */
  private depTarget(
    from: Root,
    ref: string,
    known?: { has(key: string): boolean },
  ): { root: Root; id: string } | undefined {
    const has = (r: Root, id: string): boolean =>
      known?.has(`${r.name}/${id}`) === true || r.hasTask(id);
    const slash = ref.indexOf('/');
    if (slash > 0) {
      const root = this.roots.find((r) => r.name === ref.slice(0, slash));
      const id = ref.slice(slash + 1);
      return root && has(root, id) ? { root, id } : undefined;
    }
    if (has(from, ref)) return { root: from, id: ref };
    // Stores written before root-qualified refs hold a bare id for a task in another root.
    const others = this.roots.filter((r) => r !== from && has(r, ref));
    return others.length === 1 ? { root: others[0]!, id: ref } : undefined;
  }

  private agentFiles(): AgentFiles {
    if (!this.agentCache) {
      const each = this.roots.map((r) => readAgentFiles(r.dir));
      this.agentCache = {
        agents: each.flatMap((f) => f.agents),
        problems: each.flatMap((f) => f.problems),
        shadowed: each.flatMap((f) => f.shadowed ?? []),
      };
    }
    return this.agentCache;
  }

  /** Role files from every root; ones that do not parse are left out (see `agentProblems`). */
  agents(): AgentDef[] {
    return this.agentFiles().agents;
  }

  /** Role files `agents()` skipped because they do not parse, with the reason. */
  agentProblems(): AgentFileProblem[] {
    return this.agentFiles().problems;
  }

  /**
   * Creates (`create`) or updates the role file of `input.id` in the root named `opts.root`, or
   * in the root that holds it, or the default root. Secrets are refused like everywhere else.
   */
  saveRole(
    input: RoleInput,
    opts: { root?: string; create?: boolean; scope?: RoleScope } = {},
  ): AgentDef {
    this.requireActor();
    // Types and sizes first, so the secret scan below only sees checked text.
    const role = checkRole(input);
    const s = role.set;
    assertNoSecret(
      s.name as string | undefined,
      s.description as string | undefined,
      role.instructions,
      s.style as string | undefined,
      ...((s.files as string[] | undefined) ?? []),
    );
    const existing = this.agents().filter((a) => a.id === role.id);
    const rootOf = (file: string): Root | undefined =>
      this.roots.find((r) => inAgentsDir(r.dir, file));
    if (opts.create && existing.length > 0) {
      const name = rootOf(existing[0]!.file)?.name;
      throw new OpsError(`${role.id} already has a role file${name ? ` in ${name}` : ''}`, 2);
    }
    let root: Root;
    if (opts.root) {
      const r = this.roots.find((x) => x.name === opts.root);
      if (!r) throw new OpsError(`no root named '${opts.root}'`, 2);
      const elsewhere = existing.find((a) => rootOf(a.file) !== r);
      const here = existing.some((a) => rootOf(a.file) === r);
      if (!here && elsewhere) {
        const name = rootOf(elsewhere.file)?.name;
        throw new OpsError(
          `${role.id} has a role file${name ? ` in ${name}` : ''}; edit it there`,
          2,
        );
      }
      root = r;
    } else {
      root = (existing[0] && rootOf(existing[0].file)) ?? this.defaultRoot();
    }
    const def = writeAgent(root, role, { create: opts.create, scope: opts.scope });
    this.agentCache = undefined;
    return def;
  }

  agent(id: string): AgentDef | undefined {
    return this.agents().find((a) => a.id === id);
  }

  /**
   * Agent ids a run can start as: role files (`agents/*.md`) in any root, and the agents in the
   * user config's swarmupd section (`swarmupd.agents`). Empty when neither defines one; then no id is
   * checked, so a store without agent definitions keeps working.
   */
  knownAgents(): string[] {
    const daemon = daemonSection(this.user);
    const configured =
      daemon?.agents && typeof daemon.agents === 'object' ? Object.keys(daemon.agents) : [];
    const ids = [...this.agents().map((a) => a.id), ...configured.filter(isActorId)];
    return [...new Set(ids)].filter((id) => !isHuman(id)).sort();
  }

  /**
   * Why `id` reaches no agent, or null when it does: a human, a defined agent, or a wildcard that
   * matches one. Null for every id when no agent is defined (see `knownAgents`).
   */
  unreachable(id: string): string | null {
    if (isHuman(id)) return null;
    const known = this.knownAgents();
    if (known.length === 0 || known.includes(id)) return null;
    if (isWildcard(id)) {
      return known.some((a) => ownerMatches(id, a)) ? null : `${id} matches no configured agent`;
    }
    return `${id} is not a configured agent`;
  }

  /**
   * Agents swarmupd starts runs for on its own: `swarmupd.agents.<id>.wake: true` in the user config,
   * without a paused or proposed role file.
   */
  wakingAgents(): string[] {
    const daemon = daemonSection(this.user);
    const agents = daemon?.agents && typeof daemon.agents === 'object' ? daemon.agents : {};
    return Object.entries(agents as Record<string, { wake?: unknown } | null>)
      .filter(([id, c]) => isActorId(id) && !isHuman(id) && c?.wake === true)
      .filter(([id]) => !roleInactive(this.agent(id)))
      .map(([id]) => id)
      .sort();
  }

  /**
   * The agent of `role` that takes default routing (AO-0173): a waking agent when any agent wakes,
   * else a configured one, never a paused or proposed role, and not of `avoid`'s provider. The
   * first of `prefer` that qualifies wins, then the first by id. Undefined when none qualifies, so
   * a store without agent definitions keeps sending to the person.
   */
  private defaultAgent(role: string, avoid?: string, prefer: string[] = []): string | undefined {
    const waking = this.wakingAgents();
    const pool = (waking.length > 0 ? waking : this.knownAgents()).filter(
      (a) =>
        roleOf(a) === role &&
        !roleInactive(this.agent(a)) &&
        (!avoid || runtimeOf(a) !== runtimeOf(avoid)),
    );
    return prefer.find((p) => pool.includes(p)) ?? pool[0];
  }

  /**
   * The PM that triages findings and answers agents' asks (AO-0173): the chat agent when it is a
   * PM (`swarmupd.chat.agent`), else the first configured PM. Undefined without one; then findings
   * and asks go to the person, as before.
   */
  triagePm(): string | undefined {
    const chat = (daemonSection(this.user)?.chat as { agent?: unknown } | null | undefined)?.agent;
    return this.defaultAgent('pm', undefined, typeof chat === 'string' ? [chat] : []);
  }

  /**
   * The reviewer `swarmup review` picks when the author names none (AO-0173): a reviewer agent of
   * another provider than `author`, such as `codex:reviewer` for Claude work. Undefined without
   * one; then the review goes to the person, as before.
   */
  defaultReviewer(author: string): string | undefined {
    return this.defaultAgent('reviewer', author);
  }

  /**
   * Why `swarmup new` and `swarmup assign` refuse `id` as an owner, or null (AO-0140): it must be a person,
   * a configured agent, or a group (`*:engineer`, `claude:*`) that a waking agent answers to, so
   * the work wakes a run. When no agent wakes, a group needs a configured agent instead, since
   * agents then run by hand. Null for every id when no agent is defined (see `knownAgents`).
   */
  ownerRefusal(id: string): string | null {
    if (isHuman(id) || !isWildcard(id)) return this.unreachable(id);
    if (this.knownAgents().length === 0) return null;
    const waking = this.wakingAgents();
    if (waking.length === 0) {
      return this.knownAgents().some((a) => ownerMatches(id, a))
        ? null
        : `${id} matches no configured agent`;
    }
    const matching = waking.filter((a) => ownerMatches(id, a));
    if (matching.length === 0) return `${id} matches no waking agent`;
    // swarmupd starts `*:<role>` work only on the role's providers (`swarmupd.roles.<role>.providers`,
    // `overflow`); a provider group (`claude:*`) is not limited by them.
    if (!id.startsWith('*:') || matching.some((a) => takesGroupWork(a, this.groupProviders(a)))) {
      return null;
    }
    const role = roleOf(id);
    return `${id} matches no waking agent of the role's providers (swarmupd.roles.${role}.providers, overflow)`;
  }

  /**
   * Which providers take `*:<role>` work for the role of `agent`, from the user config's
   * `swarmupd.roles.<role>`: `providers` (default: every runtime swarmupd knows) and `overflow` (default
   * true). swarmupd passes the same from its parsed config (`roleLimits`).
   */
  groupProviders(agent: string): GroupProviders {
    const daemon = daemonSection(this.user);
    const roles = daemon?.roles && typeof daemon.roles === 'object' ? daemon.roles : {};
    const r = (roles as Record<string, { providers?: unknown; overflow?: unknown } | null>)[
      roleOf(agent)
    ];
    const listed =
      Array.isArray(r?.providers) && r.providers.every((p) => typeof p === 'string')
        ? (r.providers as string[])
        : undefined;
    const configured =
      daemon?.runtimes && typeof daemon.runtimes === 'object' ? Object.keys(daemon.runtimes) : [];
    // Before seeding, swarmupd fills in the default providers, as its `mergeRuntimes` does.
    const runtimes =
      daemon?.seeded !== undefined
        ? configured
        : [...new Set([...DEFAULT_PROVIDERS, ...configured])];
    return {
      providers: listed ?? runtimes,
      overflow: typeof r?.overflow === 'boolean' ? r.overflow : true,
    };
  }

  /**
   * Owners that take work, for a refusal: role groups `ownerRefusal` accepts, configured agents,
   * then the person. When agents wake, a group needs a waking agent that is one of the role's
   * providers; only when no agent wakes do configured agents stand in, as in `ownerRefusal`.
   */
  ownerSuggestions(root: Root = this.defaultRoot()): string {
    const waking = this.wakingAgents();
    const takers =
      waking.length > 0
        ? waking.filter((a) => takesGroupWork(a, this.groupProviders(a)))
        : this.knownAgents();
    const groups = [...new Set(takers.map(roleOf))].sort().map((r) => `*:${r}`);
    const human = root.config.human;
    const parts = [
      groups.length > 0 ? `a role group (${groups.join(', ')})` : '',
      `a configured agent (${this.knownAgents().join(', ')})`,
      human ? human : '',
    ].filter(Boolean);
    return `use ${parts.join(', or ')}`;
  }

  /**
   * Work no agent owns (AO-0140): `todo` or `blocked` tasks, or claims whose lease ran out, not
   * findings or ideas, whose
   * owner is empty or reaches no configured agent. Each names the role group `roleGroupFor` its
   * type and labels picks, and whether swarmupd may route it there: a waking agent answers to that
   * group, is one of the role's providers (`takesGroupWork`), is not the provider of the reviewer
   * a delegation or the plan item expects, may claim the task's type, and for a question the group is not the
   * asker's. These are the checks swarmupd's wake planner makes, so a
   * routed task has an agent that starts it. swarmupd passes the agents its config wakes and its
   * parsed role limits.
   */
  routes(
    waking = this.wakingAgents(),
    limits: (agent: string) => GroupProviders = (a) => this.groupProviders(a),
  ): Route[] {
    const out: Route[] = [];
    for (const v of this.views()) {
      const why = this.routeReason(v);
      if (!why) continue;
      const to = roleGroupFor(v.meta.type, v.meta.labels ?? []);
      const role = roleOf(to);
      const answering = waking.filter((a) => ownerMatches(to, a));
      const providers = answering.filter((a) => takesGroupWork(a, limits(a)));
      // A routing `assign` keeps the delegation, and swarmupd never wakes the provider of the
      // reviewer the task expects: the delegation's, else the plan item's.
      const avoid = v.delegation?.review ?? v.meta.review;
      const eligible =
        avoid && !isHuman(avoid)
          ? providers.filter((a) => runtimeOf(a) !== runtimeOf(avoid))
          : providers;
      let blocker: string | undefined;
      if (answering.length === 0) blocker = `no waking agent answers to ${to}`;
      else if (providers.length === 0) {
        blocker = `no waking agent of ${to} is one of its providers (swarmupd.roles.${role}.providers, overflow)`;
      } else if (eligible.length === 0) {
        blocker = `every waking provider of ${to} is the provider of the expected reviewer ${avoid}`;
      } else if (!eligible.some((a) => canClaimType(this.agent(a), v.meta.type, a))) {
        blocker = `no waking agent of ${to} may claim ${v.meta.type} work (can_claim)`;
      } else if (v.meta.type === QUESTION_TYPE && ownerMatches(to, v.meta.created_by)) {
        blocker = `${to} includes the asker ${v.meta.created_by}`;
      }
      out.push({
        view: v,
        to,
        why,
        reason: `${why}; swarmupd routes ${v.meta.type} work to ${to}`,
        ...(blocker && { blocker }),
      });
    }
    return out;
  }

  /** Why `v` needs an owner from swarmupd, or null; see `routes`. */
  private routeReason(v: TaskView): string | null {
    // A claim whose lease ran out holds nothing: its agent may be gone, so the task routes too.
    const staleClaim = (v.status === 'claimed' || v.status === 'in-progress') && v.stale;
    if (v.status !== 'todo' && v.status !== 'blocked' && !staleClaim) return null;
    if (NOT_WORK_TYPES.has(v.meta.type)) return null;
    if (!v.owner) return `${v.meta.id} has no owner`;
    if (isHuman(v.owner)) return null;
    // A plan task waits for the role its plan names (AO-0110): add the role file and it starts.
    if (v.meta.plan_item) return null;
    const why = this.unreachable(v.owner);
    return why ? `owner ${why}` : null;
  }

  /**
   * Gives an ownerless task the role group `to` as its owner, as an `assign` event with the reason
   * (AO-0140). For swarmupd only. Checked again under the task lock, so an owner set meanwhile stays.
   */
  route(ref: string, to: string, reason: string): ActResult {
    assertOwner(to);
    if (!this.actor || runtimeOf(this.actor) !== 'opsd') {
      throw new OpsError('only swarmupd routes tasks to a role group', 1);
    }
    return this.act(ref, (v) => {
      if (!this.routeReason(v)) {
        throw new OpsError(`${v.meta.id} needs no route: it is ${v.status}, owner ${v.owner}`);
      }
      const keepWait = v.status === 'blocked';
      return [{ type: 'assign', to, body: reason, ...(keepWait && { keep_wait: true }) }];
    });
  }

  /** One warning per id that reaches no agent; for mentions and addressees, which are not refused. */
  reachWarnings(ids: Array<string | null | undefined>): string[] {
    const out: string[] = [];
    for (const id of new Set(ids)) {
      const why = id ? this.unreachable(id) : null;
      if (why) out.push(`${why}: no run reads it`);
    }
    return out;
  }

  /**
   * Checks an id a write hands work to. An agent id nothing defines is refused (exit 1, with the
   * defined agents), since no run would ever pick the work up; `--force` passes it. A wildcard
   * that matches no agent, and any id when `refuse` is false, only adds a warning.
   */
  private checkTarget(ctx: ActCtx, id: string | null | undefined, what: string, refuse = true) {
    if (!id) return;
    const why = this.unreachable(id);
    if (!why) return;
    if (refuse && !isWildcard(id)) {
      ctx.needForce(`${what} ${why}; configured agents: ${this.knownAgents().join(', ')}`);
    }
    ctx.warnings.push(`${what} ${why}: no run picks it up`);
  }

  /**
   * Open tasks that wait on an id no configured agent answers to: a review requested from one, an
   * ask addressed to one, or work no live claim holds whose owner is one, including work still
   * blocked on other tasks, which nobody picks up once they close. Nothing wakes for them. `views`
   * are tasks the caller has just read (`snapshot()`), so they are not read again (AO-0278).
   */
  stranded(views?: TaskView[]): StrandedTask[] {
    if (this.knownAgents().length === 0) return [];
    const out: StrandedTask[] = [];
    const add = (view: TaskView, role: StrandedTask['role'], who: string | null): boolean => {
      const why = who ? this.unreachable(who) : null;
      if (who && why) out.push({ view, role, who, reason: `${role} ${why}` });
      return Boolean(why);
    };
    const scoped = views ? this.inScope(views) : this.views();
    for (const v of scoped) {
      if (v.archived || !OPEN_STATUSES.has(v.status)) continue;
      if (v.status === 'needs-review') {
        add(v, 'reviewer', v.reviewer);
        continue;
      }
      if (v.status === 'blocked' && v.blockedOn.length === 0 && add(v, 'addressee', v.waitingOn)) {
        continue;
      }
      const held = (v.status === 'claimed' || v.status === 'in-progress') && !v.stale;
      if (!held) add(v, 'owner', v.owner);
    }
    return out;
  }

  /**
   * Warnings for work sent to roles that cannot take it: an id whose role file is paused or
   * proposed, or a group (`*:writer`, `claude:*`) whose matching role files are all inactive.
   * Ids with no role file and humans get none.
   */
  inactiveNotes(...ids: Array<string | null | undefined>): string[] {
    const notes: string[] = [];
    for (const id of new Set(ids)) {
      if (!id || isHuman(id)) continue;
      if (id.startsWith('*:') || id.endsWith(':*')) {
        const matched = this.agents().filter((a) => ownerMatches(id, a.id));
        if (matched.length > 0 && matched.every((a) => a.status !== 'active')) {
          const list = matched.map((a) => `${a.id} ${a.status}`).join(', ');
          notes.push(`no active role matches ${id} (${list}); swarmupd starts no run for it`);
        }
        continue;
      }
      const why = roleInactive(this.agent(id));
      if (why) notes.push(`${why}; swarmupd starts no run for it until then`);
    }
    return notes;
  }

  /** `res` with the inactive-role warnings for `ids` added to its notes. */
  private noteInactive(res: ActResult, ...ids: Array<string | null | undefined>): ActResult {
    const notes = [...this.inactiveNotes(...ids), ...(res.notes ?? [])];
    return notes.length > 0 ? { ...res, notes } : res;
  }

  /** Tasks in every root, or the selected root, with cross-root dependencies applied. */
  views(opts: { archived?: boolean } = {}): TaskView[] {
    return this.inScope(this.allViews(opts));
  }

  /** The views of every root, or of the selected root. */
  private inScope(views: TaskView[]): TaskView[] {
    const roots = new Set(this.scopedRoots().map((r) => r.name));
    return views.filter((v) => roots.has(v.root));
  }

  /**
   * Every task in every root, unscoped, read once: pass it as `views` to several `inbox` and
   * `queue` calls, such as one per agent, instead of each reading every task again (AO-0171).
   */
  snapshot(): TaskView[] {
    return this.allViews();
  }

  /** Every task in every root, for callers such as activity and inbox that are not root-scoped. */
  private allViews(opts: { archived?: boolean } = {}): TaskView[] {
    const live = this.roots.map((root) => ({ root, states: root.states() }));
    const all = live.flatMap(({ root, states }) =>
      states.map((s) => ({ root, s, archived: false })),
    );
    // The plan rules look up a milestone's children and a plan task's milestone in its own root.
    const plans = new Map(
      live.map(
        ({ root, states }) => [root.name, planLookup(states, () => root.archivedStates())] as const,
      ),
    );
    if (opts.archived) {
      for (const r of this.roots) {
        for (const s of r.archivedStates()) all.push({ root: r, s, archived: true });
      }
    }
    // Keyed by root name and id: two roots can both hold T-0001.
    const status = new Map(all.map(({ root, s }) => [`${root.name}/${s.meta.id}`, s.status]));
    const nowMs = this.now();
    const merges = this.mergeRoots();
    return all.map(({ root, s, archived }) => {
      const statusOf = (ref: string): Status | undefined => {
        const dep = this.depTarget(root, ref, status);
        if (!dep) return undefined;
        return status.get(`${dep.root.name}/${dep.id}`) ?? dep.root.foldTask(dep.id).status;
      };
      const mergePending = (ref: string): boolean => {
        const dep = this.depTarget(root, ref, status);
        return !!dep && merges.has(dep.root.name) && dep.root.foldTask(dep.id).awaitsMerge;
      };
      const v = derive(s, root.name, nowMs, statusOf, mergePending, plans.get(root.name));
      if (archived) v.archived = true;
      return v;
    });
  }

  /** The open tasks that wait on a task, directly and at any depth (AO-0066). */
  blocks(ref: string): BlockedSet {
    const { root, id } = this.resolve(ref);
    return blockedSet(this.waitersIndex(this.allViews()), `${root.name}/${id}`, this.keyRef());
  }

  /** Writes a `root/id` key as inbox refs do: bare id unless several roots are visible. */
  private keyRef(): (key: string) => string {
    if (this.roots.length > 1) return (key) => key;
    return (key) => key.slice(key.indexOf('/') + 1);
  }

  /**
   * For each task, keyed `root/id`, the open tasks that wait on it directly: tasks blocked on
   * it (`--on` or `blocked_by`) and its open children. A task whose dependencies all closed waits
   * on none of them any more.
   */
  private waitersIndex(views: TaskView[]): Map<string, string[]> {
    const out = new Map<string, string[]>();
    const rootOf = new Map(this.roots.map((r) => [r.name, r] as const));
    const known = new Set(views.map((v) => `${v.root}/${v.meta.id}`));
    const add = (target: { root: Root; id: string } | undefined, waiter: string): void => {
      if (!target) return;
      const key = `${target.root.name}/${target.id}`;
      if (key === waiter) return;
      const list = out.get(key);
      if (!list) out.set(key, [waiter]);
      else if (!list.includes(waiter)) list.push(waiter);
    };
    for (const v of views) {
      if (v.archived || !OPEN_STATUSES.has(v.status)) continue;
      const root = rootOf.get(v.root);
      if (!root) continue;
      const key = `${v.root}/${v.meta.id}`;
      if (v.status === 'blocked' && !v.unblocked) {
        for (const d of v.blockedOn) add(this.depTarget(root, d, known), key);
      }
      if (v.meta.parent) add(this.depTarget(root, v.meta.parent, known), key);
    }
    return out;
  }

  /**
   * The closed tasks that a blocked task still waits on because swarmupd has not merged their
   * approved work yet, as `root/id` (AO-0228).
   */
  mergeWaited(): string[] {
    const out = new Set<string>();
    for (const v of this.allViews()) {
      if (!v.mergeWait) continue;
      const root = this.roots.find((r) => r.name === v.root);
      if (!root) continue;
      for (const d of v.mergeWait) {
        const dep = this.depTarget(root, d);
        if (dep) out.add(`${dep.root.name}/${dep.id}`);
      }
    }
    return [...out];
  }

  /** One task with a fresh fold (no cache). */
  view(ref: string): TaskView {
    const { root, id } = this.resolve(ref);
    return this.freshView(root, id);
  }

  /** The project a task names, or undefined without a task or a project. */
  private projectOfTask(ref: string | undefined): string | undefined {
    if (!ref) return undefined;
    const { root, id } = this.resolve(ref);
    return root.namedProject(id);
  }

  private freshView(root: Root, id: string): TaskView {
    const state = root.foldTask(id);
    const deps = state.blockedOn;
    const statusOf = (ref: string): Status | undefined => {
      const dep = this.depTarget(root, ref);
      return dep && dep.root.foldTask(dep.id).status;
    };
    const known = new Map(deps.map((d) => [d, statusOf(d)] as const));
    const merges = this.mergeRoots();
    const mergePending = (ref: string): boolean => {
      const dep = this.depTarget(root, ref);
      return !!dep && merges.has(dep.root.name) && dep.root.foldTask(dep.id).awaitsMerge;
    };
    // Read only for a milestone that waits on its plan, or a plan task.
    const kids = (list: readonly TaskState[], parent: string): PlanChild[] =>
      list.filter((s) => s.meta.parent === parent).map(planChild);
    const plans: PlanLookup = {
      children: (parent) => kids(root.states(), parent),
      archivedChildren: (parent) => kids(root.archivedStates(), parent),
      planOf: (milestone) => (root.hasTask(milestone) ? root.foldTask(milestone).plan : null),
    };
    const v = derive(state, root.name, this.now(), (d) => known.get(d), mergePending, plans);
    if (root.isArchived(id)) v.archived = true;
    return v;
  }

  showEvents(ref: string): { meta: TaskMeta; body: string; events: OpsEvent[] } {
    const { root, id } = this.resolve(ref);
    const { meta, body } = root.readTask(id);
    return { meta, body, events: root.readEvents(id) };
  }

  list(filter: ListFilter = {}): TaskView[] {
    return this.views({ archived: filter.all })
      .filter((v) => filter.all || filter.status || OPEN_STATUSES.has(v.status))
      .filter((v) => !filter.status || filter.status.includes(v.status))
      .filter(
        (v) => !filter.owner || ownerMatches(v.owner, filter.owner) || v.owner === filter.owner,
      )
      .filter((v) => !filter.project || v.meta.project === this.projectIn(v.root, filter.project))
      .filter((v) => !filter.type || v.meta.type === filter.type)
      .sort(byQueueOrder);
  }

  /** `name` as a task in root `rootName` reads it, old names mapped, so a filter finds both. */
  private projectIn(rootName: string, name: string): string {
    return this.roots.find((r) => r.name === rootName)?.projectName(name) ?? name;
  }

  /** Tasks the actor may claim now, best first: priority, then age. */
  queue(actor = this.requireActor(), opts: { views?: TaskView[] } = {}): TaskView[] {
    const agent = this.agent(actor);
    if (agent && agent.status !== 'active') return [];
    const roots = new Set(this.scopedRoots().map((r) => r.name));
    const views = opts.views
      ? opts.views.filter((v) => roots.has(v.root) && !v.archived)
      : this.views();
    return (
      views
        .filter(isClaimable)
        // Ideas and findings are not work until someone changes the type. An idea can still be
        // claimed by id; a finding needs --force to claim or start (requireTriaged).
        .filter((v) => !NOT_WORK_TYPES.has(v.meta.type))
        // A question waits for the agent it names, never the asker. Writes refuse both cases;
        // this guards questions filed before that check or merged in by sync.
        .filter(
          (v) => v.meta.type !== QUESTION_TYPE || (v.owner !== null && v.meta.created_by !== actor),
        )
        .filter((v) =>
          v.owner
            ? ownerMatches(v.owner, actor)
            : canClaimType(agent, v.meta.type, actor) && !isHuman(actor),
        )
        // A milestone reaches only roles that list it in can_claim, even when it names its owner.
        .filter(
          (v) =>
            v.meta.type !== MILESTONE_TYPE ||
            isHuman(actor) ||
            canClaimType(agent, v.meta.type, actor),
        )
        .sort(byQueueOrder)
    );
  }

  next(actor?: string): TaskView | undefined {
    return this.queue(actor)[0];
  }

  newTask(input: NewTaskInput, root: Root = this.defaultRoot()): TaskMeta {
    const actor = this.requireActor();
    const title = input.title.trim();
    if (!title) throw new OpsError('a task needs a title', 2);
    const doneWhen = doneWhenOf(input);
    assertNoSecret(title, input.body, ...criteriaTexts(doneWhen));
    if (input.type === MILESTONE_TYPE) assertMilestoneCheck(doneWhen);
    if (input.owner) assertOwner(input.owner);
    if (input.type === QUESTION_TYPE) assertQuestionTo(input.owner, actor, actor);
    // A publish task belongs to a person (W8): the root's human when none is named.
    let owner = input.owner;
    let ownerForced = false;
    if (input.type === PUBLISH_TYPE) {
      owner ??= root.config.human;
      if (owner && !isHuman(owner)) {
        if (!this.force) {
          throw new OpsError(
            `${owner} cannot own a publish task: only a person publishes; name a human:<name> owner (use --force to override)`,
          );
        }
        ownerForced = true;
      }
    }
    const why = owner ? this.ownerRefusal(owner) : null;
    if (why && !this.force) {
      throw new OpsError(
        `owner ${why}, so no run picks it up; ${this.ownerSuggestions(root)} (use --force to override)`,
      );
    }
    if (input.priority && !PRIORITIES.includes(input.priority)) {
      throw new OpsError(`bad priority '${input.priority}': use p0, p1, p2 or p3`, 2);
    }
    const parent = input.parent ? this.resolve(input.parent).id : undefined;
    const blocked = input.blockedBy?.map((d) => this.depRef(root, d));
    // A subtask belongs to its parent's project, so swarmupd counts both against one project. An old
    // project name is stored as the name it maps to.
    const given = input.project?.trim();
    const project = given ? root.projectName(given) : this.projectOfTask(input.parent);
    // A New task draft may have uploaded its images before the user picked another project.
    // Keep the relative links valid on a machine that loads only the task's final root.
    this.copyAttachmentsTo(root, input.body ?? '');
    return root.createTask(
      {
        title,
        type: input.type ?? 'task',
        priority: input.priority ?? 'p2',
        owner,
        project,
        parent,
        labels: input.labels && input.labels.length > 0 ? input.labels : undefined,
        blocked_by: blocked && blocked.length > 0 ? blocked : undefined,
        done_when: doneWhen,
        plan_item: input.planItem,
        review: input.review ? assertActor(input.review, 'reviewer') : undefined,
        ...(ownerForced ? { owner_forced: true } : {}),
        ...(input.workflow ? { workflow: input.workflow } : {}),
        ...(input.workflow && input.defsHash ? { defs_hash: input.defsHash } : {}),
        created_by: actor,
        created_at: new Date(this.now()).toISOString(),
      },
      input.body ?? '',
      this.user.id_block ?? 0,
    );
  }

  /**
   * Creates a task the way `swarmup new` and the HTTP API do: new work needs the human's approval
   * (AO-0107). A human or the orchestrator creates tasks directly. An agent creates a task only as
   * a subtask of an approved open task (a breakdown inherits the approval); anything else becomes
   * a finding, a proposal that waits for triage like any other.
   */
  addTask(
    input: NewTaskInput,
    root?: Root,
  ): { meta: TaskMeta; proposed?: string; notes?: string[] } {
    const actor = this.requireActor();
    const type = input.type ?? 'task';
    // A kind of work in swarm.yaml gives a task filed without criteria its default ones (W5).
    const kind = noCriteria(input.doneWhen)
      ? this.workType(type, input.labels ?? [], root)
      : undefined;
    if (kind?.done_when?.length) input = { ...input, doneWhen: kind.done_when };
    const fits =
      kind?.workflow && type !== MILESTONE_TYPE
        ? [`this kind of work has a workflow: swarmup workflow start ${kind.workflow}`]
        : [];
    const res = this.addTaskAs(input, type, actor, root);
    return fits.length > 0 ? { ...res, notes: [...(res.notes ?? []), ...fits] } : res;
  }

  /**
   * The first kind of work in the root's `swarm.yaml` (`work_types`) that a task of `type` with
   * `labels` is, or undefined (W5). An entry matches when its `types` name the type (or it has
   * none) and the task carries one of its `labels` (or it has none); an entry with neither
   * matches nothing.
   */
  workType(
    type: string,
    labels: readonly string[],
    root: Root = this.defaultRoot(),
  ): SwarmWorkType | undefined {
    const kinds = loadDefinitions(root.dir).swarm?.work_types ?? [];
    return kinds.find(
      (w) =>
        (w.types?.length || w.labels?.length) &&
        (!w.types?.length || w.types.includes(type)) &&
        (!w.labels?.length || labels.some((l) => w.labels!.includes(l))),
    );
  }

  private addTaskAs(
    input: NewTaskInput,
    type: string,
    actor: string,
    root?: Root,
  ): { meta: TaskMeta; proposed?: string; notes?: string[] } {
    // Work filed as itself: the checkable-criteria rule first, so a refusal writes nothing. A
    // proposal becomes a finding, which the rule leaves alone.
    const direct = (): { meta: TaskMeta; notes?: string[] } => {
      const notes = checkableNotes(input, type, root ?? this.defaultRoot());
      const meta = this.newTask(input, root);
      return notes.length > 0 ? { meta, notes } : { meta };
    };
    if (privileged(actor)) return direct();
    // A question (AO-0063) asks another agent and creates no work, so it needs no approval.
    if (NOT_WORK_TYPES.has(type) || type === QUESTION_TYPE) return direct();
    const why = input.parent
      ? this.unapprovedReason(input.parent)
      : 'it has no --parent; new work needs the PM or a person to accept it';
    if (!why) return direct();
    const body = [
      input.body?.trim(),
      `Proposed by ${actor} as a ${type}${input.parent ? ` under ${input.parent}` : ''}.`,
    ]
      .filter(Boolean)
      .join('\n\n');
    return { meta: this.newTask({ ...input, type: 'finding', body }, root), proposed: why };
  }

  /**
   * Why a task does not carry the human's approval, or undefined when it does. A task is approved
   * when it is open, is work (not a finding or idea), and a human or the orchestrator created it,
   * accepted it (retype), assigned, delegated or reopened it, or it is a subtask of
   * an approved task.
   */
  private unapprovedReason(ref: string): string | undefined {
    const seen = new Set<string>();
    let cur: string | undefined = ref;
    let first = true;
    while (cur) {
      const { root, id } = this.resolve(cur);
      const key = `${root.name}/${id}`;
      if (seen.has(key)) break;
      seen.add(key);
      const v = this.freshView(root, id);
      if (first) {
        if (!OPEN_STATUSES.has(v.status)) return `parent ${id} is ${v.status}`;
        if (NOT_WORK_TYPES.has(v.meta.type)) {
          return `parent ${id} is a ${v.meta.type} that waits for triage`;
        }
        first = false;
      }
      const meta = root.readTask(id).meta;
      if (privileged(meta.created_by)) return undefined;
      const events = root.readEvents(id);
      if (events.some((e) => APPROVING_EVENTS.has(e.type) && triager(e.actor))) return undefined;
      cur = meta.parent ? `${root.name}/${meta.parent}` : undefined;
    }
    return `parent ${ref} was not created or accepted by a person or the PM`;
  }

  // ---- State changes ---------------------------------------------------------------------------

  /** {@link act} for a command that takes `--decision`: the first event carries the mark. */
  private markAct(
    ref: string,
    mark: MarkInput | undefined,
    plan: (v: TaskView, ctx: ActCtx) => PlannedEvent[],
  ): ActResult {
    return this.act(ref, plan, mark ? { mark } : {});
  }

  private act(
    ref: string,
    plan: (v: TaskView, ctx: ActCtx) => PlannedEvent[],
    opts: { helperOk?: boolean; mark?: MarkInput } = {},
  ): ActResult {
    const actor = this.requireActor();
    const mark = opts.mark;
    // Who may mark and what a mark may say come before any check of the task, so a refused mark
    // writes neither the record nor the event.
    if (mark) {
      this.assertMarker();
      decisionLine(mark.text, 'the message holds the discussion');
    }
    // A helper run reports through comments; the run that started it owns the task's state.
    if (this.helper && !opts.helperOk) {
      throw new OpsError(
        'a helper run cannot change task state: use swarmup comment, or report to the run that started you',
      );
    }
    const { root, id } = this.resolve(ref);
    const warnings: string[] = [];
    const res = root.lock(`task-${id}`, (): ActResult => {
      const v = this.freshView(root, id);
      const ctx = new ActCtx(
        warnings,
        actor,
        this.force,
        v,
        root.config.human,
        holds(root, v, actor, this.run),
      );
      const planned = plan(v, ctx);
      for (const e of planned) assertNoSecret(e.body, e.recommend);
      // A mark: the record is written first, with the id its event gets as the source, then the
      // event, which carries the record's id. If the event write fails, the record is left
      // without its source and `swarmup doctor` reports it.
      let record: RecordResult | undefined;
      let markedId: string | undefined;
      let markedMs: number | undefined;
      if (mark && planned.length > 0) {
        markedMs = this.now();
        markedId = root.nextEventId(id, markedMs);
        record = this.writeRecord(
          {
            text: mark.text,
            scope: mark.scope,
            supersedes: mark.supersedes,
            narrows: mark.narrows,
          },
          { root, task: id, event: markedId, at: new Date(markedMs).toISOString() },
        );
        warnings.push(...record.warnings);
      }
      const written = planned.map((e, i) => {
        const marked = i === 0 && record !== undefined;
        const nowMs = marked ? markedMs! : this.now();
        return root.appendEvent(
          id,
          {
            ...e,
            ...(marked ? { decision: record!.meta.id } : {}),
            actor,
            at: new Date(nowMs).toISOString(),
            forced: ctx.forced || undefined,
          },
          nowMs,
          marked ? markedId : undefined,
        );
      });
      for (const e of written) {
        if (e.type === 'claim' && e.token) root.rememberClaim(id, e.token, this.run ?? undefined);
      }
      return {
        view: this.freshView(root, id),
        events: written,
        ...(record ? { decision: record.meta } : {}),
      };
    });
    const out = this.confirm(root, id, res);
    return warnings.length > 0 ? { ...out, warnings } : out;
  }

  /**
   * Under `coordinated` sync, pushes claims, handoffs, verdicts and asks at once, so other machines
   * see them within seconds and a claim race is settled now. The claim pushed first wins; a loser
   * gets an error and its claim, start and release events change nothing. When the sync fails
   * (offline, say), the write stands locally and the next sync sends it. With `queueConfirm` set,
   * the sync is queued instead and the write returns at once.
   */
  private confirm<T extends ActResult>(root: Root, id: string, res: T, always = false): T {
    if (root.config.sync.policy !== 'coordinated') return res;
    if (!always && !res.events.some((e) => IMMEDIATE_SYNC.has(e.type))) return res;
    // A mirrored task syncs with its other copy too, so the claim settles in both places.
    const partners = mirrorPartners(root, this.roots, this.user);
    if (this.queueConfirm) {
      this.queueConfirm(partners);
      return res;
    }
    let sync: SyncResult;
    try {
      const results = syncAll(partners, this.user, {
        pull: true,
        push: true,
        // Every registered root, so one that shares the repo with a root outside `partners`
        // still pushes the commits of both (AO-0371).
        siblings: this.roots.map((r) => r.dir),
        now: this.now(),
      });
      sync = {
        committed: 0,
        pulled: results.some((r) => r.result.pulled),
        pushed: results.some((r) => r.result.pushed),
        reordered: 0,
        lost: results.flatMap((r) => r.result.lost),
        notes: results.flatMap((r) => r.result.notes),
      };
    } catch (err) {
      const why = (err as Error).message.split('\n')[0];
      return { ...res, notes: [`not synced yet: ${why}; the next sync sends it`] };
    }
    const lost = sync.lost.find(
      (l) => l.root === root.name && l.task === id && l.actor === this.actor,
    );
    if (lost) {
      throw new OpsError(
        `lost the claim on ${id} to ${lost.winner ?? 'a claim pushed first'}; pick other work`,
      );
    }
    // Event ids in res.events can be stale when the sync renamed them; the view is current.
    const notes = sync.notes.length > 0 ? sync.notes : undefined;
    return { ...res, view: this.freshView(root, id), notes };
  }

  /**
   * Whether the acting id holds the task's claim, made from this clone. With `anyRun`, whichever
   * run the claim is bound to: for swarmupd, before it binds the claim to the run it launches.
   */
  holdsClaim(ref: string, opts: { anyRun?: boolean } = {}): boolean {
    const actor = this.requireActor();
    const { root, id } = this.resolve(ref);
    return holds(root, this.freshView(root, id), actor, this.run, opts.anyRun);
  }

  /**
   * Binds this clone's claim on the task to this workspace's run, so only that run may act on
   * it. For the supervisor, when it launches a run on a claim this clone already holds; it checks
   * first that no live run owns the claim.
   */
  bindClaim(ref: string): void {
    const actor = this.requireActor();
    if (!this.run) throw new OpsError('bindClaim needs a run', 2);
    const run = this.run;
    const { root, id } = this.resolve(ref);
    root.lock(`task-${id}`, () => {
      const v = this.freshView(root, id);
      const rec = root.claimRecord(id);
      if (v.claimedBy !== actor || !v.claimToken || rec.token !== v.claimToken) {
        throw new OpsError(`${id} is not held by ${actor} in this clone`);
      }
      root.rememberClaim(id, v.claimToken, run);
    });
  }

  private lease(root: Root, kind: 'claim' | 'work'): string {
    const min =
      kind === 'claim' ? root.config.leases.claim_minutes : root.config.leases.work_minutes;
    return new Date(this.now() + min * 60_000).toISOString();
  }

  /**
   * A finding waits for a person to triage it (AO-0095): claiming or starting one needs --force,
   * including a start under a claim that already exists.
   */
  private requireTriaged(v: TaskView, ctx: ActCtx): void {
    if (v.meta.type === 'finding') {
      ctx.needForce(`${v.meta.id} is a finding that waits for triage; accept it as a task first`);
    }
  }

  private claimEvents(
    v: TaskView,
    ctx: ActCtx,
    root: Root,
  ): Array<Omit<OpsEvent, 'id' | 'actor' | 'at'>> {
    refusePlanHold(v);
    if (!isClaimable(v)) {
      const who = v.claimedBy ? ` by ${v.claimedBy}` : '';
      throw new OpsError(`${v.meta.id} is ${v.status}${who}; not claimable`);
    }
    const agent = this.agent(ctx.actor);
    const eligible = v.owner
      ? ownerMatches(v.owner, ctx.actor)
      : canClaimType(agent, v.meta.type, ctx.actor) && !isHuman(ctx.actor);
    if (!eligible) ctx.needPrivilege(`${v.meta.id} is owned by ${v.owner ?? 'nobody'}`);
    refuseAgentPublisher(v, ctx, ctx.actor, 'claim');
    const rule = this.planTask(root, v);
    if (rule) this.planReviewerCheck(ctx, rule, ctx.actor);
    this.requireTriaged(v, ctx);
    const out: Array<Omit<OpsEvent, 'id' | 'actor' | 'at'>> = [];
    if (v.unblocked) {
      // A milestone that waited on its plan has no dependency list: its plan tasks closed.
      const body = v.waitsOnPlan
        ? 'Plan tasks closed'
        : `Dependencies done: ${v.blockedOn.join(', ')}`;
      out.push({ type: 'unblock', body });
    }
    out.push({
      type: 'claim',
      token: randomBytes(6).toString('hex'),
      lease_until: this.lease(root, 'claim'),
      body: '',
    });
    return out;
  }

  claim(ref: string): ActResult {
    const { root } = this.resolve(ref);
    const res = this.act(ref, (v, ctx) => this.claimEvents(v, ctx, root));
    if (res.view.claimedBy !== this.actor) {
      throw new OpsError(
        `lost the claim on ${res.view.meta.id} to ${res.view.claimedBy ?? 'another run'}`,
      );
    }
    return res;
  }

  start(ref: string, plan = ''): ActResult {
    const { root } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      this.requireTriaged(v, ctx);
      const out = [];
      let holder = v.claimToken ?? undefined;
      if (!ctx.holds) refusePlanHold(v);
      if (isClaimable(v) && !ctx.holds) {
        out.push(...this.claimEvents(v, ctx, root));
        holder = out.find((e) => e.type === 'claim')?.token;
      } else if (!ctx.holds) ctx.needHolder();
      else if (v.status !== 'claimed' && v.status !== 'in-progress') ctx.wrongState('start');
      out.push({ type: 'start', lease_until: this.lease(root, 'work'), holder, body: plan });
      return out;
    });
  }

  progress(ref: string, message: string): ActResult {
    const { root } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      ctx.requireStatus(['claimed', 'in-progress'], 'report progress on');
      if (!ctx.holds) ctx.needHolder();
      return [
        {
          type: 'progress',
          lease_until: this.lease(root, 'work'),
          holder: v.claimToken ?? undefined,
          body: message,
        },
      ];
    });
  }

  /** Extends the holder's lease without a note; the supervisor calls it while a run lives. */
  renew(ref: string, run?: string): ActResult {
    const { root } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      ctx.requireStatus(['claimed', 'in-progress'], 'renew');
      if (!ctx.holds) ctx.needHolder();
      const kind = v.status === 'claimed' ? 'claim' : 'work';
      return [
        {
          type: 'renew',
          run,
          lease_until: this.lease(root, kind),
          holder: v.claimToken ?? undefined,
          body: '',
        },
      ];
    });
  }

  /** Records a supervisor run starting or ending on a task. History only; no state change. */
  recordRun(
    ref: string,
    type: 'run-start' | 'run-end',
    fields: Pick<
      OpsEvent,
      | 'run'
      | 'exit'
      | 'reason'
      | 'minutes'
      | 'tokens'
      | 'session'
      | 'defs'
      | 'variant'
      | 'experiment'
      | 'defs_ref'
    >,
    message = '',
  ): ActResult {
    return this.act(ref, () => [{ type, ...fields, body: message }]);
  }

  /**
   * Writes a new goal brief on a milestone or parent task: outcome, done, next, open questions,
   * decisions in force. The newest brief wins. Anyone who may comment may write one, in any
   * status; it changes no state.
   */
  brief(ref: string, body: string): ActResult {
    if (!body.trim()) throw new OpsError('a brief needs text', 2);
    return this.act(ref, () => [{ type: BRIEF_TYPE, body: body.trim() }]);
  }

  /** The task's current brief: its newest `brief` event, or null. */
  briefOf(ref: string): Brief | null {
    return foldBrief(this.showEvents(ref).events);
  }

  /** Records that swarmupd merged the task's approved work into a base branch. History only. */
  recordMerge(
    ref: string,
    fields: Required<Pick<OpsEvent, 'commit' | 'into'>> & Pick<OpsEvent, 'branch' | 'criteria'>,
    message = '',
  ): ActResult {
    const freed = this.freedByMerge(ref);
    return this.act(ref, () => [{ type: 'merge', ...fields, ...freed, body: message }]);
  }

  /**
   * Notes that swarmupd has nothing to merge for an approved task, which ends the wait of the
   * tasks blocked on it (AO-0228). It counts only when swarmupd (`opsd:merge`) writes it.
   */
  noMerge(ref: string, message: string): ActResult {
    const freed = this.freedByMerge(ref);
    return this.act(ref, () => [{ type: 'comment', no_merge: true, ...freed, body: message }]);
  }

  /**
   * Sends approved work back to whoever does it when merging it failed: a `changes` verdict on
   * a task the last verdict closed, so it is reopened, lands in their inbox and resumes first.
   */
  sendBack(ref: string, message: string, to?: string, criteria?: CriteriaResults): ActResult {
    if (to) assertActor(to, 'addressee');
    return this.act(ref, (v, ctx) => {
      if (v.status !== 'done') ctx.wrongState('send back');
      return [
        {
          type: 'verdict',
          verdict: 'changes',
          to: to ?? v.owner ?? undefined,
          body: message,
          ...(criteria && Object.keys(criteria).length > 0 ? { criteria } : {}),
        },
      ];
    });
  }

  /** The task's current criteria, ids settled: `task.md`, or the latest `criteria` event. */
  criteria(ref: string): Criterion[] {
    return this.view(ref).criteria ?? [];
  }

  /**
   * Replaces the task's criteria with a `criteria` event: `task.md` is written once, so the
   * latest event's list is the current one. With `add`, `entries` go after the current list. The
   * task's creator, a person, the orchestrator or a PM on a task nobody holds may change them;
   * anyone else needs --force. A milestone keeps exactly one.
   */
  setCriteria(
    ref: string,
    entries: unknown[],
    opts: { add?: boolean; message?: string } = {},
  ): ActResult {
    const { root, id } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      ctx.requireOpen('change the criteria of');
      if (ctx.actor !== v.meta.created_by) {
        ctx.needTriager(
          `only ${v.meta.created_by} (who filed ${v.meta.id}), a person, the orchestrator or ` +
            'the PM changes its criteria',
        );
      }
      const base = opts.add ? (currentDoneWhen(v.meta, root.readEvents(id)) ?? []) : [];
      const next = parseDoneWhen([...base, ...entries]);
      if (!next) throw new OpsError('a criteria change needs at least one criterion', 2);
      assertNoSecret(...criteriaTexts(next));
      if (v.meta.type === MILESTONE_TYPE) assertMilestoneCheck(next);
      return [{ type: 'criteria', done_when: next, body: opts.message ?? '' }];
    });
  }

  /**
   * Records the results of a check run (`swarmup criteria check`) as a `criteria-check` event:
   * history, which `show` reads as each criterion's last result. `by` is `judge` for the results
   * of an LLM judge (`swarmup criteria judge`). Refuses an unknown id.
   */
  recordCriteriaCheck(ref: string, results: CriteriaResults, message = '', by?: string): ActResult {
    return this.act(
      ref,
      (v) => {
        checkResultIds(v.criteria ?? [], results);
        return [
          { type: 'criteria-check', criteria: results, body: message, ...(by ? { by } : {}) },
        ];
      },
      { helperOk: true },
    );
  }

  checkpoint(ref: string, summary: string, next?: string): ActResult {
    const { root } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      if (!ctx.holds) ctx.needOwnerOrHolder({ notes: true });
      // An owner who does not hold the claim (say, on a clone whose claim lost) records the
      // checkpoint without renewing the standing claim. A session beside a run on this PC
      // reads the run's own token from the clone's claim record, so that token names no claim
      // of the session either.
      const mine = root.myClaim(v.meta.id);
      const notHolder = mine && mine !== v.claimToken ? mine : NO_CLAIM;
      return [
        {
          type: 'checkpoint',
          next,
          lease_until: this.lease(root, 'work'),
          holder: ctx.holds ? (v.claimToken ?? undefined) : notHolder,
          body: summary,
        },
      ];
    });
  }

  release(ref: string, message = ''): ActResult {
    return this.act(ref, (v, ctx) => {
      ctx.requireStatus(['claimed', 'in-progress'], 'release');
      if (!ctx.holds) ctx.needHolder();
      return [{ type: 'release', holder: v.claimToken ?? undefined, body: message }];
    });
  }

  handoff(ref: string, to: string, message: string): ActResult {
    assertOwner(to);
    const { root } = this.resolve(ref);
    const res = this.act(ref, (v, ctx) => {
      ctx.requireOpen('hand off');
      // swarmupd hands unclaimed work of a signed-out provider to another provider (AO-0154).
      const byOpsd = !!this.actor && runtimeOf(this.actor) === 'opsd';
      if (!(byOpsd && !v.claimedBy)) ctx.needOwnerOrHolder();
      if (v.meta.type === QUESTION_TYPE) assertQuestionTo(to, v.meta.created_by, ctx.actor);
      refuseAgentPublisher(v, ctx, to, 'own');
      this.checkTarget(ctx, to, 'new owner');
      const rule = this.planTask(root, v);
      const on = rule ? this.planOwnerChange(v, ctx, rule, to) : null;
      return [{ type: 'handoff', to, body: message, ...(on && on.length > 0 ? { on } : {}) }];
    });
    return this.noteInactive(res, to);
  }

  assign(ref: string, to: string, message = ''): ActResult {
    assertOwner(to);
    const res = this.act(ref, (v, ctx) => {
      ctx.requireOpen('assign');
      ctx.needOwnerHolderOrRouter();
      if (v.meta.type === QUESTION_TYPE) assertQuestionTo(to, v.meta.created_by, ctx.actor);
      refuseAgentPublisher(v, ctx, to, 'own');
      const why = this.ownerRefusal(to);
      if (why) {
        const root = this.roots.find((r) => r.name === v.root);
        ctx.needForce(`owner ${why}, so no run picks it up; ${this.ownerSuggestions(root)}`);
        ctx.warnings.push(`owner ${why}: no run picks it up`);
      }
      // A blocked task keeps its open question (or wait on other tasks) under the new owner;
      // `answer` or `unblock` drop it on purpose (AO-0115). Handoff still clears the wait.
      const keepWait = v.status === 'blocked';
      // A plan task keeps its planned waits and any extra ones in `on` (AO-0110).
      const from = this.roots.find((r) => r.name === v.root);
      const rule = from ? this.planTask(from, v) : null;
      const on = rule ? this.planOwnerChange(v, ctx, rule, to) : null;
      if (on) return [{ type: 'assign', to, body: message, ...(on.length > 0 ? { on } : {}) }];
      return [{ type: 'assign', to, body: message, ...(keepWait && { keep_wait: true }) }];
    });
    return this.noteInactive(
      isHuman(to) ? withNotes(res, messageNotes(message, { onTask: true })) : res,
      to,
    );
  }

  /**
   * Sends the work for review. A request that names the same commit as the `changes` verdicts
   * before it, with no new commit since, goes to the person with those verdicts quoted instead of
   * to an agent reviewer, who would only repeat them (AO-0159); `--force` keeps the agent.
   *
   * Without `to`, the review goes to an agent reviewer of another provider than the author
   * (AO-0173), or to the person when `human` is set or the task's type or labels name a category
   * only the person reviews (`HUMAN_REVIEW_LABELS`), or when no such reviewer is configured. A
   * reviewer named by a delegation, else by the task's plan item (`review` in `task.md`), comes
   * after those human routes and before the default reviewer.
   */
  review(
    ref: string,
    message: string,
    to?: string,
    recommend?: string,
    opts: { human?: boolean; source?: ReviewSourceFields } = {},
  ): ActResult {
    const rec = recommendText(recommend);
    const source = reviewSourceFields(opts.source);
    const { root, id } = this.resolve(ref);
    let sentTo: string | null | undefined;
    let routed: string | undefined;
    let evidence: string[] = [];
    const res = this.act(ref, (v, ctx) => {
      ctx.requireStatus(['claimed', 'in-progress'], 'send for review');
      refuseAgentGate(v, ctx, this.run, 'send for review');
      evidence = evidenceNotes(
        message,
        v.criteria?.map((c) => criterionWhat(c)),
        { commands: expectsCommands(v), artifacts: source.artifacts?.length ?? 0 },
      );
      ctx.needOwnerOrHolder();
      // The author is whoever holds the work, whoever sends it.
      const author = v.claimedBy ?? ctx.actor;
      let reviewer: string | undefined;
      const planned = this.planTask(root, v)?.item.review;
      if (!opts.human && to && planned && to !== planned) {
        // One reviewer per plan item (AO-0110): every explicit --to equals the approved one, a
        // person's id included. The route to the person is --human (AO-0308).
        ctx.needPrivilege(
          `${v.meta.id}'s plan names ${planned} as reviewer; drop --to, pass --to ${planned}, or pass --human`,
        );
      }
      if (opts.human) reviewer = ctx.human;
      else if (to) reviewer = to;
      else if (needsHumanReview(v.meta)) {
        reviewer = ctx.human;
        routed = `sent to ${ctx.human ?? 'a person'}: the task's type or labels name a category only the person reviews`;
      } else if (v.delegation?.review) reviewer = v.delegation.review;
      // The reviewer a plan item names (AO-0110), after the human routes and a delegation.
      else if (v.meta.review) reviewer = v.meta.review;
      else {
        reviewer = this.defaultReviewer(author) ?? ctx.human;
        if (reviewer && !isHuman(reviewer)) {
          routed = `sent to ${reviewer}, a reviewer of another provider; --human sends it to the person`;
        }
      }
      let body = message;
      const repeats =
        reviewer && !isHuman(reviewer) && !isHuman(ctx.actor)
          ? repeatedVerdicts(root.readEvents(id), message)
          : [];
      if (reviewer && repeats.length > 0) {
        const commit = namedCommits(message)[0]!;
        const last = repeats[repeats.length - 1]!;
        const why =
          `${v.meta.id}#${last.id} already asked for changes on ${commit} and no new commit ` +
          'followed';
        if (this.force) {
          ctx.needForce(why);
        } else {
          body = repeatNotice(v.meta.id, message, reviewer, commit, repeats);
          ctx.warnings.push(
            `${why}: sent to ${ctx.human ?? 'a human'} instead of ${reviewer} ` +
              `(use --force to send it to ${reviewer})`,
          );
          reviewer = ctx.human;
          routed = undefined;
        }
      }
      if (reviewer) {
        assertActor(reviewer, 'reviewer');
        if (!isHuman(reviewer) && runtimeOf(reviewer) === runtimeOf(author)) {
          ctx.needForce(
            `the reviewer must come from another provider than the author (${runtimeOf(author)})`,
          );
        }
        this.checkTarget(ctx, reviewer, 'reviewer');
      }
      sentTo = reviewer;
      // The run that asks: swarmupd ties what that run left uncommitted to this review (AO-0300).
      const run = this.run ? { run: this.run } : {};
      return [
        {
          type: 'review',
          to: reviewer,
          body,
          ...run,
          ...(rec ? { recommend: rec } : {}),
          ...source,
        },
      ];
    });
    const notes = [...(routed ? [routed] : []), ...evidence];
    return this.noteInactive(withNotes(res, notes), sentTo);
  }

  /**
   * Moves an open review to `to`, a reviewer of the author's provider, because the reviewer it
   * waits for cannot run (AO-0341): swarmupd only, with `reason` such as
   * `claude paused until 2026-11-18 17:00 UTC`. The review request stays the task's last review;
   * the verdict that closes it carries `reason` too.
   */
  reviewFallback(ref: string, to: string, reason: string, message: string): ActResult {
    assertActor(to, 'reviewer');
    return this.act(ref, (v, ctx) => {
      ctx.requireStatus(['needs-review'], 'move the review of');
      if (!this.actor || runtimeOf(this.actor) !== 'opsd') {
        ctx.needPrivilege('only swarmupd moves a review to a reviewer of the same provider');
      }
      this.checkTarget(ctx, to, 'reviewer');
      return [{ type: 'review-fallback', to, fallback: reason, body: message }];
    });
  }

  verdict(
    ref: string,
    verdict: 'approve' | 'changes',
    message: string,
    mark?: MarkInput,
    criteria?: CriteriaResults,
  ): ActResult {
    // An approval closes the task, so the tasks waiting on it can go on (AO-0068). The tasks
    // blocked on work swarmupd still has to merge stay blocked; its merge event names them.
    const freed =
      verdict !== 'approve'
        ? {}
        : this.approvalAwaitsMerge(ref)
          ? freedFields(this.mergeSplit(ref).free)
          : this.freedBy(ref, false);
    let unjudged: string[] = [];
    const res = this.markAct(ref, mark, (v, ctx) => {
      ctx.requireStatus(['needs-review'], 'give a verdict on');
      refuseAgentGate(v, ctx, this.run, 'give a verdict on');
      // A plain approval would close the milestone without creating its tasks, and a plain
      // rejection would not mark the plan rejected (AO-0110).
      if (v.meta.type === MILESTONE_TYPE && v.plan?.pending) {
        const verb = verdict === 'approve' ? 'approve' : 'reject';
        throw new OpsError(
          `${v.meta.id} is a milestone with a plan that waits for approval: use swarmup plan ${verb} ${v.meta.id}`,
        );
      }
      if (!v.reviewer || !ownerMatches(v.reviewer, ctx.actor)) {
        ctx.needPrivilege(`${v.meta.id} waits for ${v.reviewer ?? 'a human'}'s review`);
      }
      const results = criteria && Object.keys(criteria).length > 0 ? criteria : undefined;
      if (results) {
        const failed = checkResultIds(v.criteria ?? [], results);
        // An approval says the work meets its criteria; one marked fail contradicts it.
        if (verdict === 'approve' && failed.length > 0) {
          ctx.needForce(`approve marks ${failed.join(', ')} fail: send it back with changes`);
        }
      }
      unjudged = (v.criteria ?? [])
        .filter((c) => JUDGED_KINDS.has(c.kind) && !results?.[c.id])
        .map((c) => c.id);
      const req = v.lastReview;
      const waited = req
        ? Math.max(0, Math.round((this.now() - Date.parse(req.at)) / 60_000))
        : undefined;
      return [
        {
          type: 'verdict',
          verdict,
          to: v.owner ?? undefined,
          body: message,
          ...freed,
          ...(waited !== undefined && !Number.isNaN(waited) ? { waited_minutes: waited } : {}),
          ...(req?.recommend ? { accepted: verdict === 'approve' } : {}),
          // A review swarmupd moved to the author's provider says so on its verdict (AO-0341).
          ...(req?.fallback ? { fallback: req.fallback } : {}),
          ...(results ? { criteria: results } : {}),
        },
      ];
    });
    // A soft check, like the evidence note of a review request: it never refuses.
    return unjudged.length > 0
      ? withNotes(res, [
          `the verdict gives no result for ${unjudged.join(', ')}: pass --criteria-file, or ` +
            '--pass ID and --fail ID:"note", so the next round checks the same criteria',
        ])
      : res;
  }

  done(ref: string, message = ''): ActResult {
    const { root } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      ctx.requireOpen('close');
      // A gate closes on a person's approval (W5), which is the whole of its work.
      refuseAgentGate(v, ctx, this.run, 'approve');
      if (isGate(v)) {
        // A gate asks once the stages it waits for are done; approving sooner starts the stages
        // after it on work that doesn't exist yet.
        if (v.status === 'blocked' && !v.unblocked) {
          throw new OpsError(
            `${v.meta.id} waits for ${(v.meta.blocked_by ?? []).join(', ') || 'other tasks'}; decide it when they are done`,
          );
        }
        if (!ownerMatches(v.owner, ctx.actor)) {
          ctx.needForce(`${v.meta.id} asks ${v.owner ?? 'nobody'}, not ${ctx.actor}`);
        }
        return [
          { type: 'done', body: message.trim() || `Approved: ${v.meta.gate?.ask ?? v.meta.title}` },
        ];
      }
      const reviewing = v.status === 'needs-review' && ownerMatches(v.reviewer, ctx.actor);
      // A plan task with a reviewer closes only through the reviewer its review event named
      // (AO-0110): the owner's `done` would skip the reviewer the person approved.
      const planned = this.planTask(root, v)?.item.review;
      if (planned && !reviewing) {
        ctx.needPrivilege(
          `${v.meta.id}'s plan names ${planned} as reviewer; send it with swarmup review`,
        );
      }
      if (!reviewing) ctx.needOwnerOrHolder();
      // A milestone closes on its check, and the check runs on the merged work of every plan
      // task (AO-0110, "Closing"): the checker owns it all along, so owning it is not enough.
      const open = v.waitsOnPlan
        ? [
            ...(v.planMissing ?? []).map((key) => `'${key}' (no task yet)`),
            ...(v.planUnapplied ?? []).map((key) => `'${key}' (plan change not applied)`),
            ...(v.planOpen ?? []),
            ...(v.mergeWait ?? []).map((id) => `${id} (merge)`),
          ]
        : [];
      if (open.length > 0) {
        ctx.needPrivilege(
          `${v.meta.id} waits for its plan: ${open.join(', ')}; its check runs when they are ` +
            'closed and merged',
        );
      }
      if (v.meta.type !== QUESTION_TYPE) return [{ type: 'done', body: message }];
      // The answer to a question goes to whoever asked, so it lands in their inbox.
      const asker = v.meta.created_by;
      if (ownerMatches(asker, ctx.actor)) return [{ type: 'done', body: message }];
      if (!message.trim()) {
        throw new OpsError(
          `${v.meta.id} is a question: answer it with swarmup done ${v.meta.id} "answer"`,
          2,
        );
      }
      return [{ type: 'done', to: asker, body: message }];
    });
  }

  /**
   * Records that a person published the work (W8): a `publish` event with the URL, and the
   * workspace commit, file, blob and tag the caller found. A `publish` task that is open closes
   * with it. Only a person outside any run may record it: publishing is never an agent's step.
   */
  published(ref: string, input: PublishInput): ActResult {
    const actor = this.requireActor();
    if (!isHuman(actor) || this.run) {
      throw new OpsError(
        `only a person records a publish, outside any run; ${this.run ? `run ${this.run}` : actor} cannot`,
      );
    }
    const url = input.url.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      throw new OpsError(`--url: '${url}' is no http(s) URL`, 2);
    }
    if (input.commit && !/^[0-9a-f]{7,64}$/i.test(input.commit)) {
      throw new OpsError(`'${input.commit}' is no commit id`, 2);
    }
    if (input.blob && !/^[0-9a-f]{40,64}$/i.test(input.blob)) {
      throw new OpsError(`'${input.blob}' is no blob id`, 2);
    }
    return this.act(ref, (v, ctx) => {
      const event: PlannedEvent = {
        type: 'publish',
        url,
        ...(input.commit ? { commit: input.commit.toLowerCase() } : {}),
        ...(input.path ? { path: input.path } : {}),
        ...(input.blob ? { blob: input.blob.toLowerCase() } : {}),
        ...(input.tag ? { tag: input.tag } : {}),
        ...(input.adapter ? { adapter: input.adapter } : {}),
        ...(input.edits ? { edits: input.edits } : {}),
        body: input.message?.trim() || `Published at ${url}`,
      };
      if (v.meta.type !== PUBLISH_TYPE || !OPEN_STATUSES.has(v.status)) return [event];
      if (v.owner && !ownerMatches(v.owner, ctx.actor)) {
        ctx.needPrivilege(`${v.meta.id} is owned by ${v.owner}`);
      }
      return [event, { type: 'done', body: `Published at ${url}` }];
    });
  }

  /**
   * Records that a person starts a publish adapter on a `publish` task (W8 phase 3), before it
   * runs: a `publish-attempt` event with the adapter, the commit and the files. Refuses, under the
   * task's lock, a second attempt for the same files and blobs, or one on a closed task, unless
   * `again`; so an adapter runs once per content. Only a person outside any run may start one.
   */
  publishAttempt(ref: string, input: PublishAttemptInput): ActResult {
    const actor = this.requireActor();
    if (!isHuman(actor) || this.run) {
      throw new OpsError(
        `only a person publishes, outside any run; ${this.run ? `run ${this.run}` : actor} cannot`,
      );
    }
    if (!/^[0-9a-f]{7,64}$/i.test(input.commit)) {
      throw new OpsError(`'${input.commit}' is no commit id`, 2);
    }
    if (input.artifacts.length === 0) throw new OpsError('a publish needs at least one file', 2);
    const { root, id } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      if (v.meta.type !== PUBLISH_TYPE) {
        throw new OpsError(
          `${id} is a ${v.meta.type} task: publish adapters run on publish tasks`,
          2,
        );
      }
      if (v.owner && !ownerMatches(v.owner, ctx.actor)) {
        ctx.needPrivilege(`${id} is owned by ${v.owner}`);
      }
      if (!input.again) {
        if (!OPEN_STATUSES.has(v.status)) {
          throw new OpsError(`${id} is ${v.status}; pass --again to publish it again`, 2);
        }
        const key = publishContentKey(input.artifacts);
        const prior = root
          .readEvents(id)
          .find((e) => e.type === 'publish-attempt' && publishContentKey(e.artifacts) === key);
        if (prior) {
          throw new OpsError(
            `${id}: adapter ${prior.adapter ?? '?'} already ran on these files (${prior.id} by ${prior.actor}, ${prior.at}); pass --again to run it again`,
            2,
          );
        }
      }
      const files = input.artifacts.map((a) => a.ref).join(', ');
      return [
        {
          type: 'publish-attempt',
          adapter: input.adapter,
          commit: input.commit.toLowerCase(),
          artifacts: input.artifacts,
          body: `Publishing ${files} at ${input.commit.slice(0, 10)} with adapter ${input.adapter}${input.again ? ' (again)' : ''}`,
        },
      ];
    });
  }

  /**
   * Runs the task's post-publish criteria (`when: publish`) with `{url}` read as `url`, in
   * `deps.cwd`, and records the results in a `criteria-check` event. Empty when it has none.
   */
  async publishChecks(
    ref: string,
    url: string,
    deps: Omit<CheckDeps, 'phase' | 'url'>,
  ): Promise<CriteriaResults> {
    const v = this.view(ref);
    const results = await runCriteria(v.criteria ?? [], { ...deps, phase: 'publish', url });
    const ids = Object.keys(results);
    if (ids.length > 0) {
      const failed = ids.filter((id) => results[id]!.result === 'fail');
      this.recordCriteriaCheck(
        ref,
        results,
        criteriaCheckMessage(ids.length, failed, 'post-publish'),
      );
    }
    return results;
  }

  /**
   * Blocks the task on a question. Without `to`, an agent's question goes to the PM (AO-0173),
   * which answers it or forwards it; the PM's own, the orchestrator's, one with `human`, or any
   * when no PM is configured goes to the person. The addressee of an open ask may forward it with
   * another ask; the answer still goes to the agent that asked first.
   */
  ask(
    ref: string,
    question: string,
    to?: string,
    recommend?: string,
    opts: { human?: boolean; reason?: string } = {},
  ): ActResult {
    const rec = recommendText(recommend);
    const reason = opts.reason?.trim();
    if (reason && !(ASK_REASONS as readonly string[]).includes(reason)) {
      throw new OpsError(`bad reason '${reason}': use ${ASK_REASONS.join(', ')}`, 2);
    }
    let routed: string | undefined;
    const res = this.act(ref, (v, ctx) => {
      ctx.requireOpen('ask on');
      const forwarding =
        v.status === 'blocked' && v.blockedOn.length === 0 && ownerMatches(v.waitingOn, ctx.actor);
      if (!forwarding) ctx.needOwnerOrHolder();
      let target: string | undefined;
      if (opts.human) target = ctx.human;
      else if (to) target = to;
      else {
        const pm = ctx.triager ? undefined : this.triagePm();
        target = pm ?? ctx.human;
        if (pm) routed = `sent to ${pm}, which answers it or forwards it; --human asks the person`;
      }
      if (forwarding && target && ownerMatches(target, ctx.actor)) {
        throw new OpsError(
          `${v.meta.id} already waits for ${ctx.actor}: forward it to someone else`,
          2,
        );
      }
      if (target) assertActor(target, 'addressee');
      this.checkTarget(ctx, target, 'addressee', false);
      // A warning, not a refusal: older agents and scripts ask without one (AO-0065).
      if (!rec && (!target || isHuman(target) || isPm(target))) {
        ctx.warnings.push(
          'no --recommend: the person sees no recommended decision to accept; ' +
            'add --recommend "the option you would pick"',
        );
      }
      return [
        {
          type: 'ask',
          to: target,
          body: question,
          ...(rec ? { recommend: rec } : {}),
          ...(reason ? { reason } : {}),
        },
      ];
    });
    // With no addressee the question still waits for a person.
    const target = res.events.find((e) => e.type === 'ask')?.to;
    const out = routed ? withNotes(res, [routed]) : res;
    return !target || isHuman(target) || isPm(target)
      ? withNotes(out, messageNotes(question, { onTask: true }))
      : out;
  }

  block(ref: string, message: string, opts: { on?: string[]; to?: string } = {}): ActResult {
    const { root } = this.resolve(ref);
    const given = opts.on?.map((d) => this.depRef(root, d));
    return this.act(ref, (v, ctx) => {
      ctx.requireOpen('block');
      // On a plan task an extra wait never replaces the planned ones (AO-0110).
      const rule = given && given.length > 0 ? this.planTask(root, v) : null;
      const on = rule ? [...new Set([...given!, ...rule.after])] : given;
      // swarmupd blocks a task nobody holds for the PM, such as one whose reviews keep ending in
      // change requests (AO-0288).
      const byOpsd = !!this.actor && runtimeOf(this.actor) === 'opsd';
      if (!(byOpsd && !v.claimedBy)) ctx.needOwnerOrHolder();
      // depRef keeps a same-root ref bare, so the task itself shows up as its bare id.
      if (on?.includes(v.meta.id)) throw new OpsError('a task cannot wait on itself', 2);
      if (on && on.length > 0) return [{ type: 'block', on, body: message }];
      const target = opts.to ?? ctx.human;
      if (target) assertActor(target, 'addressee');
      this.checkTarget(ctx, target, 'addressee', false);
      return [{ type: 'block', to: target, body: message }];
    });
  }

  answer(ref: string, message: string, mark?: MarkInput): ActResult {
    const freed = this.freedBy(ref, true);
    return this.markAct(ref, mark, (v, ctx) => {
      if (v.status !== 'blocked') ctx.wrongState('answer');
      if (!(v.waitingOn && ownerMatches(v.waitingOn, ctx.actor))) {
        ctx.needPrivilege(`${v.meta.id} waits for ${v.waitingOn ?? 'a human'}`);
      }
      return [
        {
          type: 'answer',
          to: v.askedBy ?? v.owner ?? undefined,
          body: message,
          ...freed,
          ...this.waitStats(v, message),
        },
      ];
    });
  }

  unblock(ref: string, message = ''): ActResult {
    const freed = this.freedBy(ref, true);
    const { root } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      if (v.status !== 'blocked') ctx.wrongState('unblock');
      const rule = this.planTask(root, v);
      const open = rule ? rule.after.filter((d) => this.planDepOpen(root, d)) : [];
      if (rule && open.length > 0) {
        ctx.needPrivilege(
          `${v.meta.id} waits for ${open.join(', ')} under ${rule.milestone}'s plan; ${planChangeHint(rule.milestone)}`,
        );
      }
      const waitingOnMe = v.waitingOn !== null && ownerMatches(v.waitingOn, ctx.actor);
      if (!waitingOnMe) ctx.needOwnerOrHolder();
      const { waited_minutes } = this.waitStats(v);
      return [
        {
          type: 'unblock',
          to: v.askedBy ?? undefined,
          body: message,
          ...freed,
          ...(waited_minutes !== undefined ? { waited_minutes } : {}),
        },
      ];
    });
  }

  /**
   * The tasks a decision on `ref` lets move (AO-0068), read before the write: the task itself when
   * `self` (an answer or unblock frees it), then its blocked set from AO-0066.
   */
  private freedBy(ref: string, self: boolean): Pick<PlannedEvent, 'freed' | 'freed_indirect'> {
    const { root, id } = this.resolve(ref);
    const set = this.blocks(ref);
    return freedFields(set, self ? this.keyRef()(`${root.name}/${id}`) : undefined);
  }

  /**
   * Whether an approval of `ref` written now leaves the tasks blocked on it waiting for
   * swarmupd's merge (AO-0228): the same rule as `awaitsMerge` in the fold, on a root swarmupd
   * merges on this machine.
   */
  private approvalAwaitsMerge(ref: string): boolean {
    const { root, id } = this.resolve(ref);
    if (this.actor === MERGE_ACTOR || !this.mergeRoots().has(root.name)) return false;
    // A publish task changes no files: the merge has nothing to merge for it (W8).
    if (root.readTask(id).meta.type === PUBLISH_TYPE) return false;
    return root.readEvents(id).some((e) => {
      if (e.type !== 'review') return false;
      const src = reviewSourcesOf(e);
      return !!src.named || src.loose.length > 0;
    });
  }

  /**
   * The blocked set of `ref` in two parts (AO-0228): `held` starts at the tasks blocked on it
   * (`--on` or `blocked_by`), which wait for its merge where swarmupd merges; `free` is the rest,
   * which its approval lets move. No task is in both.
   */
  private mergeSplit(ref: string): { free: BlockedSet; held: BlockedSet } {
    const { root, id } = this.resolve(ref);
    const key = `${root.name}/${id}`;
    const views = this.allViews();
    const index = this.waitersIndex(views);
    const held = new Set<string>();
    for (const v of views) {
      if (v.archived || v.status !== 'blocked' || v.unblocked) continue;
      const from = this.roots.find((r) => r.name === v.root);
      if (!from) continue;
      const waiter = `${v.root}/${v.meta.id}`;
      if (waiter === key) continue;
      const onRef = v.blockedOn.some((d) => {
        const dep = this.depTarget(from, d);
        return dep?.root === root && dep.id === id;
      });
      if (onRef) held.add(waiter);
    }
    const rest = new Map([...index].map(([k, l]) => [k, l.filter((w) => !held.has(w))] as const));
    const free = blockedSet(rest, key, (k) => k);
    const freeKeys = new Set([...free.direct, ...free.indirect]);
    const only = new Map(index);
    only.set(key, [...held]);
    const all = blockedSet(only, key, (k) => k);
    const show = this.keyRef();
    return {
      free: { direct: free.direct.map(show), indirect: free.indirect.map(show) },
      held: {
        direct: all.direct.map(show),
        indirect: all.indirect.filter((k) => !freeKeys.has(k)).map(show),
      },
    };
  }

  /**
   * What swarmupd's merge of `ref`, or its word that it merges nothing, lets move (AO-0228): the
   * tasks that stayed blocked at the approval. Empty fields unless swarmupd writes it while the
   * approval still waits for its merge; a task the approval already recorded is left out, as when
   * the approval was written on a machine where swarmupd merges nothing, whichever roots that
   * machine sees.
   */
  private freedByMerge(ref: string): Pick<PlannedEvent, 'freed' | 'freed_indirect'> {
    const { root, id } = this.resolve(ref);
    if (this.actor !== MERGE_ACTOR || !this.mergeRoots().has(root.name)) return {};
    if (!root.foldTask(id).awaitsMerge) return {};
    const approval = [...root.readEvents(id)]
      .reverse()
      .find((e) => e.type === 'verdict' && e.verdict === 'approve');
    // The approval may come from a machine that sees another set of roots: with one root it
    // holds bare ids, with several `root/id`. Compare the tasks, not the spelling.
    const key = (r: string): string => {
      const dep = this.depTarget(root, r);
      return dep ? `${dep.root.name}/${dep.id}` : r.includes('/') ? r : `${root.name}/${r}`;
    };
    const counted = new Set(
      [...(approval?.freed ?? []), ...(approval?.freed_indirect ?? [])].map(key),
    );
    const { held } = this.mergeSplit(ref);
    return freedFields({
      direct: held.direct.filter((r) => !counted.has(key(r))),
      indirect: held.indirect.filter((r) => !counted.has(key(r))),
    });
  }

  /**
   * How long the open ask or block on `v` waited, in whole minutes, and, given the answer text,
   * whether it is the recommendation the ask carried (AO-0068).
   */
  private waitStats(
    v: TaskView,
    answer?: string,
  ): Pick<PlannedEvent, 'waited_minutes' | 'accepted'> {
    if (!v.waitEvent) return {};
    const root = this.roots.find((r) => r.name === v.root);
    const wait = root?.readEvents(v.meta.id).find((e) => e.id === v.waitEvent);
    const since = wait ? Date.parse(wait.at) : Number.NaN;
    const waited = Number.isNaN(since)
      ? undefined
      : Math.max(0, Math.round((this.now() - since) / 60_000));
    const rec = wait?.recommend;
    const accepted =
      rec !== undefined && answer !== undefined ? sameDecision(answer, rec) : undefined;
    return {
      ...(waited !== undefined ? { waited_minutes: waited } : {}),
      ...(accepted !== undefined ? { accepted } : {}),
    };
  }

  comment(ref: string, message: string, to?: string, mark?: MarkInput): ActResult {
    if (to) assertOwner(to);
    if (!message.trim()) throw new OpsError('a comment needs text', 2);
    // A comment addressed to its own author notifies nobody, so it is written without one.
    const res = this.act(
      ref,
      (_v, ctx) => {
        this.checkTarget(ctx, to, 'addressee', false);
        return [{ type: 'comment', to: to === ctx.actor ? undefined : to, body: message }];
      },
      { helperOk: true, mark },
    );
    return to && isHuman(to) ? withNotes(res, messageNotes(message, { onTask: true })) : res;
  }

  setPriority(ref: string, priority: Priority, message = ''): ActResult {
    if (!PRIORITIES.includes(priority)) {
      throw new OpsError(`bad priority '${priority}': use p0, p1, p2 or p3`, 2);
    }
    return this.act(ref, (_v, ctx) => {
      ctx.needOwnerHolderOrRouter();
      return [{ type: 'priority', priority, body: message }];
    });
  }

  /**
   * Changes the task's type, for example a finding accepted as a bug or set aside as an idea.
   * Written as an event, so it syncs like any other change; `task.md` keeps the type it was filed with.
   */
  retype(
    ref: string,
    type: string,
    message = '',
    opts: { to?: string; answer?: string; priority?: Priority; mark?: MarkInput } = {},
  ): ActResult {
    if (opts.to) assertOwner(opts.to);
    if (!/^[a-z][a-z0-9-]{0,29}$/.test(type)) {
      throw new OpsError(`bad type '${type}': use lowercase letters, digits and hyphens`, 2);
    }
    if (opts.priority && !PRIORITIES.includes(opts.priority)) {
      throw new OpsError(`bad priority '${opts.priority}': use p0, p1, p2 or p3`, 2);
    }
    const answer = opts.answer?.trim();
    const freed = answer ? this.freedBy(ref, true) : {};
    // A mark goes on the retype event, the first of the write.
    return this.markAct(ref, opts.mark, (v, ctx) => {
      ctx.needTriager('only a person, the orchestrator or the PM changes a task type');
      // Retyping a gate or a publish task would let an agent close it: a person's step only.
      if ((isGate(v) || PERSON_TYPES.includes(v.meta.type)) && (!isHuman(ctx.actor) || this.run)) {
        throw new OpsError(
          `${v.meta.id} is a ${v.meta.type}: only a person changes its type, outside any run`,
        );
      }
      if (v.meta.type === type) throw new OpsError(`${v.meta.id} is already a ${type}`, 1);
      if (type === MILESTONE_TYPE) assertMilestoneCheck(v.criteria);
      if (type === QUESTION_TYPE) {
        assertQuestionTo(opts.to ?? v.owner, v.meta.created_by, ctx.actor);
      }
      // The owner, the priority and the answer to an open question land in the same write as the
      // new type: triage never leaves half a change (AO-0093 was accepted but still waited for its
      // answer).
      const events: PlannedEvent[] = [{ type: 'retype', task_type: type, body: message }];
      if (opts.priority && opts.priority !== v.meta.priority) {
        events.push({ type: 'priority', priority: opts.priority, body: '' });
      }
      if (opts.to && opts.to !== v.owner) {
        ctx.requireOpen('assign');
        this.checkTarget(ctx, opts.to, 'owner');
        // Without an answer, the open question (or wait on other tasks) moves to the new owner
        // instead of disappearing (AO-0111).
        const keepWait = !answer && v.status === 'blocked';
        events.push({
          type: 'assign',
          to: opts.to,
          body: '',
          ...(keepWait && { keep_wait: true }),
        });
      }
      if (answer) {
        if (v.status !== 'blocked' || !v.waitingOn) ctx.wrongState('answer');
        events.push({
          type: 'answer',
          to: v.askedBy ?? v.owner ?? undefined,
          body: answer,
          ...freed,
          ...this.waitStats(v, answer),
        });
      }
      return events;
    });
  }

  park(ref: string, message: string, mark?: MarkInput): ActResult {
    const { root, id } = this.resolve(ref);
    const meta = root.readTask(id).meta;
    if (meta.type === GATE_TYPE || meta.gate) return this.gateReject(ref, message, mark);
    return this.parkPlain(ref, message, mark);
  }

  /**
   * A person rejects a gate (W5) with `swarmup park`. With `on_reject: revise` the tasks the gate
   * waits for reopen with the note, and the gate stays open: it asks again when they are done.
   * Otherwise (`park`, the default) the gate is parked, then every open task of the milestone's
   * plan that waits on it, directly or through another, and the milestone when none of its plan
   * is left open.
   */
  private gateReject(ref: string, message: string, mark?: MarkInput): ActResult {
    const { root, id } = this.resolve(ref);
    const note = message.trim();
    if (!note) throw new OpsError(`say why: swarmup park ${id} "why"`, 2);
    const meta = root.readTask(id).meta;
    if (meta.gate?.on_reject === 'revise') {
      const res = this.markAct(ref, mark, (v, ctx) => {
        ctx.requireOpen('reject');
        refuseAgentGate(v, ctx, this.run, 'reject');
        return [{ type: 'comment', body: `Sent back for revision: ${note}` }];
      });
      for (const dep of meta.blocked_by ?? []) {
        const target = this.depTarget(root, dep);
        if (!target) continue;
        const st = this.freshView(target.root, target.id).status;
        if (st !== 'done' && st !== 'parked') continue;
        this.reopen(`${target.root.name}/${target.id}`, `${id} (gate) sent this back: ${note}`);
      }
      return res;
    }
    const res = this.markAct(ref, mark, (v, ctx) => {
      ctx.requireOpen('reject');
      refuseAgentGate(v, ctx, this.run, 'reject');
      return [{ type: 'park', body: `Rejected: ${note}` }];
    });
    const milestone = meta.parent;
    if (!milestone || !meta.plan_item) return res;
    const kids = root
      .listTaskIds()
      .map((k) => this.freshView(root, k))
      .filter((v) => v.meta.parent === milestone && v.meta.plan_item);
    const stopped = new Set([id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const v of kids) {
        if (stopped.has(v.meta.id) || !OPEN_STATUSES.has(v.status)) continue;
        if (!(v.meta.blocked_by ?? []).some((b) => stopped.has(b))) continue;
        stopped.add(v.meta.id);
        grew = true;
      }
    }
    for (const v of kids) {
      if (v.meta.id === id || !stopped.has(v.meta.id)) continue;
      this.parkPlain(`${root.name}/${v.meta.id}`, `${id} (gate) was rejected: ${note}`);
    }
    const open = kids.filter((v) => OPEN_STATUSES.has(this.freshView(root, v.meta.id).status));
    const ms = this.freshView(root, milestone);
    if (open.length === 0 && OPEN_STATUSES.has(ms.status)) {
      this.parkPlain(`${root.name}/${milestone}`, `${id} (gate) was rejected: ${note}`);
    }
    return res;
  }

  private parkPlain(ref: string, message: string, mark?: MarkInput): ActResult {
    const { root } = this.resolve(ref);
    return this.markAct(ref, mark, (v, ctx) => {
      ctx.requireOpen('park');
      ctx.needTriager('only a person, the orchestrator or the PM parks tasks');
      const rule = this.planTask(root, v);
      if (rule) {
        ctx.needPrivilege(
          `${v.meta.id} is item '${rule.key}' of ${rule.milestone}'s plan, and dropping an item changes approved scope; ${planChangeHint(rule.milestone)}`,
        );
      }
      return [{ type: 'park', body: message }];
    });
  }

  reopen(ref: string, message = ''): ActResult {
    const { root, id } = this.resolve(ref);
    return this.act(ref, (v, ctx) => {
      if (OPEN_STATUSES.has(v.status)) ctx.wrongState('reopen');
      ctx.needOwnerOrHolder();
      // A plan task comes back under its plan's owner and dependencies (AO-0110).
      const back = this.planReopen(root, v, ctx);
      if (root.isArchived(id)) root.unarchiveTask(id);
      return [{ type: 'reopen', body: message, ...back }];
    });
  }

  /** Hands the task to `to` with limits and an expected reviewer, recorded on the task. */
  delegate(ref: string, to: string, input: DelegateInput = {}): ActResult {
    assertOwner(to);
    const budget = input.budget ? parseDuration(input.budget) : undefined;
    const tokens = input.tokens ? parseTokens(input.tokens) : undefined;
    const due = input.due ? parseWhen(input.due, this.now()) : undefined;
    const review = input.review ? assertActor(input.review, 'reviewer') : undefined;
    const { root } = this.resolve(ref);
    const res = this.act(ref, (v, ctx) => {
      ctx.requireOpen('delegate');
      ctx.needOwnerOrHolder();
      if (v.meta.type === QUESTION_TYPE) assertQuestionTo(to, v.meta.created_by, ctx.actor);
      this.checkTarget(ctx, to, 'delegate');
      this.checkTarget(ctx, review, 'reviewer');
      // A role wildcard (`*:engineer`) has no provider yet: swarmupd never hands such a task to the
      // reviewer's provider, and `swarmup review` checks the author when it is sent.
      if (
        review &&
        !isHuman(review) &&
        !to.startsWith('*:') &&
        runtimeOf(review) === runtimeOf(to)
      ) {
        ctx.needForce(
          `the reviewer must come from another provider than the delegate (${runtimeOf(to)})`,
        );
      }
      const rule = this.planTask(root, v);
      if (rule?.item.review && review && review !== rule.item.review) {
        ctx.needPrivilege(
          `${v.meta.id}'s plan names ${rule.item.review} as reviewer; drop --review or pass --review ${rule.item.review}`,
        );
      }
      const on = rule ? this.planOwnerChange(v, ctx, rule, to) : null;
      return [
        {
          type: 'delegate',
          to,
          ...(on && on.length > 0 ? { on } : {}),
          budget_minutes: budget,
          tokens,
          due,
          review,
          body: input.message ?? '',
        },
      ];
    });
    return this.noteInactive(res, to, review);
  }

  // ---- Milestone plans (AO-0110) ---------------------------------------------------------------

  /**
   * The task of each plan key of `milestone`: its children with a `plan_item`. The archive is
   * read only when a key in `need` has no live task.
   */
  private planTasks(root: Root, milestone: string, need: readonly string[]): Map<string, string> {
    const prefix = `${milestone}#`;
    const out = new Map<string, string>();
    const add = (list: readonly TaskState[]): void => {
      for (const s of list) {
        const item = s.meta.plan_item;
        if (!item?.startsWith(prefix) || s.meta.parent !== milestone) continue;
        const key = item.slice(prefix.length);
        if (!out.has(key)) out.set(key, s.meta.id);
      }
    };
    add(root.states());
    if (need.some((k) => !out.has(k))) add(root.archivedStates());
    return out;
  }

  /**
   * What the approved plan says about a plan task: its item and the tasks of the item's `after`
   * keys. Null for a task without `plan_item`, before the first approval, and for an item a
   * later approval removed: the plan-task rules bind only items of the effective plan.
   */
  private planTask(root: Root, v: TaskView): PlanRule | null {
    const ref = splitPlanItem(v.meta.plan_item);
    if (!ref || !root.hasTask(ref.milestone)) return null;
    const plan = root.foldTask(ref.milestone).plan;
    const item = plan?.approval ? plan.items.find((i) => i.key === ref.key) : undefined;
    if (!item) return null;
    const tasks = this.planTasks(root, ref.milestone, item.after ?? []);
    const after = (item.after ?? []).flatMap((k) => tasks.get(k) ?? []);
    return { task: v.meta.id, milestone: ref.milestone, key: ref.key, item, after };
  }

  /**
   * The reviewer check of a plan task (AO-0110): a concrete agent on the provider of the item's
   * agent reviewer cannot take the item, because its review to that reviewer would be refused.
   */
  private planReviewerCheck(ctx: ActCtx, rule: PlanRule, who: string): void {
    const review = rule.item.review;
    if (!review || isHuman(review) || isHuman(who) || isWildcard(who)) return;
    if (runtimeOf(who) !== runtimeOf(review)) return;
    ctx.needPrivilege(
      `${rule.task}'s plan names ${review} as reviewer, so ${who}, of the same provider, ` +
        `cannot take it; ${planChangeHint(rule.milestone)}`,
    );
  }

  /**
   * The checks of `handoff`, `assign` and `delegate` on a plan task, and the waits the event
   * carries in `on`: the tasks of the item's `after` keys and every task it waits on now, so an
   * extra `block --on` survives the owner change. Null when a forced write moves a task that
   * waits on a question: the event then folds as it does without a plan.
   */
  private planOwnerChange(v: TaskView, ctx: ActCtx, rule: PlanRule, to: string): string[] | null {
    const { item, milestone } = rule;
    if (to !== item.owner && !ownerMatches(item.owner, to)) {
      ctx.needPrivilege(
        `${v.meta.id}'s plan gives it to ${item.owner}, not ${to}; ${planChangeHint(milestone)}`,
      );
    }
    this.planReviewerCheck(ctx, rule, to);
    if (v.status === 'blocked' && v.blockedOn.length === 0) {
      ctx.needPrivilege(`${v.meta.id} waits on a question; answer it first`);
      return null;
    }
    return [...new Set([...rule.after, ...v.blockedOn])];
  }

  /** Whether a plan dependency still holds its item: open, or done with its merge open. */
  private planDepOpen(root: Root, id: string): boolean {
    if (!root.hasTask(id)) return false;
    const s = root.foldTask(id);
    if (OPEN_STATUSES.has(s.status)) return true;
    return s.status === 'done' && s.awaitsMerge && this.mergeRoots().has(root.name);
  }

  /**
   * What a `reopen` of a plan task carries (AO-0110, "Reopening a plan task"): the owner and the
   * dependencies the effective plan gives its key, so the task does not restart under a stale
   * owner with its waits cleared. An item a later approval removed is refused: bringing it back
   * changes approved scope.
   */
  private planReopen(root: Root, v: TaskView, ctx: ActCtx): Pick<PlannedEvent, 'to' | 'on'> {
    const ref = splitPlanItem(v.meta.plan_item);
    if (!ref || !root.hasTask(ref.milestone)) return {};
    const plan = root.foldTask(ref.milestone).plan;
    if (!plan?.approval) return {};
    const item = plan.items.find((i) => i.key === ref.key);
    if (!item) {
      const by = removedBy(root.readEvents(ref.milestone), ref.key) ?? plan.approval;
      ctx.needForce(
        `${v.meta.id} was removed from ${ref.milestone}'s plan by ${by}; propose a change with a new key`,
      );
      return {};
    }
    const tasks = this.planTasks(root, ref.milestone, item.after ?? []);
    const on = (item.after ?? []).flatMap((k) => tasks.get(k) ?? []);
    return { to: item.owner, ...(on.length > 0 ? { on } : {}) };
  }

  /** Runs `fn` under the locks of `ids`, taken in ascending task id order (AO-0110). */
  private lockTasks<T>(root: Root, ids: readonly string[], fn: () => T): T {
    const n = (id: string): number => parseTaskId(id)?.n ?? 0;
    const sorted = [...new Set(ids)].sort((a, b) => n(a) - n(b) || (a < b ? -1 : 1));
    const step = (i: number): T =>
      i >= sorted.length ? fn() : root.lock(`task-${sorted[i]!}`, () => step(i + 1));
    return step(0);
  }

  /**
   * Under `coordinated` sync, pulls before a plan approval checks task states, so a claim pushed
   * from another machine counts. Before any lock: sync takes the git lock, then task locks.
   */
  private pullFirst(root: Root): void {
    if (root.config.sync.policy !== 'coordinated' || this.queueConfirm) return;
    try {
      syncAll(mirrorPartners(root, this.roots, this.user), this.user, {
        pull: true,
        push: false,
        now: this.now(),
      });
    } catch {
      // Offline: the approval stands locally, and the next sync settles a claim race.
    }
  }

  /**
   * One `swarmup plan` write, under the milestone's lock. It first finishes incomplete
   * applications, then runs `fn`, which checks who may write and writes the plan events. Under
   * `coordinated` sync the write is pushed at once, after every lock is released.
   */
  private planWrite(
    ref: string,
    opts: { pull?: boolean },
    fn: (p: PlanWriteCtx) => void,
  ): PlanResult {
    const actor = this.requireActor();
    if (this.helper) {
      throw new OpsError(
        'a helper run cannot change task state: use swarmup comment, or report to the run that started you',
      );
    }
    const { root, id } = this.resolve(ref);
    if (opts.pull) this.pullFirst(root);
    const warnings: string[] = [];
    const res = root.lock(`task-${id}`, (): PlanResult => {
      const type = root.foldTask(id).meta.type;
      if (type !== MILESTONE_TYPE) {
        throw new OpsError(`${id} is a ${type}, not a milestone: only a milestone has a plan`, 2);
      }
      const writes: PlanWrites = { created: [], applied: [], skipped: [] };
      this.applyPlan(root, id, actor, writes);
      const v = this.freshView(root, id);
      const ctx = new ActCtx(
        warnings,
        actor,
        this.force,
        v,
        root.config.human,
        holds(root, v, actor, this.run),
      );
      const events: OpsEvent[] = [];
      const write = (e: PlannedEvent): OpsEvent => {
        assertNoSecret(e.body);
        const nowMs = this.now();
        const ev = root.appendEvent(
          id,
          { ...e, actor, at: new Date(nowMs).toISOString(), forced: ctx.forced || undefined },
          nowMs,
        );
        events.push(ev);
        return ev;
      };
      fn({ root, id, v, ctx, actor, writes, write });
      return { view: this.freshView(root, id), events, ...writes };
    });
    const wrote =
      res.events.length + res.created.length + res.applied.length + res.skipped.length > 0;
    const out = wrote ? this.confirm(root, id, res, true) : res;
    return warnings.length > 0 ? { ...out, warnings } : out;
  }

  /**
   * Finishes the incomplete applications of a milestone's plan (AO-0110, "Application markers"):
   * creates the tasks of keys that have none, and writes the one event of each key the latest
   * approval changes that has no marker yet. Call under the milestone's lock; it takes the locks
   * of the changed tasks in ascending id order. A complete plan writes nothing.
   */
  private applyPlan(root: Root, id: string, actor: string, writes: PlanWrites): void {
    const state = root.foldTask(id);
    const plan = state.plan;
    // A closed milestone creates no work: parked is dropped, done has passed its check.
    if (!plan?.approval || !OPEN_STATUSES.has(state.status)) return;
    const approval = plan.approval;
    const tasks = this.planTasks(root, id, [...plan.items.map((i) => i.key), ...plan.diff]);
    const open = plan.diff.filter((key) => {
      const task = tasks.get(key);
      if (!task || plan.skipped.includes(key)) return false;
      return !root.foldTask(task).planApplied.includes(`${approval}#${key}`);
    });
    if (open.length === 0 && plan.items.every((i) => tasks.has(i.key))) return;
    // The plan the approval replaced: its `after` keys are what an unchanged task still waits on.
    const before =
      open.length > 0
        ? fold(
            state.meta,
            root.readEvents(id).filter((e) => e.id < approval),
          ).plan
        : null;
    this.lockTasks(
      root,
      open.flatMap((key) => tasks.get(key) ?? []),
      () => this.applyLocked(root, id, actor, writes, before),
    );
  }

  /**
   * The writes of an application, one per key: first the tasks of keys that have none, in `after`
   * order, then the event of each changed key. Each write carries its marker (`plan_item` in
   * `task.md`, `plan_apply` on the event), so a rerun writes only what is missing. The caller
   * holds the milestone's lock and the locks of the changed tasks.
   *
   * A changed task that closed meanwhile gets a skip marker on the milestone. One in any other
   * state the change may not touch (claimed, in review, waiting on a question) stops the
   * application with exit 1 after the other keys are written.
   */
  private applyLocked(
    root: Root,
    id: string,
    actor: string,
    writes: PlanWrites,
    before: PlanState | null,
  ): void {
    const state = root.foldTask(id);
    const plan = state.plan;
    if (!plan?.approval) return;
    const approval = plan.approval;
    const tasks = this.planTasks(root, id, [...plan.items.map((i) => i.key), ...plan.diff]);
    const authors = planAuthors(root.readEvents(id));
    const stamp = (): { ms: number; at: string } => {
      const ms = this.now();
      return { ms, at: new Date(ms).toISOString() };
    };
    for (const item of planOrder(plan.items)) {
      if (tasks.has(item.key)) continue;
      const blocked = (item.after ?? []).flatMap((k) => tasks.get(k) ?? []);
      const serves = item.for ? `Serves: ${item.for} (${tasks.get(item.for) ?? 'no task'})` : '';
      const gate = item.type === GATE_TYPE ? (item.gate ?? { ask: item.title }) : undefined;
      const meta = root.createTask(
        {
          title: item.title,
          type: item.type ?? 'task',
          priority: item.priority ?? state.meta.priority,
          owner: item.owner,
          project: state.meta.project,
          parent: id,
          labels: [`milestone:${id}`, ...(item.labels ?? [])],
          blocked_by: blocked.length > 0 ? blocked : undefined,
          done_when: [item.done_when ?? item.title],
          plan_item: `${id}#${item.key}`,
          review: item.review,
          ...(gate ? { gate } : {}),
          created_by: authors.get(item.key) ?? actor,
          created_at: stamp().at,
        },
        [item.body, serves, gate ? gateBody(gate) : ''].filter(Boolean).join('\n\n'),
        this.user.id_block ?? 0,
      );
      tasks.set(item.key, meta.id);
      writes.created.push({ key: item.key, id: meta.id });
    }
    const now = new Map(plan.items.map((i) => [i.key, i] as const));
    const stuck: string[] = [];
    for (const key of plan.diff) {
      const task = tasks.get(key);
      const marker = `${approval}#${key}`;
      if (!task || plan.skipped.includes(key)) continue;
      if (root.foldTask(task).planApplied.includes(marker)) continue;
      const old = before?.items.find((i) => i.key === key);
      const oldAfter = (old?.after ?? []).flatMap((k) => tasks.get(k) ?? []);
      const how = this.planChangeState(root, task, oldAfter);
      if (how === 'closed') {
        const { ms, at } = stamp();
        const body = `${key}: closed before the change applied`;
        root.appendEvent(
          id,
          { type: 'comment', plan_apply: marker, plan_skip: 'closed', body, actor, at },
          ms,
        );
        writes.skipped.push({ key, id: task });
        continue;
      }
      if (how !== 'ok') {
        stuck.push(`${task} (${key}) ${how}`);
        continue;
      }
      const next = now.get(key);
      const on = (next?.after ?? []).flatMap((k) => tasks.get(k) ?? []);
      let event: PlannedEvent;
      if (!next) {
        event = { type: 'park', body: `Removed from ${id}'s plan by ${approval}.` };
      } else if (old && old.owner !== next.owner) {
        const body = `${id}'s plan (${approval}) gives '${key}' to ${next.owner}.`;
        event = { type: 'handoff', to: next.owner, body, ...(on.length > 0 ? { on } : {}) };
      } else if (on.length > 0) {
        event = {
          type: 'block',
          on,
          body: `${id}'s plan (${approval}) changes what '${key}' waits for.`,
        };
      } else {
        event = {
          type: 'unblock',
          body: `${id}'s plan (${approval}) leaves '${key}' waiting for nothing.`,
        };
      }
      const { ms, at } = stamp();
      root.appendEvent(task, { ...event, plan_apply: marker, actor, at }, ms);
      writes.applied.push({ key, id: task, change: event.type });
    }
    if (stuck.length > 0) {
      throw new OpsError(
        `${id}'s plan change (${approval}) cannot reach ${stuck.join('; ')}: wait for the run or ` +
          `the review, or answer the question, then run swarmup plan apply ${id}`,
      );
    }
  }

  /**
   * Whether a plan change may touch a task (AO-0110): `ok` for `todo`, and for `blocked` on
   * exactly the tasks of its `after` keys with no question open; `closed` for done or parked;
   * else what holds it. An allow-list: a status added later is refused until it is named here.
   */
  private planChangeState(root: Root, task: string, after: readonly string[]): string {
    const v = this.freshView(root, task);
    if (v.status === 'done' || v.status === 'parked') return 'closed';
    if (v.status === 'todo') return 'ok';
    if (v.status !== 'blocked') return `is ${v.status}${v.claimedBy ? ` by ${v.claimedBy}` : ''}`;
    if (v.blockedOn.length === 0) return 'waits on a question';
    const planned = new Set(after);
    const same = v.blockedOn.length === planned.size && v.blockedOn.every((d) => planned.has(d));
    return same ? 'ok' : 'waits on tasks its plan did not set';
  }

  /** Refuses a plan change while another agent holds the milestone: the checker runs its check. */
  private refuseHeldMilestone(v: TaskView, ctx: ActCtx): void {
    const held = (v.status === 'claimed' || v.status === 'in-progress') && !v.stale;
    if (!held || v.claimedBy === ctx.actor) return;
    ctx.needForce(
      `${v.meta.id} is held by ${v.claimedBy ?? 'another agent'}, which runs its check; a plan ` +
        'change would end that claim: try again after the check',
    );
  }

  /** A warning per owner of `doc` that no configured agent answers to: its tasks wait for the role. */
  private planOwnerWarnings(doc: PlanDoc, ctx: ActCtx): void {
    for (const owner of new Set(doc.items.map((i) => i.owner))) {
      const why = this.unreachable(owner);
      if (why) ctx.warnings.push(`owner ${why}: its items wait until a role file defines it`);
    }
  }

  /**
   * `swarmup plan propose`: stores the first plan of a milestone as a `plan` event and sends the
   * milestone to the person for review. For the holder of the milestone's claim.
   */
  planPropose(ref: string, source: string, message = ''): PlanResult {
    assertNoSecret(source, message);
    return this.proposePlan(ref, (plan) => checkPlan(source, 'proposal', plan), message);
  }

  /**
   * `swarmup plan propose ID --workflow W`: proposes workflow `W` of the milestone's root,
   * compiled with `params`, as the milestone's first plan (W5). The plan event's note names the
   * workflow and the definition hash. Always a proposal, whatever the workflow's `approval`.
   */
  planProposeWorkflow(
    ref: string,
    workflow: string,
    opts: { params?: Record<string, string>; message?: string } = {},
  ): PlanResult {
    const { root } = this.resolve(ref);
    const compiled = this.compileFor(root, workflow, opts.params);
    const hash = loadDefinitions(root.dir).hash;
    const note = [opts.message?.trim(), `Workflow ${workflow} (definitions ${shortHash(hash)}).`]
      .filter(Boolean)
      .join('\n\n');
    assertNoSecret(note);
    return this.proposePlan(
      ref,
      (plan) => {
        validatePlan(compiled.doc, 'proposal', plan);
        return compiled.doc;
      },
      note,
    );
  }

  /** Workflow `id` of `root`, compiled for one start with the root's human (W5). */
  private compileFor(root: Root, id: string, params?: Record<string, string>): CompiledWorkflow {
    const human = root.config.human;
    if (!human) {
      throw new OpsError(
        `${root.name} names no human in config.yml, so its gates have no owner; set human: human:<name>`,
        2,
      );
    }
    return compileWorkflow(readWorkflow(root.dir, id), { params, human });
  }

  /**
   * `swarmup workflow start` (W5): creates a milestone from workflow `id` (its `task.md` records the
   * workflow and the definition hash) and proposes the compiled plan. When a person starts a
   * workflow with `approval: starter`, the start approves the plan too, and its tasks are created;
   * an agent's start, or a `proposal` workflow, waits for a person.
   */
  workflowStart(id: string, input: WorkflowStartInput = {}): WorkflowStartResult {
    const actor = this.requireActor();
    const root = input.root ? this.roots.find((r) => r.name === input.root) : this.defaultRoot();
    if (!root) throw new OpsError(`no root named '${input.root}'`, 2);
    if (root.isMirror)
      throw new OpsError(`${root.name} is a mirror; start the workflow in its own root`, 2);
    const compiled = this.compileFor(root, id, input.params);
    if (input.title !== undefined)
      compiled.milestone.title = input.title.trim() || compiled.milestone.title;
    const hash = loadDefinitions(root.dir).hash;
    const milestone = this.newTask(
      {
        title: compiled.milestone.title,
        type: MILESTONE_TYPE,
        doneWhen: [compiled.milestone.done_when],
        project: input.project,
        priority: input.priority,
        workflow: id,
        defsHash: hash,
      },
      root,
    );
    const ref = `${root.name}/${milestone.id}`;
    const note = [
      input.message?.trim(),
      `Started from workflow ${id} (definitions ${shortHash(hash)}).`,
    ]
      .filter(Boolean)
      .join('\n\n');
    const proposed = this.proposePlan(ref, () => compiled.doc, note, { started: true });
    const person = isHuman(actor) && !this.run;
    if (compiled.approval !== 'starter' || !person) return { milestone, compiled, proposed };
    const approved = this.planApprove(ref, {
      message: `Approved on start: workflow ${id} has approval: starter.`,
    });
    return { milestone, compiled, proposed, approved };
  }

  /** The root a person edits workflows in: the one named, else the default; never a mirror. */
  private workflowRoot(rootName: string | undefined): Root {
    const root = rootName ? this.roots.find((r) => r.name === rootName) : this.defaultRoot();
    if (!root) throw new OpsError(`no root named '${rootName}'`, 2);
    if (root.isMirror)
      throw new OpsError(`${root.name} is a mirror; edit workflows in its own root`, 2);
    return root;
  }

  /**
   * Writes workflow `id` (`workflows/<id>.yaml`) of a store from the app's editor: a person only.
   * The text must check (schema and a compile with sample values) and hold no secret. `create`
   * refuses a workflow that exists; `expect`, the text the editor started from, refuses a file
   * that changed since. swarmupd's sync commits the file like any other store change.
   */
  workflowSave(
    id: string,
    text: string,
    opts: { root?: string; expect?: string; create?: boolean } = {},
  ): { root: string; id: string; file: string } {
    const actor = this.requireActor();
    if (!isHuman(actor)) throw new OpsError(`only a person edits workflows; ${actor} cannot`);
    const root = this.workflowRoot(opts.root);
    const file = workflowFile(root.dir, id);
    const checked = checkWorkflowText(id, text, { file });
    const error = checked.problems.find((p) => p.severity === 'error');
    if (error) {
      throw new OpsError(
        `workflows/${id}.yaml would not check (line ${error.line}: ${error.message}); nothing was written`,
        1,
      );
    }
    assertNoSecret(text);
    return root.lock('workflows', () => {
      assertWorkflowUnchanged(file, id, opts);
      writeWorkflowFile(root, id, text);
      return { root: root.name, id, file };
    });
  }

  /** Deletes workflow `id` of a store: a person only; `expect` as in {@link workflowSave}. */
  workflowDelete(
    id: string,
    opts: { root?: string; expect?: string } = {},
  ): { root: string; id: string; file: string } {
    const actor = this.requireActor();
    if (!isHuman(actor)) throw new OpsError(`only a person deletes workflows; ${actor} cannot`);
    const root = this.workflowRoot(opts.root);
    const file = workflowFile(root.dir, id);
    return root.lock('workflows', () => {
      assertWorkflowUnchanged(file, id, opts);
      removeWorkflowFile(file);
      return { root: root.name, id, file };
    });
  }

  /**
   * Stores the first plan of a milestone as a `plan` event and sends the milestone to the person
   * for review. For the holder of the milestone's claim, a person, or the start that just created
   * the milestone (`started`).
   */
  private proposePlan(
    ref: string,
    plan: (state: PlanState | null) => PlanDoc,
    message: string,
    opts: { started?: boolean } = {},
  ): PlanResult {
    return this.planWrite(ref, {}, ({ id, v, ctx, write }) => {
      ctx.requireOpen('propose a plan for');
      if (v.plan?.approval) {
        throw new OpsError(
          `${id} has an approved plan: revise it with swarmup plan amend ${id} --kind change`,
        );
      }
      if (!ctx.holds && !opts.started) ctx.needHolder();
      if (v.plan?.pending) {
        throw new OpsError(
          `${id} already has a plan that waits for approval (${v.plan.pending.event}); the ` +
            `person approves it or sends it back first`,
        );
      }
      const doc = plan(v.plan);
      this.planOwnerWarnings(doc, ctx);

      write({ type: 'plan', body: planBody(doc, message) });
      const sum = minutesText(planMinutes(doc.items));
      const n = doc.items.length;
      write({
        type: 'review',
        to: ctx.human,
        body:
          `Plan for ${id}: ${n} item${n === 1 ? '' : 's'}, ${sum}. Approve it with ` +
          `\`swarmup plan approve ${id}\` (\`--file\` for an edited plan), or send it back with ` +
          `\`swarmup plan reject ${id} "note"\`; \`swarmup plan show ${id}\` prints it.`,
        ...(this.run ? { run: this.run } : {}),
      });
    });
  }

  /**
   * `swarmup plan amend`. `subtask` and `fix` add new items and apply at once: a `plan-amend`
   * event, then one task per item. `change` stores the full revised plan as a `plan` event with
   * its `base` and changes nothing until a person approves it.
   */
  planAmend(
    ref: string,
    kind: 'subtask' | 'fix' | 'change',
    source: string,
    message = '',
  ): PlanResult {
    assertNoSecret(source, message);
    return this.planWrite(ref, {}, ({ root, id, v, ctx, actor, writes, write }) => {
      ctx.requireOpen('amend the plan of');
      const plan = v.plan;
      if (!plan?.approval) {
        throw new OpsError(
          `${id} has no approved plan to amend; propose one with swarmup plan propose ${id}`,
        );
      }
      if (kind === 'fix') {
        // The checker, while it holds the milestone after a failed check.
        if (!(ctx.holds && v.owner === PLAN_CHECKER)) {
          ctx.needPrivilege(`only the checker that holds ${id} adds fix tasks to its plan`);
        }
        // Two rounds of fixes that did not pass mean the plan or the check is wrong (AO-0110,
        // "Closing"): the third failed check goes to the PM as a question, with no fix tasks.
        const failed = plan.failedChecks.length;
        if (failed >= PLAN_FIX_ROUNDS) {
          ctx.needPrivilege(
            `${id}'s check has failed ${failed} times since its plan was approved, and each ` +
              `time got fix tasks; a failed check after that adds none: ask with swarmup ask ` +
              `${id} "what failed each time; options: change done_when, add work, park" ` +
              `--recommend "your pick"`,
          );
        }
      } else {
        if (plan.planner !== actor) {
          ctx.needPrivilege(
            `only ${plan.planner ?? 'the planner'} or a person amends ${id}'s plan`,
          );
        }
        this.refuseHeldMilestone(v, ctx);
      }
      if (kind === 'change') {
        if (plan.pending) {
          throw new OpsError(
            `${id} already has a plan change that waits for approval (${plan.pending.event}); ` +
              'the person approves it or sends it back first',
          );
        }
        const doc = checkPlan(source, 'change', plan);
        refuseInPlaceEdits(plan.items, doc);
        const changes = planDiffLines(plan.items, doc.items);
        if (changes.length === 0) throw new OpsError('the file changes nothing in the plan');
        this.planOwnerWarnings(doc, ctx);
        const text = [message.trim(), `Changes to ${id}'s plan: ${changes.join('; ')}.`]
          .filter(Boolean)
          .join('\n\n');
        const to = ctx.human && ctx.human !== actor ? ctx.human : undefined;
        write({ type: 'plan', base: plan.head ?? undefined, to, body: planBody(doc, text) });
        return;
      }
      const doc = checkPlan(source, kind, plan);
      if (kind === 'subtask') {
        // Many small amendments cannot add up past the share: every subtask since the last
        // human approval counts, this file included.
        const approved = planMinutes(plan.items.filter((i) => i.origin === 'approve'));
        const added =
          planMinutes(plan.items.filter((i) => i.origin === 'subtask')) + planMinutes(doc.items);
        if (added > approved * PLAN_SUBTASK_SHARE) {
          throw new OpsError(
            `with these items the subtasks added since the last approval sum to ` +
              `${minutesText(added)}, more than 25 % of the approved ${minutesText(approved)}: ` +
              'use --kind change',
          );
        }
      }
      this.planOwnerWarnings(doc, ctx);
      write({ type: 'plan-amend', plan_kind: kind, body: planBody(doc, message) });
      this.applyLocked(root, id, actor, writes, null);
    });
  }

  /**
   * `swarmup plan approve`: a person approves the plan that waits, as proposed or as edited in
   * `source`. Under the milestone's lock and the locks of every task the change touches, it
   * checks those tasks' states, writes the `plan-approve` event, creates the tasks of new items
   * and writes one event per changed item.
   */
  planApprove(ref: string, opts: { source?: string; message?: string } = {}): PlanResult {
    assertNoSecret(opts.source, opts.message);
    return this.planWrite(ref, { pull: true }, ({ root, id, v, ctx, actor, writes, write }) => {
      ctx.requireOpen('approve the plan of');
      ctx.needPrivilege(`only a person approves a plan; ${id} waits for one`);
      const plan = v.plan;
      const pending = plan?.pending;
      if (!plan || !pending) throw new OpsError(`${id} has no plan that waits for approval`);
      if (pending.stale) {
        throw new OpsError(
          `plan changed since proposal: ${id}'s plan moved past ${pending.base ?? 'its base'}; ` +
            `propose the change again from swarmup plan show ${id} --yaml`,
        );
      }
      const proposed = readPlanBody(
        root.readEvents(id).find((e) => e.id === pending.event)?.body ?? '',
      );
      if (!proposed) throw new OpsError(`cannot read the plan in ${id}#${pending.event}`);
      const change = plan.approval !== null;
      const kind = change ? 'change' : 'proposal';
      const doc = opts.source ? checkPlan(opts.source, kind, plan) : proposed;
      if (!opts.source) validatePlan(doc, kind, plan);
      if (change) {
        this.refuseHeldMilestone(v, ctx);
        refuseInPlaceEdits(plan.items, doc);
      }
      this.planOwnerWarnings(doc, ctx);
      const edited = opts.source ? planDiffLines(proposed.items, doc.items) : [];
      const text = [
        opts.message?.trim(),
        edited.length > 0 ? `Edited before approval: ${edited.join('; ')}.` : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      const changed = change ? planChangedKeys(plan.items, doc.items) : [];
      const tasks = this.planTasks(root, id, changed);
      const afterOf = (key: string): string[] =>
        (plan.items.find((i) => i.key === key)?.after ?? []).flatMap((k) => tasks.get(k) ?? []);
      this.lockTasks(
        root,
        changed.flatMap((key) => tasks.get(key) ?? []),
        () => {
          const refused: string[] = [];
          for (const key of changed) {
            const task = tasks.get(key);
            if (!task) continue;
            const how = this.planChangeState(root, task, afterOf(key));
            if (how !== 'ok')
              refused.push(`${task} (${key}) ${how === 'closed' ? 'is closed' : how}`);
          }
          if (refused.length > 0) {
            throw new OpsError(
              `the change removes, reorders or reassigns items whose tasks it cannot touch: ` +
                `${refused.join('; ')}. Wait for the run or the review, answer the question, ` +
                'or keep those items as they are',
            );
          }
          write({ type: 'plan-approve', plan: pending.event, body: planBody(doc, text) });
          this.applyLocked(root, id, actor, writes, plan);
        },
      );
    });
  }

  /** `swarmup plan reject`: a person sends the plan that waits back to its planner with a note. */
  planReject(ref: string, note: string): PlanResult {
    if (!note.trim()) throw new OpsError('say what to change: swarmup plan reject ID "note"', 2);
    return this.planWrite(ref, {}, ({ id, v, ctx, write }) => {
      ctx.requireOpen('send back the plan of');
      ctx.needPrivilege(`only a person sends a plan back; ${id} waits for one`);
      const pending = v.plan?.pending;
      if (!pending) throw new OpsError(`${id} has no plan that waits for approval`);
      write({ type: 'plan-reject', plan: pending.event, to: pending.actor, body: note });
    });
  }

  // ---- Definition proposals (W6) ------------------------------------------------------------

  /**
   * `swarmup defs propose`: records a change to the definitions as variant `name` of the task's
   * store. The overlay in `dir` must pass the store's improvement policy (`may_change`, `frozen`,
   * the always-frozen agent keys) and the variant must check; then the folder is written to
   * `variants/<name>/` with a `proposal.json`, and a `defs-propose` event with the variant's hash
   * and a "Regressions addressed" section goes on the task. Refuses a store that already has
   * `max_open_proposals` proposals waiting.
   */
  defsPropose(ref: string, input: DefsProposeInput): DefsProposeResult {
    const actor = this.requireActor();
    const name = checkVariantName(input.name);
    const message = input.message.trim();
    if (!message) {
      throw new OpsError('say why: swarmup defs propose ID --dir DIR --name NAME -m "why"', 2);
    }
    assertNoSecret(message);
    const { root, id } = this.resolve(ref);
    if (root.isMirror) {
      throw new OpsError(`${root.name} is a mirror; propose in the project's own root`, 2);
    }
    let overlay: Map<string, string>;
    if (input.files) overlay = overlayFromFiles(input.files);
    else if (input.dir) overlay = overlayFrom(input.dir);
    else throw new OpsError('name the overlay: --dir DIR', 2);
    for (const text of overlay.values()) assertNoSecret(text);
    const task = root.readTask(id);
    const marked = (label: string): string[] => {
      const m = new RegExp(`^${label}: (.+)$`, 'm').exec(task.body);
      return m ? m[1]!.split(/[,\s]+/).filter(Boolean) : [];
    };
    return root.lock('defs-variants', () => {
      const base = loadDefinitions(root.dir);
      const policy = improvementPolicy(base.swarm);
      const open = listVariantNames(root.dir).filter((n) => readProposal(root.dir, n));
      if (open.length >= policy.max_open_proposals) {
        throw new OpsError(
          `${open.length} proposal(s) wait for a person in ${root.name} (${open.join(', ')}); ` +
            `max_open_proposals is ${policy.max_open_proposals}: a person promotes or rejects one first`,
        );
      }
      const refused = policyProblems(new Map(Object.entries(base.texts)), overlay, policy);
      if (refused.length > 0) {
        throw new OpsError(
          `the improvement policy refuses the overlay:\n- ${refused.join('\n- ')}`,
          1,
        );
      }
      const dir = writeVariantFiles(root.dir, name, overlay);
      try {
        const set = loadDefinitions(root.dir, { variant: name });
        const errors = set.problems.filter((p) => p.severity === 'error');
        if (errors.length > 0) {
          throw new OpsError(
            `the variant does not check:\n${errors.map((p) => formatProblem(p)).join('\n')}`,
            1,
          );
        }
        const agents = input.agents?.length
          ? input.agents
          : overlayAgents(overlay).length > 0
            ? overlayAgents(overlay)
            : marked('Agent');
        const scorers = input.scorers?.length ? input.scorers : marked('Scorers');
        const evidence = marked('Evidence');
        const files = [...overlay.keys()];
        const section = [
          '## Regressions addressed',
          '',
          `- Agents: ${agents.join(', ') || '(none named)'}`,
          `- Scorers: ${scorers.join(', ') || '(none named)'}`,
          ...(evidence.length > 0 ? [`- Evidence: ${evidence.join(', ')}`] : []),
        ].join('\n');
        const body = [
          message,
          /regressions addressed/i.test(message) ? '' : section,
          `Variant \`${name}\` (${shortHash(set.hash)}) on base ${shortHash(set.baseHash ?? '')}` +
            `, files: ${files.join(', ')}.`,
          `A person promotes it with \`swarmup defs promote ${name}\` or rejects it with ` +
            `\`swarmup defs reject ${name} -m "why"\`.`,
        ]
          .filter(Boolean)
          .join('\n\n');
        const res = this.act(
          `${root.name}/${id}`,
          (_v, ctx) => {
            ctx.requireOpen('propose a definition change on');
            return [{ type: 'defs-propose', variant: name, defs: shortHash(set.hash), body }];
          },
          { helperOk: true },
        );
        const meta: ProposalMeta = {
          task: `${root.name}/${id}`,
          agents,
          scorers,
          message,
          by: actor,
          at: new Date(this.now()).toISOString(),
          base: set.baseHash ?? '',
          hash: set.hash,
          ...(res.events[0] ? { event: res.events[0].id } : {}),
        };
        writeProposal(root.dir, name, meta);
        return { ...res, variant: name, root: root.name, dir, proposal: meta };
      } catch (err) {
        removeVariant(root.dir, name);
        throw err;
      }
    });
  }

  /** The root that holds variant `name`: the one `rootName` names, else the only one with it. */
  private variantRoot(name: string, rootName?: string): Root {
    checkVariantName(name);
    const roots = this.roots.filter((r) => !r.isMirror && (!rootName || r.name === rootName));
    if (rootName && roots.length === 0) throw new OpsError(`no root named '${rootName}'`, 2);
    const holders = roots.filter((r) => listVariantNames(r.dir).includes(name));
    if (holders.length === 0) throw new OpsError(`no variant '${name}'`, 2);
    if (holders.length > 1) {
      throw new OpsError(
        `variant '${name}' is in ${holders.map((r) => r.name).join(' and ')}; pass --root`,
        2,
      );
    }
    return holders[0]!;
  }

  /** A person's decision on a proposal: only a person promotes or rejects one. */
  private needPerson(what: string): string {
    const actor = this.requireActor();
    if (!isHuman(actor)) {
      throw new OpsError(`only a person ${what} a definition change; ${actor} cannot`);
    }
    return actor;
  }

  /**
   * `swarmup defs promote`: a person writes variant `name` onto the store's definition files,
   * records a `defs-promote` event with the hashes before and after on the linked task, and
   * removes the variant's folder.
   */
  defsPromote(
    name: string,
    opts: { root?: string; message?: string; force?: boolean } = {},
  ): DefsDecisionResult {
    this.needPerson('promotes');
    if (opts.message) assertNoSecret(opts.message);
    const root = this.variantRoot(name, opts.root);
    return root.lock('defs-variants', () => {
      const meta = readProposal(root.dir, name);
      // `improvement.requires` (W6): the benchmark a proposal must pass first, unless --force.
      const unmet = meta
        ? requiresProblems(
            improvementPolicy(loadDefinitions(root.dir).swarm),
            meta,
            loadDefinitions(root.dir, { variant: name }).hash,
          )
        : [];
      if (unmet.length > 0 && !opts.force) {
        throw new OpsError(
          `${name} does not meet improvement.requires:\n- ${unmet.join('\n- ')}\n` +
            'promote it anyway with --force, which the task records',
          1,
        );
      }
      const done = applyVariantToBase(root.dir, name);
      const files = [...done.written, ...done.removed.map((p) => `${p} (removed)`)];
      let events: OpsEvent[] = [];
      if (meta?.task) {
        const body = [
          opts.message?.trim(),
          `Promoted variant \`${name}\`: ${shortHash(done.from)} -> ${shortHash(done.to)}. ` +
            `Changed ${files.join(', ') || 'nothing'}.`,
          unmet.length > 0
            ? `Promoted with --force over improvement.requires: ${unmet.join('; ')}.`
            : meta?.benchmark?.state === 'done'
              ? `Benchmark: ${meta.benchmark.verdict ?? 'done'}, pass rate ${deltaPts(meta.benchmark.pass_delta)}.`
              : '',
        ]
          .filter(Boolean)
          .join('\n\n');
        events = this.act(meta.task, () => [
          {
            type: 'defs-promote',
            variant: name,
            defs_from: shortHash(done.from),
            defs_to: shortHash(done.to),
            body,
          },
        ]).events;
      }
      const { files: changed, ...applied } = done;
      // What `defs rollback` puts back.
      writePromoted(root.dir, {
        variant: name,
        ...(meta?.task ? { task: meta.task } : {}),
        by: this.requireActor(),
        at: new Date(this.now()).toISOString(),
        from: done.from,
        to: done.to,
        files: changed,
      });
      removeVariant(root.dir, name);
      const notes = meta?.task ? this.proposalNotes(meta) : [];
      return {
        variant: name,
        root: root.name,
        events,
        ...applied,
        ...(meta ? { proposal: meta } : {}),
        ...(notes.length > 0 ? { notes } : {}),
      };
    });
  }

  /**
   * `swarmup defs rollback`: a person puts back the definition files the last promote of variant
   * `name` changed, recorded as a `defs-rollback` event on the proposal's task. A file changed
   * since the promote needs `force`, since the rollback drops that change.
   */
  defsRollback(
    name: string,
    message: string,
    opts: { root?: string; force?: boolean } = {},
  ): DefsDecisionResult {
    const actor = this.needPerson('rolls back');
    if (!message.trim()) throw new OpsError('say why: swarmup defs rollback NAME -m "why"', 2);
    assertNoSecret(message);
    checkVariantName(name);
    const roots = this.roots.filter(
      (r) => !r.isMirror && (!opts.root || r.name === opts.root) && readPromoted(r.dir, name),
    );
    if (roots.length === 0) {
      throw new OpsError(
        `no promote of '${name}' is recorded${opts.root ? ` in ${opts.root}` : ''}`,
        2,
      );
    }
    if (roots.length > 1) {
      throw new OpsError(
        `'${name}' was promoted in ${roots.map((r) => r.name).join(' and ')}; pass --root`,
        2,
      );
    }
    const root = roots[0]!;
    return root.lock('defs-variants', () => {
      const done = rollbackPromoted(root.dir, name, { force: opts.force });
      const at = new Date(this.now()).toISOString();
      writePromoted(root.dir, { ...done.rec, rolled_back: { by: actor, at } });
      const files = [...done.written, ...done.removed.map((p) => `${p} (removed)`)];
      let events: OpsEvent[] = [];
      if (done.rec.task) {
        const body = [
          message.trim(),
          `Rolled back variant \`${name}\`: ${shortHash(done.from)} -> ${shortHash(done.to)}. ` +
            `Restored ${files.join(', ') || 'nothing'}.`,
        ].join('\n\n');
        events = this.act(done.rec.task, () => [
          {
            type: 'defs-rollback',
            variant: name,
            defs_from: shortHash(done.from),
            defs_to: shortHash(done.to),
            body,
          },
        ]).events;
      }
      return {
        variant: name,
        root: root.name,
        events,
        from: done.from,
        to: done.to,
        written: done.written,
        removed: done.removed,
      };
    });
  }

  /**
   * `swarmup defs reject`: a person turns variant `name` down with a note, recorded as a
   * `defs-reject` event on the linked task, and its folder goes.
   */
  defsReject(name: string, message: string, opts: { root?: string } = {}): DefsDecisionResult {
    this.needPerson('rejects');
    if (!message.trim()) throw new OpsError('say why: swarmup defs reject NAME -m "why"', 2);
    assertNoSecret(message);
    const root = this.variantRoot(name, opts.root);
    return root.lock('defs-variants', () => {
      const meta = readProposal(root.dir, name);
      let events: OpsEvent[] = [];
      if (meta?.task) {
        events = this.act(meta.task, () => [
          { type: 'defs-reject', variant: name, body: message.trim() },
        ]).events;
      }
      removeVariant(root.dir, name);
      return { variant: name, root: root.name, events, ...(meta ? { proposal: meta } : {}) };
    });
  }

  /**
   * swarmupd records the benchmark it ran of proposal `name` in its `proposal.json`, where
   * `defs promote` checks it against `improvement.requires`. Only swarmupd's improvement loop
   * (`opsd:improve`) records one: runs can't write `variants/`, and a person decides with promote.
   * False when the proposal is gone.
   */
  defsRecordBenchmark(name: string, rootName: string, bench: ProposalBenchmark): boolean {
    const actor = this.requireActor();
    if (actor !== IMPROVE_BENCH_ACTOR) {
      throw new OpsError(`only swarmupd records a proposal's benchmark; ${actor} cannot`);
    }
    const root = this.variantRoot(name, rootName);
    return root.lock('defs-variants', () => {
      const meta = readProposal(root.dir, name);
      if (!meta) return false;
      writeProposal(root.dir, name, { ...meta, benchmark: bench });
      return true;
    });
  }

  /** Every variant of the visible roots, with its hash, status, linked task and files. */
  variants(): Array<VariantInfo & { root: string }> {
    return this.scopedRoots()
      .filter((r) => !r.isMirror)
      .flatMap((r) => listVariants(r.dir).map((v) => ({ ...v, root: r.name })));
  }

  /** Every recorded promote of the visible roots, newest first, for **Roll back** in the app. */
  promotedChanges(): Array<PromotedSummary & { root: string }> {
    return this.scopedRoots()
      .filter((r) => !r.isMirror)
      .flatMap((r) => listPromoted(r.dir).map((p) => ({ ...p, root: r.name })))
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }

  /**
   * `swarmup plan apply`: finishes the incomplete applications of a milestone's plan and writes
   * nothing else. For anyone: it only finishes what an approval or amendment already recorded.
   */
  planApply(ref: string): PlanResult {
    return this.planWrite(ref, {}, () => {});
  }

  /**
   * The milestones whose plan has an incomplete application, as `root/id`: a key without a task,
   * or a changed key without its marker. swarmupd runs `planApply` on each.
   */
  planIncomplete(views: TaskView[] = this.views()): string[] {
    return views
      .filter((v) => v.meta.type === MILESTONE_TYPE && !v.archived)
      .filter((v) => (v.planMissing?.length ?? 0) + (v.planUnapplied?.length ?? 0) > 0)
      .map((v) => `${v.root}/${v.meta.id}`);
  }

  /** `swarmup plan show`: a milestone's plan with each item's task, status, estimate and time spent. */
  planShow(ref: string): PlanReport {
    const { root, id } = this.resolve(ref);
    const v = this.freshView(root, id);
    if (v.meta.type !== MILESTONE_TYPE) {
      throw new OpsError(
        `${id} is a ${v.meta.type}, not a milestone: only a milestone has a plan`,
        2,
      );
    }
    const plan = v.plan;
    const items = plan?.items ?? [];
    const tasks = this.planTasks(
      root,
      id,
      items.map((i) => i.key),
    );
    const row = (item: PlanItem & { origin?: PlanOrigin }): PlanRow => {
      const task = tasks.get(item.key);
      const s = task ? root.foldTask(task) : undefined;
      const spent = task
        ? root
            .readEvents(task)
            .reduce((sum, e) => sum + (e.type === 'run-end' ? (e.minutes ?? 0) : 0), 0)
        : undefined;
      return {
        key: item.key,
        title: item.title,
        owner: item.owner,
        after: item.after ?? [],
        estimate: item.estimate,
        ...(item.origin ? { origin: item.origin } : {}),
        ...(item.for ? { for: item.for } : {}),
        ...(item.review ? { review: item.review } : {}),
        ...(item.done_when ? { done_when: item.done_when } : {}),
        ...(item.type ? { type: item.type } : {}),
        ...(item.priority ? { priority: item.priority } : {}),
        ...(item.labels?.length ? { labels: item.labels } : {}),
        ...(item.body ? { body: item.body } : {}),
        ...(item.gate ? { gate: item.gate } : {}),
        ...(task && s ? { task, status: s.status, taskOwner: s.owner, spent } : {}),
      };
    };
    const rows = items.map(row);
    const pendingEvent = plan?.pending
      ? root.readEvents(id).find((e) => e.id === plan.pending!.event)
      : undefined;
    const pendingDoc = pendingEvent ? readPlanBody(pendingEvent.body) : null;
    const pending =
      plan?.pending && pendingDoc
        ? {
            event: plan.pending.event,
            actor: plan.pending.actor,
            stale: plan.pending.stale,
            ...(plan.pending.base ? { base: plan.pending.base } : {}),
            ...(pendingDoc.notes ? { notes: pendingDoc.notes } : {}),
            items: pendingDoc.items.map(row),
            minutes: planMinutes(pendingDoc.items),
            changes: plan.approval ? planDiffLines(items, pendingDoc.items) : [],
          }
        : null;
    const missing = v.planMissing ?? [];
    const unapplied = v.planUnapplied ?? [];
    const failedIds = new Set(plan?.failedChecks ?? []);
    const failedChecks = (failedIds.size > 0 ? root.readEvents(id) : [])
      .filter((e) => failedIds.has(e.id))
      .map((e) => ({
        event: e.id,
        actor: e.actor,
        at: e.at,
        keys: readPlanBody(e.body)?.items.map((i) => i.key) ?? [],
        note: planNote(e.body),
      }));
    // The starting point of a revision: the effective plan's own values, so it passes the checks.
    const source: PlanDoc | null = plan?.approval
      ? { items: items.map(({ origin: _origin, ...item }) => item) }
      : pendingDoc;
    return {
      id,
      root: root.name,
      title: v.meta.title,
      ...(v.criteria?.[0] ? { doneWhen: criterionWhat(v.criteria[0]) } : {}),
      status: v.status,
      approval: plan?.approval ?? null,
      planner: plan?.planner ?? null,
      items: rows,
      minutes: items.reduce((sum, i) => sum + estimateMinutes(i.estimate), 0),
      spent: rows.reduce((sum, r) => sum + (r.spent ?? 0), 0),
      pending,
      incomplete: missing.length + unapplied.length > 0 ? { missing, unapplied } : null,
      failedChecks,
      fixRounds: PLAN_FIX_ROUNDS,
      yaml: source ? planYaml(source) : '',
    };
  }

  /**
   * The progress of every live milestone that has a plan, from `planShow`, so the board's card
   * (`4/7 done, 9 h of 14 h`) and `swarmup plan show` say the same numbers.
   */
  planProgress(): PlanProgress[] {
    const out: PlanProgress[] = [];
    for (const v of this.allViews()) {
      if (v.meta.type !== MILESTONE_TYPE || !v.plan) continue;
      const p = this.planShow(`${v.root}/${v.meta.id}`);
      out.push({
        root: p.root,
        id: p.id,
        title: p.title,
        total: p.items.length,
        done: p.items.filter((r) => r.status === 'done').length,
        parked: p.items.filter((r) => r.status === 'parked').length,
        minutes: p.minutes,
        spent: p.spent,
        pending: p.pending ? { items: p.pending.items.length, minutes: p.pending.minutes } : null,
      });
    }
    return out;
  }

  /**
   * Moves done and parked tasks untouched for `days` days to `archive/tasks/`. `list --all`,
   * `show` and dependency checks still find them; `reopen` moves a task back.
   */
  archive(opts: { days?: number; dryRun?: boolean } = {}): string[] {
    const actor = this.requireActor();
    if (!isHuman(actor) && !isOrchestrator(actor) && !this.force) {
      throw new OpsError(
        'only a human or the orchestrator archives tasks (use --force to override)',
      );
    }
    const days = opts.days ?? 30;
    if (!Number.isFinite(days) || days < 0) throw new OpsError(`bad --days '${days}'`, 2);
    const cutoff = this.now() - days * 86_400_000;
    const moved: string[] = [];
    for (const r of this.roots) {
      for (const s of r.states()) {
        const id = s.meta.id;
        if (!archivable(s.status, s.updatedAt, cutoff)) continue;
        // The index may be stale: fold again under the task lock before moving anything.
        const ok = opts.dryRun
          ? true
          : r.lock(`task-${id}`, () => {
              if (r.isArchived(id) || !r.hasTask(id)) return false;
              const now = r.foldTask(id);
              if (!archivable(now.status, now.updatedAt, cutoff)) return false;
              r.archiveTask(id);
              return true;
            });
        if (ok) moved.push(this.roots.length > 1 ? `${r.name}/${id}` : id);
      }
    }
    return moved;
  }

  // ---- Findings and the KB -------------------------------------------------------------------

  /**
   * Files a finding as a new task of type `finding`; with `task`, links it from that task. A task
   * of the root with a near-identical title, open or closed, is named in the body as a possible
   * duplicate for whoever triages it (`similar`); the finding is filed either way.
   */
  finding(input: NewTaskInput & { task?: string }): {
    meta: TaskMeta;
    linked?: OpsEvent;
    similar?: string[];
  } {
    const from = input.task ? this.resolve(input.task) : undefined;
    // A linked finding lives in its source task's root, so the plain id in the link is unique,
    // and belongs to its project, so swarmupd counts work on both against one project.
    const project =
      input.project?.trim() ||
      (from ? this.projectOfTask(`${from.root.name}/${from.id}`) : undefined);
    const root = from?.root ?? this.defaultRoot();
    const similar = this.similarTasks(root, input.title);
    const body = similar.length
      ? [
          input.body?.trim(),
          `Possible duplicate of ${similar.join('; ')}. Park this one as a duplicate if it is the same work.`,
        ]
          .filter(Boolean)
          .join('\n\n')
      : input.body;
    const meta = this.newTask({ ...input, body, type: 'finding', project }, from?.root);
    const found = similar.length ? { similar } : {};
    if (!from) return { meta, ...found };
    const res = this.act(`${from.root.name}/${from.id}`, () => [
      { type: 'finding', ref: meta.id, body: meta.title },
    ]);
    return { meta, linked: res.events[0], ...found };
  }

  /** Up to 3 tasks of `root` whose title likely names the same work, as `ID (status) "title"`. */
  private similarTasks(root: Root, title: string): string[] {
    const out: string[] = [];
    for (const id of root.listTaskIds()) {
      let other: string;
      try {
        other = root.readTask(id).meta.title;
      } catch {
        continue;
      }
      if (!likelyDuplicate(title, other)) continue;
      out.push(`${id} (${root.foldTask(id).status}) "${other}"`);
      if (out.length === 3) break;
    }
    return out;
  }

  /** Writes a learn note to `kb/<topic>/<slug>.md`; with `task`, adds a learn event to it. */
  learn(input: { topic: string; title: string; body: string; task?: string; tags?: string[] }): {
    note: KbNote;
    linked?: OpsEvent;
  } {
    const actor = this.requireActor();
    const title = input.title.trim();
    if (!title) throw new OpsError('a learn note needs a title', 2);
    if (!input.body.trim()) throw new OpsError('a learn note needs a body (-m or --body-file)', 2);
    assertNoSecret(title, input.body, ...(input.tags ?? []));
    const from = input.task ? this.resolve(input.task) : undefined;
    const root = from?.root ?? this.defaultRoot();
    const note = writeNote(
      root,
      {
        title,
        topic: input.topic,
        author: actor,
        created_at: new Date(this.now()).toISOString(),
        task: from?.id,
        tags: input.tags && input.tags.length > 0 ? input.tags : undefined,
      },
      input.body,
    );
    if (!from) return { note };
    const res = this.act(`${from.root.name}/${from.id}`, () => [
      { type: 'learn', ref: note.ref, body: note.title },
    ]);
    return { note, linked: res.events[0] };
  }

  /** Searches learn notes in every root. */
  kb(words: string[] = [], topic?: string): KbHit[] {
    return searchNotes(
      this.roots.flatMap((r) => readNotes(r, topic)),
      words,
    );
  }

  /**
   * Learn notes in every root that may apply to a task (see `relatedNotes`), each with the ref
   * `swarmup kb --read` takes: `<root>/<topic>/<slug>` when another root has the same note ref.
   * Task titles in every root weigh the words, so ones that name half the tasks count for little.
   */
  taskNotes(ref: string, limit?: number): { ref: string; title: string; score: number }[] {
    const shown = this.showEvents(ref);
    const at = this.resolve(ref);
    // The decision log is canonical in prompts (AO-0109): a decisions note that a record covering
    // this task names as its source is left out, before the limit, so another note takes its
    // place. Most roots hold no decisions: nothing more is read then.
    const recorded =
      listDecisionIds(at.root).length > 0
        ? (() => {
            const { entries, tasks } = decisionLog(at.root, this.now());
            return recordedNoteSlugs(entries, taskScope(tasks, at.id));
          })()
        : new Set<string>();
    const all = this.roots
      .flatMap((root) => readNotes(root))
      .filter(
        (n) => !(n.root === at.root.name && n.topic === DECISIONS_TOPIC && recorded.has(n.slug)),
      );
    if (all.length === 0) return [];
    const seen = new Map<string, number>();
    for (const note of all) seen.set(note.ref, (seen.get(note.ref) ?? 0) + 1);
    const corpus = this.list().map((task) => task.meta.title);
    const task = { title: shown.meta.title, body: shown.body };
    return relatedNotes(all, task, { limit, corpus }).map((hit) => ({
      ref: (seen.get(hit.note.ref) ?? 0) > 1 ? `${hit.note.root}/${hit.note.ref}` : hit.note.ref,
      title: hit.note.title,
      score: hit.score,
    }));
  }

  /**
   * Searches tasks (id, title, description, thread), learn notes, channel posts and votes in
   * every root. Words must all match; `agent:`, `status:`, `project:`, `type:`, `priority:`,
   * `root:`, `is:open|closed` and `in:tasks|notes|posts|votes` narrow it (see `parseQuery`).
   */
  search(q: string, opts: { limit?: number } = {}): SearchHit[] {
    return this.searchResult(q, opts).hits;
  }

  /**
   * `search` with whether it is partial: the request reached its fixed work budget
   * (`SEARCH_WORK`) and some items were not searched.
   */
  searchResult(q: string, opts: { limit?: number } = {}): SearchResult {
    // The sources read through a shared, bounded cache, so a repeated search reads only what
    // changed; each source loads only when the query can match its kind, within its share of
    // the request's budget.
    const query = parseQuery(q);
    // `root:` narrows the roots before any source work, so other roots cost nothing.
    const roots =
      query.root.length === 0
        ? this.roots
        : this.roots.filter((r) => query.root.includes(r.name.toLowerCase()));
    const budget = searchBudget(wantedKinds(query).length, roots.length);
    const hits = runSearch(
      searchSources(roots, this.now(), budget, this.mergeRoots()),
      query,
      opts.limit,
    );
    return { hits, partial: budget.partial };
  }

  /**
   * How often each learn note in every root was read or shown in a run prompt (AO-0152), from the
   * records that `recordNoteRead` and `recordNotesShown` write. The window is the last `days` days
   * (default 30); a note is stale when it was neither read nor shown in the window and it is older
   * than the window. `trackedSince` and `shownSince` are the oldest read and shown records, since
   * nothing before them was counted. Listing only: nothing is pruned.
   */
  kbUsage(opts: { days?: number; topic?: string } = {}): {
    since: string;
    trackedSince?: string;
    shownSince?: string;
    notes: NoteUsage[];
  } {
    const days = opts.days ?? 30;
    if (!Number.isFinite(days) || days < 0) throw new OpsError(`bad --days '${days}'`, 2);
    const since = this.now() - days * 86_400_000;
    const notes = this.roots.flatMap((r) => readNotes(r, opts.topic));
    const reads = this.roots.flatMap((r) => readReads(r));
    const shown = this.roots.flatMap((r) => readShown(r));
    const oldest = (recs: { at: string }[]) =>
      recs.reduce<string | undefined>(
        (min, r) => (!min || Date.parse(r.at) < Date.parse(min) ? r.at : min),
        undefined,
      );
    const trackedSince = oldest(reads);
    const shownSince = oldest(shown);
    return {
      since: new Date(since).toISOString(),
      ...(trackedSince ? { trackedSince } : {}),
      ...(shownSince ? { shownSince } : {}),
      notes: noteUsage(notes, reads, since, shown),
    };
  }

  /**
   * Records that the prompt of a run of `actor` listed `notes` (AO-0152), one record per root
   * that has any of them. Whoever builds the prompt calls this, with the task the run works on
   * and its run id when known. Like a read, it is no task event and changes no state.
   */
  recordNotesShown(
    notes: KbNote[],
    opts: { actor: string; task?: string; run?: string },
  ): KbShown[] {
    const task = opts.task ? this.resolve(opts.task) : undefined;
    const out: KbShown[] = [];
    for (const root of this.roots) {
      const refs = notes.filter((n) => n.root === root.name).map((n) => n.ref);
      if (refs.length === 0) continue;
      out.push(
        writeShown(
          root,
          {
            actor: opts.actor,
            refs,
            ...(task ? { task: task.id } : {}),
            ...(task && task.root.name !== root.name ? { task_root: task.root.name } : {}),
            ...(opts.run ? { run: opts.run } : {}),
          },
          this.now(),
        ),
      );
    }
    return out;
  }

  /**
   * Learn notes that keep mattering (W6, see `promotionCandidates`), in every root, each with the
   * ref `swarmup kb --read` takes (`<root>/<topic>/<slug>` when another root has the same ref).
   * With `agent`, only the notes for that agent. Listing only: nothing changes.
   */
  kbPromote(
    opts: {
      days?: number;
      minShown?: number;
      minReads?: number;
      topic?: string;
      agent?: string;
    } = {},
  ): { since: string; days: number; candidates: Array<PromoteCandidate & { ref: string }> } {
    const days = opts.days ?? PROMOTE_DAYS;
    if (!Number.isFinite(days) || days < 0) throw new OpsError(`bad --days '${days}'`, 2);
    for (const [k, v] of [
      ['--shown', opts.minShown],
      ['--reads', opts.minReads],
    ] as const) {
      if (v !== undefined && (!Number.isInteger(v) || v < 1)) {
        throw new OpsError(`bad ${k} '${v}': use a whole number of at least 1`, 2);
      }
    }
    const now = this.now();
    const all = this.roots.flatMap((r) => readNotes(r));
    const seen = new Map<string, number>();
    for (const note of all) seen.set(note.ref, (seen.get(note.ref) ?? 0) + 1);
    const topic = opts.topic ? kbTopic(opts.topic) : undefined;
    const candidates = promotionCandidates(
      all,
      this.roots.flatMap((r) => readReads(r, { from: now - days * 86_400_000 })),
      this.roots.flatMap((r) => readShown(r, { from: now - days * 86_400_000 })),
      {
        now,
        days,
        ...(opts.minShown ? { minShown: opts.minShown } : {}),
        ...(opts.minReads ? { minReads: opts.minReads } : {}),
      },
    )
      .filter(
        (c) => (!topic || c.note.topic === topic) && (!opts.agent || c.for.includes(opts.agent)),
      )
      .map((c) => ({
        ...c,
        ref: (seen.get(c.note.ref) ?? 0) > 1 ? `${c.note.root}/${c.note.ref}` : c.note.ref,
      }));
    return { since: new Date(now - days * 86_400_000).toISOString(), days, candidates };
  }

  /**
   * `swarmup kb archive`: a person moves learn notes to `kb/.archive/<topic>/<slug>.md` (W6), with
   * who, when and why in each note's frontmatter. Search, run prompts and usage counts skip the
   * archive. Every ref is checked before any note moves. Refuses an agent, a run and a mirror.
   */
  kbArchive(refs: string[], why: string): ArchivedNote[] {
    const actor = this.requireActor();
    if (!isHuman(actor)) throw new OpsError(`only a person archives learn notes; ${actor} cannot`);
    if (this.run) throw new OpsError('a run cannot archive learn notes; a person does it');
    const reason = why.trim();
    if (!reason) throw new OpsError('say why: swarmup kb archive TOPIC/SLUG... -m "why"', 2);
    assertNoSecret(reason);
    if (refs.length === 0)
      throw new OpsError('name the notes: swarmup kb archive TOPIC/SLUG...', 2);
    const notes = [
      ...new Map(refs.map((ref) => this.kbNote(ref)).map((n) => [n.file, n])).values(),
    ];
    const at = new Date(this.now()).toISOString();
    const out: ArchivedNote[] = [];
    for (const note of notes) {
      const root = this.roots.find((r) => r.name === note.root)!;
      if (root.isMirror) {
        throw new OpsError(`${root.name} is a mirror; archive ${note.ref} in its own root`, 2);
      }
    }
    for (const note of notes) {
      const root = this.roots.find((r) => r.name === note.root)!;
      out.push(root.lock('kb', () => archiveNote(root, note, { by: actor, at, why: reason })));
    }
    return out;
  }

  /**
   * The learn notes a proposal folds in (W6): the refs on `Notes:` lines of its task and of its
   * message that still name a note. A person archives them after the promote.
   */
  private proposalNotes(meta: ProposalMeta): string[] {
    let body = '';
    try {
      const at = this.resolve(meta.task);
      body = at.root.readTask(at.id).body;
    } catch {
      // The task may be gone; the message may still name notes.
    }
    const refs = new Set<string>();
    for (const text of [body, meta.message]) {
      for (const m of text.matchAll(/^Notes: (.+)$/gm)) {
        // Refs may be in code font or end a sentence.
        for (const word of m[1]!.split(/[,\s]+/)) {
          const ref = word.replace(/^`+|[`.;:]+$/g, '');
          if (ref.includes('/')) refs.add(ref);
        }
      }
    }
    return [...refs].filter((ref) => {
      try {
        this.kbNote(ref);
        return true;
      } catch {
        return false;
      }
    });
  }

  /** One note by `<topic>/<slug>` or `<root>/<topic>/<slug>`. */
  kbNote(ref: string): KbNote {
    const parts = ref.replace(/\.md$/, '').split('/');
    const [rootName, topic, slug] = parts.length === 3 ? parts : [undefined, parts[0], parts[1]];
    if (!topic || !slug) throw new OpsError(`bad note '${ref}': use <topic>/<slug>`, 2);
    const roots = rootName ? this.roots.filter((r) => r.name === rootName) : this.roots;
    const found = roots.flatMap((r) => readNotes(r, topic)).filter((n) => n.slug === slug);
    if (found.length === 0) throw new OpsError(`no note ${ref}`, 2);
    if (found.length > 1) {
      throw new OpsError(`${ref} exists in several roots; write <root>/${ref}`, 2);
    }
    return found[0]!;
  }

  /**
   * The recorded decisions that name `note` as their source (AO-0109), newest first, each with
   * its scope and the records that replaced it. Only a note of the `decisions` topic has any.
   */
  noteRecords(note: KbNote): LogEntry[] {
    if (note.topic !== DECISIONS_TOPIC) return [];
    return this.roots
      .filter((r) => r.name === note.root && listDecisionIds(r).length > 0)
      .flatMap((r) => noteRecords(decisionLog(r, this.now()).entries, note.slug))
      .filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i);
  }

  /**
   * Records that the acting id read `note`, in the note's root, for the replay (AO-0186). Only a
   * read made while the actor has a task in progress counts, so browsing outside work leaves no
   * trace; the record names that task when it is the only one, or the one this run holds.
   * Returns null when nothing was recorded.
   */
  recordNoteRead(note: KbNote): KbRead | null {
    if (!this.actor) return null;
    const actor = this.actor;
    const root = this.roots.find((r) => r.name === note.root);
    if (!root) return null;
    let active = this.allViews().filter(
      (v) => v.claimedBy === actor && v.status === 'in-progress' && !v.stale,
    );
    if (active.length === 0) return null;
    if (active.length > 1 && this.run) {
      const run = this.run;
      const mine = active.filter(
        (v) => this.roots.find((r) => r.name === v.root)?.claimRecord(v.meta.id).run === run,
      );
      if (mine.length > 0) active = mine;
    }
    const task = active.length === 1 ? active[0] : undefined;
    return writeRead(
      root,
      {
        actor,
        ref: note.ref,
        ...(task ? { task: task.meta.id } : {}),
        ...(task && task.root !== root.name ? { task_root: task.root } : {}),
      },
      this.now(),
    );
  }

  // ---- Attachments ---------------------------------------------------------------------------

  /** Copies attachments mentioned in `text` into the root whose task will contain that text. */
  private copyAttachmentsTo(root: Root, text: string): void {
    for (const name of attachmentRefs(text)) {
      if (findAttachment([root], name)) continue;
      const source = findAttachment(this.roots, name);
      if (source) copyAttachment(root, source);
    }
  }

  /**
   * Stores an image for text that refers to it: in the root of `task` when given (comments and
   * answers), else in `root` when given, else in the default root.
   */
  attach(data: Uint8Array, opts: { task?: string; root?: Root; alt?: string } = {}): Attachment {
    this.requireActor();
    const root = opts.task ? this.resolve(opts.task).root : (opts.root ?? this.defaultRoot());
    return saveAttachment(root, data, { alt: opts.alt, now: this.now() });
  }

  /** An attachment by file name, from whichever visible root holds it. */
  attachment(name: string): Attachment {
    const a = findAttachment(this.roots, name);
    if (!a) throw new OpsError(`no attachment ${name}`, 2);
    return a;
  }

  /** The attachments that `texts` refer to and that a visible root holds, in order of mention. */
  attachmentsIn(...texts: string[]): Attachment[] {
    const names = [...new Set(texts.flatMap((t) => attachmentRefs(t)))];
    return names.flatMap((n) => findAttachment(this.roots, n) ?? []);
  }

  // ---- Channels ------------------------------------------------------------------------------

  /** Posts to a channel in the default root. `@id` in the text and `to` become mentions. */
  post(channel: string, text: string, opts: { to?: string[]; task?: string } = {}): ChannelMessage {
    const actor = this.requireActor();
    if (!text.trim()) throw new OpsError('a message needs text', 2);
    assertNoSecret(text);
    const name = assertChannel(channel);
    for (const t of opts.to ?? []) assertOwner(t);
    const mentions = [...new Set([...findMentions(text), ...(opts.to ?? [])])];
    const task = opts.task ? this.resolve(opts.task).id : undefined;
    const nowMs = this.now();
    return postMessage(
      this.defaultRoot(),
      name,
      {
        actor,
        at: new Date(nowMs).toISOString(),
        mentions: mentions.length > 0 ? mentions : undefined,
        task,
        body: text,
      },
      nowMs,
    );
  }

  /** Creates a channel in the default root, with what it is for. */
  createChannel(channel: string, description = ''): ChannelInfo {
    const actor = this.requireActor();
    assertNoSecret(description);
    const name = assertChannel(channel);
    const existing = this.channels().find((c) => c.name === name);
    if (existing) throw new OpsError(`channel #${name} exists`, 2);
    return writeChannel(this.defaultRoot(), name, {
      description: description.trim() || undefined,
      created_by: actor,
      created_at: new Date(this.now()).toISOString(),
    });
  }

  /**
   * Messages in a channel across roots, oldest first, each with its root. `root` reads one root
   * only. `around` returns the `limit` messages centred on that message id instead of the newest.
   */
  channel(
    name: string,
    opts: { after?: string; limit?: number; root?: string; around?: string } = {},
  ): RootedPost[] {
    const roots = opts.root ? this.roots.filter((r) => r.name === opts.root) : this.roots;
    if (opts.root && roots.length === 0) throw new OpsError(`no root '${opts.root}'`, 2);
    const all = roots
      .flatMap((r) =>
        readChannel(r, name, { after: opts.after }).map((m) => ({ ...m, root: r.name })),
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.root < b.root ? -1 : 1));
    if (opts.around !== undefined) {
      const at = all.findIndex((m) => m.id === opts.around);
      if (at < 0) throw new OpsError(`no message ${opts.around} in #${assertChannel(name)}`, 2);
      const asked = opts.limit ?? Number.NaN;
      const n = Number.isFinite(asked) && asked > 0 ? Math.floor(asked) : all.length;
      const start = Math.max(0, Math.min(at - Math.floor(n / 2), all.length - n));
      return all.slice(start, start + n);
    }
    return opts.limit !== undefined ? all.slice(-opts.limit) : all;
  }

  /**
   * Everything that happened across roots, newest first: task events (with the task's title and
   * project), archived tasks included, and channel posts. The newest `limit` items (default 200,
   * at most 1000); `activityPage` pages and filters.
   */
  activity(opts: { limit?: number } = {}): ActivityItem[] {
    const limit = Number.isFinite(opts.limit) ? opts.limit : 200;
    return activityPage(this.roots, { limit }).items;
  }

  /**
   * One page of the activity feed: `q` filters it (see `parseActivityQuery`), `before` is the
   * `next` of the page before. Every task is read, archived ones too: an event's time is not
   * bounded by its task's `updatedAt` (push ordering can put an older clock after a newer one).
   */
  activityPage(opts: ActivityOptions = {}): ActivityPage {
    return activityPage(this.roots, opts);
  }

  /**
   * The replay timeline (see `buildTimeline`) of every root, or of `root`, narrowed to `project`
   * when given, for the window `from` to `to` (ms; `to` defaults to now). Archived tasks count.
   * A closed task whose last event is more than a day before `from` is not read: the day covers
   * events that sync placed after newer ones.
   */
  timeline(
    opts: {
      root?: string;
      project?: string;
      from?: number;
      to?: number;
      maxGapMs?: number;
      clipMs?: number;
      graph?: boolean;
    } = {},
  ): Timeline {
    const to = opts.to ?? this.now();
    const roots = opts.root ? this.roots.filter((r) => r.name === opts.root) : this.scopedRoots();
    if (opts.root && roots.length === 0) throw new OpsError(`no root named '${opts.root}'`, 2);
    const tasks: TimelineTask[] = [];
    const ids = new Set<string>();
    for (const root of roots) {
      const project = opts.project ? root.projectName(opts.project) : undefined;
      for (const s of [...root.states(), ...root.archivedStates()]) {
        const ref = `${root.name}/${s.meta.id}`;
        if (ids.has(ref)) continue;
        if (project !== undefined && s.meta.project !== project) continue;
        if (Date.parse(s.meta.created_at) >= to) continue;
        const closed = !OPEN_STATUSES.has(s.status);
        const quiet = opts.from !== undefined && Date.parse(s.updatedAt) < opts.from - 86_400_000;
        if (closed && quiet) continue;
        ids.add(ref);
        const events = root.readEvents(s.meta.id);
        // A folded state has the latest type; the timeline wants the type at the window's end.
        const filedType = events.some((e) => e.type === 'retype')
          ? root.readTask(s.meta.id).meta.type
          : undefined;
        tasks.push({
          root: root.name,
          meta: s.meta,
          events,
          ...(filedType ? { filedType } : {}),
        });
      }
    }
    const names = new Set(roots.map((r) => r.name));
    const decisions = this.decisions({ all: true }).filter(
      (d) =>
        names.has(d.root) &&
        (!opts.project || (d.meta.task !== undefined && ids.has(`${d.root}/${d.meta.task}`))),
    );
    // Note reads count when they are in a root of the timeline; with a project, only reads made
    // while working a task of that project.
    const reads = roots
      .flatMap((r) => readReads(r, { from: opts.from, to }))
      .filter((r) => !opts.project || (r.task && ids.has(`${r.task_root ?? r.root}/${r.task}`)));
    return buildTimeline(tasks, decisions, {
      from: opts.from,
      to,
      maxGapMs: opts.maxGapMs,
      clipMs: opts.clipMs,
      graph: opts.graph,
      reads,
    });
  }

  channels(): ChannelInfo[] {
    const byName = new Map<string, ChannelInfo>();
    for (const c of this.roots.flatMap((r) => listChannels(r))) {
      const prev = byName.get(c.name);
      if (!prev) {
        byName.set(c.name, { ...c });
      } else {
        prev.messages += c.messages;
        prev.description ??= c.description;
        if (c.last && (!prev.last || c.last > prev.last)) prev.last = c.last;
      }
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---- Votes and decisions -------------------------------------------------------------------

  resolveDecision(ref: string): { root: Root; id: string } {
    const slash = ref.indexOf('/');
    const rootName = slash > 0 ? ref.slice(0, slash) : undefined;
    const id = parseDecisionId(slash > 0 ? ref.slice(slash + 1) : ref);
    if (!id) throw new OpsError(`bad decision id '${ref}': use D-0001`, 2);
    const roots = rootName ? this.roots.filter((r) => r.name === rootName) : this.roots;
    const matches = roots.filter((r) => hasDecision(r, id));
    if (matches.length === 0) throw new OpsError(`no decision ${id}`, 2);
    if (matches.length > 1) {
      throw new OpsError(`${id} exists in several roots; write <root>/${id}`, 2);
    }
    return { root: matches[0]!, id };
  }

  propose(input: ProposeInput): DecisionMeta {
    const actor = this.requireActor();
    const question = input.question.trim();
    if (!question) throw new OpsError('a vote needs a question', 2);
    const options = input.options.map((o) => o.trim()).filter(Boolean);
    if (options.length < 2) throw new OpsError('a vote needs at least two options', 2);
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
      throw new OpsError('options must differ', 2);
    }
    assertNoSecret(question, input.body, ...options);
    const voters = (input.voters ?? []).map((v) => assertOwner(v));
    const quorum = input.quorum ?? defaultQuorum(voters);
    if (!Number.isInteger(quorum) || quorum < 1) throw new OpsError(`bad quorum '${quorum}'`, 2);
    const fixed = voters.length > 0 && voters.every((v) => !isWildcard(v));
    if (fixed && quorum > voters.length) {
      throw new OpsError(`quorum ${quorum} is more than the ${voters.length} voters`, 2);
    }
    if (!fixed && !input.deadline) {
      throw new OpsError(
        'a vote open to anyone or to a group (claude:*, *:engineer) needs --deadline, or it never closes',
        2,
      );
    }
    const from = input.task ? this.resolve(input.task) : undefined;
    const root = from?.root ?? this.defaultRoot();
    return createDecision(
      root,
      {
        question,
        options,
        voters: voters.length > 0 ? voters : undefined,
        quorum,
        deadline: input.deadline ? parseWhen(input.deadline, this.now()) : undefined,
        task: from?.id,
        created_by: actor,
        created_at: new Date(this.now()).toISOString(),
      },
      input.body ?? '',
      this.user.id_block ?? 0,
      mirrorCopies(root, this.roots, this.user),
    );
  }

  decision(ref: string): Decision {
    const { root, id } = this.resolveDecision(ref);
    return readDecision(root, id, this.now());
  }

  /**
   * Votes in every root; open ones unless `all`. Recorded decisions are not votes: they are in
   * the log ({@link decisionLog}).
   */
  decisions(opts: { all?: boolean } = {}): Decision[] {
    const nowMs = this.now();
    return this.roots
      .flatMap((r) => listDecisionIds(r).map((id) => readDecisionFiles(r, id, nowMs)))
      .filter((d) => d.meta.kind !== 'record')
      .filter((d) => opts.all || d.tally.state !== 'decided');
  }

  /**
   * The decision log (AO-0109): recorded decisions and decided votes, newest first. With `task`,
   * only what is in force for that task, from the root that holds it; else every root (or the
   * selected one), without the superseded ones unless `all`.
   */
  decisionLog(filter: LogFilter = {}): LogEntry[] {
    if (filter.task) {
      const { root, id } = this.resolve(filter.task);
      const { entries, tasks } = decisionLog(root, this.now());
      return inForce(entries, taskScope(tasks, id));
    }
    const out: LogEntry[] = [];
    for (const root of this.scopedRoots()) {
      const project = filter.project?.trim() ? root.projectName(filter.project.trim()) : undefined;
      for (const e of decisionLog(root, this.now()).entries) {
        if (!filter.all && e.state === 'superseded') continue;
        // A tree's project is the project of its top task: the tree may reach into others.
        const applies =
          project === undefined ||
          (e.scope === 'project' ? e.project === undefined : false) ||
          e.project === project;
        if (applies) out.push(e);
      }
    }
    return out.sort((a, b) => (a.at !== b.at ? (a.at < b.at ? 1 : -1) : 0));
  }

  /** The acting id, when it may record decisions at all: a person or the PM. Else exit 1. */
  assertRecorder(): string {
    const actor = this.requireActor();
    if (!isHuman(actor) && !isPm(actor)) {
      throw new OpsError(
        `${actor} cannot record a decision: a person records one, or the PM with --source naming ` +
          "what a person wrote. Put your own choices in your finishing command; tell the PM about a person's " +
          'decision that is not in the log with `swarmup comment ID "..." --to <pm>`',
      );
    }
    return actor;
  }

  /**
   * Records a decision a person made (`swarmup decision`). A person records any decision. The PM
   * records only what a person wrote: `source` names a task event by a person or a message a
   * person wrote in the PM chat. Other agents cannot record: their technical choices go in
   * finishing commands, so the log holds only what a person decided.
   */
  recordDecision(input: RecordInput): RecordResult {
    return this.writeRecord(input);
  }

  /** Imports the historical Markdown decision tables. The preview and the write use one plan. */
  importDecisionTable(input: TableDecisionImportInput): DecisionImportResult {
    const project = input.project.trim();
    if (!project) throw new OpsError('decision --import needs --project P', 2);
    const candidates: ImportCandidate[] = readDecisionTable(input.file).map((row) => ({
      label: row.source,
      source: row.source,
      text: row.text,
      body: row.body,
      createdAt: row.createdAt,
      duplicate: 'source-text',
      ...(!row.text
        ? { skip: 'empty decision' }
        : !row.createdAt
          ? { skip: 'no date in the row or its headings' }
          : [...row.text].length > DECISION_TEXT_MAX
            ? {
                skip: `too long (${[...row.text].length} characters; maximum ${DECISION_TEXT_MAX})`,
              }
            : {}),
    }));
    return this.importRecords(candidates, project, Boolean(input.dryRun));
  }

  /** Imports `kb/decisions/` of the selected root, after validating every mapping. */
  importDecisionNotes(input: NoteDecisionImportInput): DecisionImportResult {
    const root = this.defaultRoot();
    const notes = readNotes(root, DECISIONS_TOPIC).sort((a, b) => a.slug.localeCompare(b.slug));
    const except = new Set((input.except ?? []).map((slug) => slug.trim()).filter(Boolean));
    const bySlug = new Map(notes.map((note) => [note.slug, note]));
    const mapped = new Map<string, { supersedes: string[]; narrows: string[] }>();
    const add = (mapping: NoteMapping, kind: 'supersedes' | 'narrows'): void => {
      const note = bySlug.get(mapping.slug);
      if (!note)
        throw new OpsError(`--${kind}-note ${mapping.slug}: no decisions note with that slug`, 2);
      if (except.has(mapping.slug)) {
        throw new OpsError(`--${kind}-note ${mapping.slug}: the note is excluded by --except`, 2);
      }
      if ([...note.title].length > DECISION_TEXT_MAX) {
        throw new OpsError(
          `--${kind}-note ${mapping.slug}: the note title is too long to import`,
          2,
        );
      }
      const entry = mapped.get(mapping.slug) ?? { supersedes: [], narrows: [] };
      entry[kind].push(...mapping.decisions);
      mapped.set(mapping.slug, entry);
    };
    for (const mapping of input.supersedes ?? []) add(mapping, 'supersedes');
    for (const mapping of input.narrows ?? []) add(mapping, 'narrows');
    const candidates: ImportCandidate[] = notes.map((note) => {
      const relation = mapped.get(note.slug);
      const source = `kb/decisions/${note.slug}.md`;
      const count = [...note.title].length;
      const author = note.author.trim() || 'unknown';
      return {
        label: note.slug,
        source,
        text: note.title.trim(),
        body: [`**Learn note author:** ${author}`, note.body].filter(Boolean).join('\n\n'),
        createdAt: Number.isNaN(Date.parse(note.created_at))
          ? undefined
          : new Date(note.created_at).toISOString(),
        task: note.task,
        duplicate: 'source',
        supersedes: relation?.supersedes,
        narrows: relation?.narrows,
        ...(except.has(note.slug)
          ? { skip: 'excluded by --except' }
          : count > DECISION_TEXT_MAX
            ? { skip: `too long (${count} characters; maximum ${DECISION_TEXT_MAX})` }
            : !note.created_at || Number.isNaN(Date.parse(note.created_at))
              ? { skip: 'no valid created_at date' }
              : {}),
      };
    });
    return this.importRecords(candidates, input.project, Boolean(input.dryRun));
  }

  /** Validates a whole import before creating its first append-only record. */
  private importRecords(
    candidates: ImportCandidate[],
    project: string | undefined,
    dryRun: boolean,
  ): DecisionImportResult {
    const actor = this.requireActor();
    const root = this.defaultRoot();
    const namedProject = project?.trim() ? root.projectName(project.trim()) : undefined;
    const { entries, tasks } = decisionLog(root, this.now());
    const existing = entries.filter((entry) => entry.kind === 'record');
    const planned: Array<{
      candidate: ImportCandidate;
      scope: ScopeOf;
      supersedes: LogEntry[];
      narrows: LogEntry[];
      notes: string[];
    }> = [];
    const items: DecisionImportItem[] = [];

    const target = (ref: string, flag: string): LogEntry => {
      const slash = ref.indexOf('/');
      if (slash > 0 && ref.slice(0, slash) !== root.name) {
        throw new OpsError(
          `${flag} ${ref}: an imported note replaces decisions of its own root (${root.name})`,
          2,
        );
      }
      const id = parseDecisionId(slash > 0 ? ref.slice(slash + 1) : ref);
      if (!id) throw new OpsError(`bad decision id '${ref}' in ${flag}: use D-0001`, 2);
      const entry = entries.find((value) => value.id === id);
      if (entry) return entry;
      throw new OpsError(
        hasDecision(root, id)
          ? `${flag} ${id}: it is a vote without an outcome, so it is not in the log`
          : `${flag} ${id}: no decision ${id} in root '${root.name}'`,
        2,
      );
    };

    for (const candidate of candidates) {
      if (candidate.skip) {
        items.push({
          label: candidate.label,
          source: candidate.source,
          status: 'skipped',
          reason: candidate.skip,
          ...(candidate.text ? { text: candidate.text.trim() } : {}),
        });
        continue;
      }
      const duplicate = existing.find(
        (entry) =>
          entry.source === candidate.source &&
          (candidate.duplicate === 'source' || entry.text === candidate.text.trim()),
      );
      const text = decisionLine(candidate.text, 'shorten the source row or note title');
      if (!candidate.createdAt || Number.isNaN(Date.parse(candidate.createdAt))) {
        throw new OpsError(`${candidate.label}: the imported decision has no valid date`, 2);
      }
      assertNoSecret(text, candidate.body);
      const supersedes = [...new Set(candidate.supersedes ?? [])].map((id) =>
        target(id, `--supersedes-note ${candidate.label}`),
      );
      const narrows = [...new Set(candidate.narrows ?? [])].map((id) =>
        target(id, `--narrows-note ${candidate.label}`),
      );
      const both = supersedes.find((old) => narrows.some((narrow) => narrow.id === old.id));
      if (both) {
        throw new OpsError(
          `${candidate.label}: ${both.id} is in --supersedes-note and --narrows-note; pick one`,
          2,
        );
      }
      const scope: ScopeOf = {
        scope: 'project',
        project: namedProject,
        ...(candidate.task ? { task: candidate.task } : {}),
      };
      const notes: string[] = [];
      for (const old of supersedes) {
        const relation = scopeRelation(scope, old, tasks);
        if (relation === 'inside') {
          throw new OpsError(
            `--supersedes-note ${candidate.label}=${old.id}: ${scopeText(scope)} is inside ` +
              `${scopeText(old)}; use --narrows-note ${candidate.label}=${old.id}`,
            2,
          );
        }
        if (relation === 'disjoint') {
          throw new OpsError(
            `--supersedes-note ${candidate.label}=${old.id}: ${scopeText(scope)} and ` +
              `${scopeText(old)} can never share a task`,
            2,
          );
        }
        if (relation === 'overlap') {
          notes.push(
            `still in force outside ${scopeText(scope)}: ${old.id} remains in ` +
              `${scopeText(old)} for tasks the imported record does not cover`,
          );
        }
      }
      for (const old of narrows) {
        const relation = scopeRelation(scope, old, tasks);
        if (relation !== 'inside') {
          throw new OpsError(
            relation === 'disjoint'
              ? `--narrows-note ${candidate.label}=${old.id}: ${scopeText(scope)} and ${scopeText(old)} can never share a task`
              : `--narrows-note ${candidate.label}=${old.id}: ${scopeText(scope)} is not strictly inside ${scopeText(old)}`,
            2,
          );
        }
        notes.push(
          `still in force outside ${scopeText(scope)}: ${old.id} remains in ${scopeText(old)}`,
        );
      }
      if (duplicate) {
        items.push({
          label: candidate.label,
          source: candidate.source,
          status: 'skipped',
          reason: `already imported as ${duplicate.id}`,
          text,
        });
        continue;
      }
      planned.push({ candidate: { ...candidate, text }, scope, supersedes, narrows, notes });
    }

    for (const plan of planned) {
      const { candidate, scope, supersedes, narrows, notes } = plan;
      let id: string | undefined;
      if (!dryRun) {
        id = createDecision(
          root,
          {
            kind: 'record',
            question: candidate.text,
            options: [],
            scope: scope.scope,
            project: scope.project,
            task: candidate.task,
            source: candidate.source,
            supersedes: supersedes.length ? supersedes.map((entry) => entry.id) : undefined,
            narrows: narrows.length ? narrows.map((entry) => entry.id) : undefined,
            imported_by: actor,
            created_by: 'human:dawid',
            created_at: candidate.createdAt!,
          },
          candidate.body,
          this.user.id_block ?? 0,
          mirrorCopies(root, this.roots, this.user),
        ).id;
      }
      items.push({
        label: candidate.label,
        source: candidate.source,
        status: dryRun ? 'would-import' : 'imported',
        ...(id ? { id } : {}),
        text: candidate.text,
        body: candidate.body,
        created_at: candidate.createdAt,
        scope: scopeText(scope),
        ...(supersedes.length ? { supersedes: supersedes.map((entry) => entry.id) } : {}),
        ...(narrows.length ? { narrows: narrows.map((entry) => entry.id) } : {}),
        ...(notes.length ? { notes } : {}),
      });
    }
    return { root: root.name, dry_run: dryRun, items };
  }

  /**
   * The acting id, when it may mark a decision on its own event (`--decision`): a person. A mark
   * says what the writer of the event decides, and the PM records only what a person wrote, so
   * its own event is no source. Else exit 1.
   */
  assertMarker(): string {
    const actor = this.assertRecorder();
    if (!isHuman(actor)) {
      throw new OpsError(
        `${actor} cannot mark a decision on its own event: --decision records what the writer ` +
          'decides, and only a person decides. Record what a person wrote with ' +
          '`swarmup decision "one line" --source ID#<event id>` or `--source chat:<message id>`',
      );
    }
    return actor;
  }

  /**
   * Writes a record. With `pending`, it is the mark of an event about to be written: that event
   * is the source, its task the default tree, and its time the record's.
   */
  private writeRecord(input: RecordInput, pending?: PendingEvent): RecordResult {
    const actor = pending ? this.assertMarker() : this.assertRecorder();
    const human = isHuman(actor);
    const text = decisionLine(
      input.text,
      pending ? 'the message holds the discussion' : 'put the context in -m or --body-file',
    );
    assertNoSecret(text, input.body);
    if (input.scope !== undefined && input.scope !== 'project' && input.scope !== 'tree') {
      throw new OpsError(`bad --scope '${input.scope}': use project or tree`, 2);
    }

    // The source: a task event, a PM chat message, or a file.
    let source = pending ? `${pending.task}#${pending.event}` : input.source?.trim() || undefined;
    let event: { root: Root; task: string; ev: OpsEvent } | undefined;
    let chat: ChatSourceMessage | undefined;
    if (pending) {
      // The event does not exist yet: there is nothing to look up.
    } else if (source && /^chat:/i.test(source)) {
      const mid = source.slice(5).trim();
      if (!mid) throw new OpsError('--source chat: needs a message id, as chat:<id>', 2);
      if (!input.chat || input.chat.id !== mid) {
        throw new OpsError(`no message ${mid} in the PM chat on this machine`, 2);
      }
      const why = chatSourceRefusal(input.chat);
      if (why) throw new OpsError(`chat message ${mid} cannot be the source: ${why}`, 2);
      if (Number.isNaN(Date.parse(input.chat.at))) {
        throw new OpsError(`chat message ${mid} has no time`, 2);
      }
      assertNoSecret(input.chat.text);
      chat = input.chat;
      source = `chat:${mid}`;
    } else if (source) {
      const m = EVENT_SOURCE.exec(source);
      if (m) {
        const at = this.resolve(m[1]!);
        const want = m[2]!.replace(/\.+$/, '').toUpperCase();
        const found = at.root
          .readEvents(at.id)
          .filter((e) => e.id === want || (want.length >= 6 && e.id.startsWith(want)));
        if (found.length !== 1) {
          throw new OpsError(
            found.length === 0
              ? `${at.id} has no event ${m[2]}: see \`swarmup show ${at.id} --ids\``
              : `${m[2]} matches ${found.length} events of ${at.id}: write the whole event id`,
            2,
          );
        }
        event = { root: at.root, task: at.id, ev: found[0]! };
        source = `${at.id}#${found[0]!.id}`;
      } else if (/[\r\n]/.test(source) || source.length > 300) {
        throw new OpsError('--source is one line: ID#<event id>, a file, or chat:<message id>', 2);
      }
    }
    if (!human) {
      if (!event && !chat) {
        throw new OpsError(
          `${actor} records a decision only with --source naming what a person wrote: a task event ` +
            '(ID#<event id>, from `swarmup show ID --ids`) or a PM chat message (chat:<message id>)',
        );
      }
      if (event && !isHuman(event.ev.actor)) {
        throw new OpsError(
          `${source} was written by ${event.ev.actor}, not by a person: ${actor} records only what a person wrote`,
        );
      }
    }

    const named = input.task ? this.resolve(input.task) : undefined;
    if (named && event && named.root !== event.root) {
      throw new OpsError(`--task ${named.id} and --source ${source} are in different roots`, 2);
    }
    const rootName = input.root?.trim();
    const byName = rootName ? this.roots.find((r) => r.name === rootName) : undefined;
    if (rootName && !byName) {
      const names = this.roots.map((r) => r.name).join(', ');
      throw new OpsError(`no root named '${rootName}': use one of ${names}`, 2);
    }
    const root = named?.root ?? pending?.root ?? event?.root ?? byName ?? this.defaultRoot();
    const { entries, tasks } = decisionLog(root, this.now());

    // One message can hold two decisions, so only the same message with the same text is a repeat.
    if (chat) {
      const same = entries.find(
        (e) => e.kind === 'record' && e.source === source && e.text === text,
      );
      if (same) {
        return {
          root: root.name,
          meta: readDecisionFiles(root, same.id, this.now()).meta,
          existing: true,
          warnings: [],
        };
      }
    }

    const target = (ref: string, flag: string): LogEntry => {
      const slash = ref.indexOf('/');
      if (slash > 0 && ref.slice(0, slash) !== root.name) {
        throw new OpsError(
          `${flag} ${ref}: a decision replaces decisions of its own root (${root.name})`,
          2,
        );
      }
      const id = parseDecisionId(slash > 0 ? ref.slice(slash + 1) : ref);
      if (!id) throw new OpsError(`bad decision id '${ref}' in ${flag}: use D-0001`, 2);
      const e = entries.find((x) => x.id === id);
      if (e) return e;
      throw new OpsError(
        hasDecision(root, id)
          ? `${flag} ${id}: it is a vote without an outcome, so it is not in the log`
          : `${flag} ${id}: no decision ${id} in root '${root.name}'`,
        2,
      );
    };
    const supersedes = [...new Set(input.supersedes ?? [])].map((r) => target(r, '--supersedes'));
    const narrows = [...new Set(input.narrows ?? [])].map((r) => target(r, '--narrows'));
    const both = supersedes.find((s) => narrows.includes(s));
    if (both) throw new OpsError(`${both.id} is in --supersedes and --narrows: pick one`, 2);

    const scope = this.recordScope(root, tasks, {
      scope: input.scope as DecisionScope | undefined,
      project: input.project?.trim() ? root.projectName(input.project.trim()) : undefined,
      task: named?.id ?? pending?.task ?? event?.task,
      supersedes,
    });
    const warnings: string[] = [];
    const mine = scopeText(scope);
    for (const old of supersedes) {
      const rel = scopeRelation(scope, old, tasks);
      if (rel === 'inside') {
        throw new OpsError(
          `--supersedes ${old.id}: ${mine} is inside its scope (${scopeText(old)}), so this is an ` +
            `exception to it, not a replacement: use --narrows ${old.id}`,
          2,
        );
      }
      if (rel === 'disjoint') {
        throw new OpsError(
          `--supersedes ${old.id}: ${mine} and its scope (${scopeText(old)}) can never share a task`,
          2,
        );
      }
      if (rel === 'overlap') {
        const tree = [...tasks.keys()]
          .map((id) => taskScope(tasks, id))
          .filter((t) => covers(old, t));
        if (!tree.some((t) => covers(scope, t))) {
          warnings.push(
            `no task under ${old.task} is in project ${scope.project} now, so ${old.id} stays in ` +
              'force for all of them; it is replaced only for tasks of that project in the tree',
          );
        }
      }
    }
    for (const old of narrows) {
      const rel = scopeRelation(scope, old, tasks);
      if (rel === 'inside') continue;
      throw new OpsError(
        rel === 'disjoint'
          ? `--narrows ${old.id}: ${mine} and its scope (${scopeText(old)}) can never share a task`
          : `--narrows ${old.id}: an exception needs a scope strictly inside ${scopeText(old)}, and ` +
              `${mine} is not: use --supersedes ${old.id}, or a smaller scope (--scope tree --task ID)`,
        2,
      );
    }

    // A quoted source carries its author and time: the effective date is when the person said it.
    const quoted = chat
      ? { by: chat.from!, at: new Date(chat.at).toISOString() }
      : event && !human
        ? { by: event.ev.actor, at: event.ev.at }
        : undefined;
    const by = quoted?.by ?? actor;
    const body = [chat ? chatQuote(chat) : '', input.body?.trim() ?? '']
      .filter(Boolean)
      .join('\n\n');
    const meta = createDecision(
      root,
      {
        kind: 'record',
        question: text,
        options: [],
        scope: scope.scope,
        project: scope.project,
        task: scope.task,
        source,
        supersedes: supersedes.length > 0 ? supersedes.map((s) => s.id) : undefined,
        narrows: narrows.length > 0 ? narrows.map((s) => s.id) : undefined,
        recorded_by: by === actor ? undefined : actor,
        created_by: by,
        created_at: quoted?.at ?? pending?.at ?? new Date(this.now()).toISOString(),
      },
      body,
      this.user.id_block ?? 0,
      mirrorCopies(root, this.roots, this.user),
    );
    return { root: root.name, meta, existing: false, warnings };
  }

  /**
   * The scope of a new record. Named parts win: `--scope`, then `--project` (a project scope),
   * then the task (its tree). With `--supersedes` and neither `--scope` nor `--project`, the
   * record takes the widest scope among the decisions it supersedes: a replacement covers what
   * it replaces unless the person narrows it on purpose. Without any of these it covers the root.
   */
  private recordScope(
    root: Root,
    tasks: Map<string, ScopeTask>,
    given: { scope?: DecisionScope; project?: string; task?: string; supersedes: LogEntry[] },
  ): ScopeOf {
    const { project, task } = given;
    const ofTask = task ? tasks.get(task)?.project : undefined;
    let scope = given.scope;
    if (!scope && !project && given.supersedes.length > 0) {
      const olds = given.supersedes;
      const projects = olds.filter((o) => o.scope === 'project');
      if (projects.some((o) => o.project === undefined)) return { scope: 'project', task };
      const names = [...new Set(projects.map((o) => o.project!))];
      if (names.length === 1) return { scope: 'project', project: names[0], task };
      const widest = olds.find((o) =>
        olds.every((x) => ['same', 'covers'].includes(scopeRelation(o, x, tasks))),
      );
      if (names.length > 1 || !widest) {
        throw new OpsError(
          `--supersedes names decisions with scopes that none of them covers ` +
            `(${olds.map((o) => `${o.id}: ${scopeText(o)}`).join('; ')}): name the new scope with ` +
            '--scope and --project or --task',
          2,
        );
      }
      return { scope: 'tree', project: widest.project, task: widest.task };
    }
    scope ??= project ? 'project' : task ? 'tree' : 'project';
    if (scope === 'tree') {
      if (!task) {
        throw new OpsError(
          '--scope tree needs --task ID, the top of the tree (or a --source that is a task event)',
          2,
        );
      }
      if (project && project !== ofTask) {
        throw new OpsError(
          `--scope tree covers ${task} and the tasks below it, whatever their project; ` +
            `${task} is in project ${ofTask ?? root.projectName()}, not ${project}: drop --project, or use --scope project`,
          2,
        );
      }
      return { scope, project: ofTask, task };
    }
    return { scope, project: project ?? ofTask, task };
  }

  /** Decisions a person should look at; `swarmup doctor` reports them. */
  decisionProblems(): DecisionProblem[] {
    const out: DecisionProblem[] = [];
    const nowMs = this.now();
    for (const root of this.roots) {
      for (const id of listDecisionIds(root)) {
        const d = readDecisionFiles(root, id, nowMs);
        if (!unforcedOutcomes(d)) continue;
        const list = d.outcomes.map((o) => `${o.choice} by ${o.decided_by}`).join(', then ');
        out.push({
          root: root.name,
          id,
          kind: 'outcomes',
          detail: `decided ${d.outcomes.length} times without --force (${list}); the newest stands: ${d.outcome!.choice}`,
        });
      }
      out.push(...this.missingSources(root, nowMs));
      for (const copy of mirrorCopies(root, this.roots, this.user)) {
        for (const f of decisionConflicts(root, copy)) {
          const [id, ...file] = f.split('/');
          out.push({
            root: root.name,
            id: id!,
            kind: 'conflict',
            detail: `${file.join('/')} differs between the project root (${root.dir}) and its Master Repo copy (${copy.dir}); the mirror merges neither`,
          });
        }
      }
    }
    return out;
  }

  /**
   * Records of a root whose source is a task event that does not exist: a mark whose event write
   * failed after the record was written, or an event that was removed. An event that carries the
   * record's id in `decision` counts as the source under any id: a sync gives an unpushed event a
   * new id to order it after the remote's, and the record, written once, keeps the old one.
   */
  private missingSources(root: Root, nowMs: number): DecisionProblem[] {
    const out: DecisionProblem[] = [];
    const events = new Map<string, OpsEvent[] | null>();
    for (const id of listDecisionIds(root)) {
      const m = readDecisionFiles(root, id, nowMs).meta;
      const src = m.kind === 'record' && m.source ? EVENT_SOURCE.exec(m.source) : null;
      if (!src) continue;
      const slash = src[1]!.indexOf('/');
      // A source in another root is not this root's to check.
      if (slash > 0 && src[1]!.slice(0, slash) !== root.name) continue;
      const task = slash > 0 ? src[1]!.slice(slash + 1) : src[1]!;
      if (!events.has(task)) events.set(task, root.hasTask(task) ? root.readEvents(task) : null);
      const evs = events.get(task);
      if (evs?.some((e) => e.id === src[2] || e.decision === id)) continue;
      out.push({
        root: root.name,
        id,
        kind: 'source',
        detail: evs
          ? `its source ${m.source} does not exist: ${task} has no such event, so the event of this mark was not written or was removed`
          : `its source ${m.source} does not exist: root '${root.name}' has no task ${task}`,
      });
    }
    return out;
  }

  /**
   * The recorded decisions the events of a task carry, by event id: a mark written with
   * `--decision`, and a record that names the event as its source (`swarmup decision --source`).
   */
  eventMarks(ref: string): Map<string, EventMark[]> {
    const { root, id } = this.resolve(ref);
    const out = new Map<string, EventMark[]>();
    // Most roots hold few decisions or none: `swarmup show` then reads nothing more.
    if (listDecisionIds(root).length === 0) return out;
    const records = decisionLog(root, this.now()).entries.filter((e) => e.kind === 'record');
    if (records.length === 0) return out;
    const events = root.readEvents(id);
    for (const r of [...records].reverse()) {
      const src = r.source ? EVENT_SOURCE.exec(r.source) : null;
      const quoted = src && src[1]!.split('/').pop() === id ? src[2] : undefined;
      // The event's own `decision` field comes first: it holds after a sync renamed the event.
      const ev = events.find((e) => e.decision === r.id) ?? events.find((e) => e.id === quoted);
      if (!ev) continue;
      const mark: EventMark = {
        id: r.id,
        text: r.text,
        scope: scopeText(r),
        by: r.by,
        ...(r.recorded_by ? { recorded_by: r.recorded_by } : {}),
      };
      out.set(ev.id, [...(out.get(ev.id) ?? []), mark]);
    }
    return out;
  }

  /** Casts the actor's ballot. Ballots are final. */
  vote(ref: string, choice: string, reason = ''): Decision {
    const actor = this.requireActor();
    assertNoSecret(reason);
    const { root, id } = this.resolveDecision(ref);
    return root.lock(`decision-${id}`, () => {
      const d = readDecisionFiles(root, id, this.now());
      if (d.meta.kind === 'record')
        throw new OpsError(`${id} is a recorded decision, not a vote`, 2);
      if (d.outcome) throw new OpsError(`${id} is decided: ${d.outcome.choice}`);
      if (d.meta.deadline && Date.parse(d.meta.deadline) <= this.now()) {
        throw new OpsError(`voting on ${id} closed at ${d.meta.deadline}`);
      }
      if (d.ballots.some((b) => b.actor === actor)) {
        throw new OpsError(`${actor} already voted on ${id}; ballots are final`);
      }
      if (!mayVote(d.meta, actor)) {
        throw new OpsError(
          `${actor} is not a voter on ${id} (${(d.meta.voters ?? []).join(', ')})`,
        );
      }
      const opt = matchOption(d.meta.options, choice);
      writeBallot(root, id, {
        actor,
        at: new Date(this.now()).toISOString(),
        choice: opt,
        body: reason,
      });
      return readDecision(root, id, this.now());
    });
  }

  /**
   * Records the outcome. A human may decide at any time; anyone else only when the vote is ready
   * and the choice is the leading option. Ties and missing quorum go to the human.
   *
   * An outcome is a new file and is never edited: a human's redecision with `--force` adds one
   * marked `forced`, and the newest outcome is the vote's result. `scope` stores the scope the
   * decision log gives the vote (`project` or `tree`), in place of the one it derives from the
   * vote's task.
   */
  decide(ref: string, choice: string, reason = '', opts: { scope?: string } = {}): Decision {
    const actor = this.requireActor();
    assertNoSecret(reason);
    if (opts.scope !== undefined && opts.scope !== 'project' && opts.scope !== 'tree') {
      throw new OpsError(`bad --scope '${opts.scope}': use project or tree`, 2);
    }
    const { root, id } = this.resolveDecision(ref);
    const d = root.lock(`decision-${id}`, () => {
      const cur = readDecisionFiles(root, id, this.now());
      if (cur.meta.kind === 'record') {
        throw new OpsError(
          `${id} is a recorded decision, not a vote: replace it with \`swarmup decision "..." --supersedes ${id}\``,
          2,
        );
      }
      if (opts.scope === 'tree' && !cur.meta.task) {
        throw new OpsError(`${id} has no task to be the top of a tree: use --scope project`, 2);
      }
      if (cur.outcome && !(this.force && isHuman(actor))) {
        throw new OpsError(`${id} is decided: ${cur.outcome.choice} (a human can use --force)`);
      }
      const opt = matchOption(cur.meta.options, choice);
      if (!isHuman(actor)) {
        const t = cur.tally;
        if (t.state === 'tie' || t.state === 'no-quorum') {
          throw new OpsError(`${id} ended in ${t.state}; the human decides`);
        }
        if (t.state !== 'ready') throw new OpsError(`${id} is still open; voting goes on`);
        if (t.leaders[0] !== opt) {
          throw new OpsError(`the vote on ${id} chose '${t.leaders[0]}', not '${opt}'`);
        }
      }
      // A project scope takes the project of the vote's task; without a task it is the root.
      const task = cur.meta.task;
      const project =
        opts.scope === 'project' && task && root.hasTask(task)
          ? root.readTask(task).meta.project
          : undefined;
      writeOutcome(
        root,
        id,
        {
          choice: opt,
          decided_by: actor,
          at: new Date(this.now()).toISOString(),
          forced: cur.outcome ? true : undefined,
          scope: opts.scope as DecisionScope | undefined,
          project,
          body: reason,
        },
        this.now(),
      );
      return readDecisionFiles(root, id, this.now());
    });
    // A vote can outlive its task; the outcome stands without a comment then.
    if (d.meta.task && root.hasTask(d.meta.task)) {
      const why = reason ? `. ${reason}` : '';
      const text = `Decision ${id} (${d.meta.question}): ${d.outcome!.choice}${why}`;
      const to = d.meta.created_by === actor ? undefined : d.meta.created_by;
      this.act(`${root.name}/${d.meta.task}`, () => [{ type: 'comment', to, body: text }]);
    }
    return d;
  }

  // ---- Repeating tasks (AO-0142) -------------------------------------------------------------

  /** Finds the root of a repeat named `name` or `root/name`. */
  resolveRepeat(ref: string): { root: Root; name: string } {
    const slash = ref.indexOf('/');
    const rootName = slash > 0 ? ref.slice(0, slash) : undefined;
    const name = assertRepeatName(slash > 0 ? ref.slice(slash + 1) : ref);
    const roots = rootName ? this.roots.filter((r) => r.name === rootName) : this.roots;
    if (rootName && roots.length === 0) throw new OpsError(`no root named '${rootName}'`, 2);
    const matches = roots.filter((r) => hasRepeat(r, name));
    if (matches.length === 0) throw new OpsError(`no repeat '${name}'`, 2);
    if (matches.length > 1)
      throw new OpsError(`'${name}' exists in several roots; write <root>/${name}`, 2);
    return { root: matches[0]!, name };
  }

  /**
   * Adds a repeat, or with `replace` changes the one of that name. Each firing creates approved
   * work, so only a human or the orchestrator manages repeats.
   */
  saveRepeat(input: RepeatInput, opts: { replace?: boolean } = {}): RepeatView {
    const actor = this.requireActor();
    if (!privileged(actor)) {
      throw new OpsError(`${actor} cannot manage repeats: a human or the orchestrator does`);
    }
    // `root/name` or `root` names the root; an edit finds the repeat wherever it is, so it never
    // writes a second copy into the default root.
    const slash = input.name.indexOf('/');
    const rootName = input.root?.trim() || (slash > 0 ? input.name.slice(0, slash) : undefined);
    const name = assertRepeatName(slash > 0 ? input.name.slice(slash + 1) : input.name);
    const ref = rootName ? `${rootName}/${name}` : name;
    let root: Root;
    if (opts.replace) {
      root = this.resolveRepeat(ref).root;
    } else if (rootName) {
      const r = this.roots.find((x) => x.name === rootName);
      if (!r) throw new OpsError(`no root named '${rootName}'`, 2);
      root = r;
    } else {
      root = this.defaultRoot();
    }
    const title = input.title.trim();
    if (!title) throw new OpsError('a repeat needs a title', 2);
    assertNoSecret(title, input.body);
    if (input.owner) {
      assertOwner(input.owner);
      const why = isWildcard(input.owner) ? null : this.unreachable(input.owner);
      if (why && !this.force) {
        throw new OpsError(
          `owner ${why}; configured agents: ${this.knownAgents().join(', ')} (use --force to override)`,
        );
      }
    }
    if (input.priority && !PRIORITIES.includes(input.priority)) {
      throw new OpsError(`bad priority '${input.priority}': use p0, p1, p2 or p3`, 2);
    }
    const existing = hasRepeat(root, name) ? readRepeat(root, name) : undefined;
    if (opts.replace && !existing) throw new OpsError(`no repeat '${name}'`, 2);
    if (!opts.replace && existing) throw new OpsError(`repeat '${name}' exists`, 2);
    const parent = input.parent ? this.resolve(input.parent).id : undefined;
    const when = input.when?.trim() || undefined;
    if (when) this.resolve(parseCondition(when).task);
    const meta: RepeatMeta = {
      name,
      title,
      type: input.type || undefined,
      priority: input.priority,
      owner: input.owner || undefined,
      project: input.project?.trim() || undefined,
      parent,
      labels: input.labels && input.labels.length > 0 ? input.labels : undefined,
      start: input.start?.trim() ? normalizeStart(input.start) : undefined,
      repeat: when ? undefined : ((input.repeat?.trim() || 'once') as RepeatRule),
      days: input.days && input.days.length > 0 ? parseWeekdays(input.days) : undefined,
      until: input.until?.trim() || undefined,
      count: input.count,
      when,
      paused: input.paused || undefined,
      created_by: existing?.meta.created_by ?? actor,
      created_at: existing?.meta.created_at ?? new Date(this.now()).toISOString(),
    };
    validateRule(meta);
    writeRepeat(root, meta, input.body ?? '');
    return this.repeatView(`${root.name}/${name}`);
  }

  /** Every repeat in the visible roots, by name, then root. */
  repeats(): RepeatView[] {
    return this.scopedRoots()
      .flatMap((r) => listRepeatNames(r).map((n) => this.viewRepeat(r, readRepeat(r, n), true)))
      .sort((a, b) => a.meta.name.localeCompare(b.meta.name) || a.root.localeCompare(b.root));
  }

  repeatView(ref: string): RepeatView {
    const { root, name } = this.resolveRepeat(ref);
    return this.viewRepeat(root, readRepeat(root, name), true);
  }

  /** Pauses or resumes a repeat. Slots missed while paused fire once on resume. */
  setRepeatPaused(ref: string, paused: boolean): RepeatView {
    const actor = this.requireActor();
    if (!privileged(actor)) {
      throw new OpsError(`${actor} cannot manage repeats: a human or the orchestrator does`);
    }
    const { root, name } = this.resolveRepeat(ref);
    root.lock(`repeat-${name}`, () => {
      const def = readRepeat(root, name);
      writeRepeat(root, { ...def.meta, paused: paused || undefined }, def.body);
    });
    return this.repeatView(`${root.name}/${name}`);
  }

  /** Deletes the repeat. The tasks it created stay. */
  deleteRepeat(ref: string): void {
    const actor = this.requireActor();
    if (!privileged(actor)) {
      throw new OpsError(`${actor} cannot manage repeats: a human or the orchestrator does`);
    }
    const { root, name } = this.resolveRepeat(ref);
    root.lock(`repeat-${name}`, () => removeRepeat(root, name));
  }

  /**
   * Creates the repeat's task now, whether or not a slot is due, paused or not. A time rule counts
   * it as the slot of this minute, so a slot that passed before it does not fire as well.
   * `trigger` names the git trigger swarmupd fires it for (W5): any actor may then, since the
   * machine turned that store's triggers on.
   */
  runRepeat(ref: string, opts: { trigger?: string } = {}): TaskMeta {
    const actor = this.requireActor();
    if (!opts.trigger && !privileged(actor)) {
      throw new OpsError(`${actor} cannot run repeats: a human or the orchestrator does`);
    }
    const { root, name } = this.resolveRepeat(ref);
    return root.lock(`repeat-${name}`, () => {
      const def = readRepeat(root, name);
      const nowMs = this.now();
      const slot = def.meta.when ? `manual ${new Date(nowMs).toISOString()}` : localStamp(nowMs);
      return this.fireRepeat(root, def, slot, nowMs);
    });
  }

  /**
   * Creates a task for every repeat that is due, once each. swarmupd calls it every tick; `swarmup repeat
   * tick` does the same by hand. Any actor may: the repeats themselves were set by a person.
   */
  fireRepeats(): FiredRepeat[] {
    const fired: FiredRepeat[] = [];
    for (const root of this.scopedRoots()) {
      for (const name of listRepeatNames(root)) {
        try {
          const meta = root.lock(`repeat-${name}`, () => {
            let def: RepeatDef;
            try {
              def = readRepeat(root, name);
            } catch {
              return undefined;
            }
            if (def.meta.paused) return undefined;
            // A cheap check on live tasks and the cached archive first; the archive is read
            // again only when that says a slot is due.
            if (!this.viewRepeat(root, def, false).due) return undefined;
            const v = this.viewRepeat(root, def, true);
            if (!v.due || v.state !== 'active') return undefined;
            return this.fireRepeat(root, def, v.due, v.dueAt ?? this.now());
          });
          if (meta)
            fired.push({ root: root.name, repeat: name, task: meta.id, slot: meta.repeat_slot! });
        } catch {
          // A broken repeat file must not stop the others; `swarmup repeat list` shows its error.
        }
      }
    }
    return fired;
  }

  private fireRepeat(root: Root, def: RepeatDef, slot: string, slotMs: number): TaskMeta {
    const m = def.meta;
    assertNoSecret(m.title, def.body);
    const date = localStamp(slotMs).slice(0, 10);
    const title = m.title.replaceAll('{date}', date);
    const given = m.project?.trim();
    const parent = m.parent && root.hasTask(m.parent) ? m.parent : undefined;
    const project = given
      ? root.projectName(given)
      : parent
        ? root.namedProject(parent)
        : undefined;
    const label = m.when ? `condition ${m.when}` : `the ${slot.replace('T', ' ')} slot`;
    const note = `Created by repeat \`${m.name}\` for ${label}.`;
    const body = def.body ? `${def.body}\n\n${note}` : note;
    return root.createTask(
      {
        title,
        type: m.type ?? 'task',
        priority: m.priority ?? 'p2',
        owner: m.owner,
        project,
        parent,
        labels: m.labels && m.labels.length > 0 ? m.labels : undefined,
        repeat: m.name,
        repeat_slot: slot,
        created_by: m.created_by,
        created_at: new Date(this.now()).toISOString(),
      },
      body,
      this.user.id_block ?? 0,
    );
  }

  /** A repeat's state; `archive` reads the archive (and refreshes the cache) instead of the cache. */
  private viewRepeat(root: Root, def: RepeatDef, archive: boolean): RepeatView {
    const m = def.meta;
    const nowMs = this.now();
    const view: RepeatView = { ...def, root: root.name, rule: '', state: 'active', fired: 0 };
    try {
      validateRule(m);
      view.rule = describeRule(m);
    } catch (err) {
      return { ...view, state: 'broken', note: (err as Error).message };
    }
    const live: RepeatTask[] = root
      .states()
      .filter((s) => s.meta.repeat === m.name)
      .map((s) => ({
        id: s.meta.id,
        slot: String(s.meta.repeat_slot ?? ''),
        created_at: s.meta.created_at,
        status: s.status,
      }));
    const cache = readRepeatCache(root);
    let archived = cache[m.name] ?? [];
    if (archive) {
      archived = archivedRepeatTasks(root, m.name);
      if (JSON.stringify(archived) !== JSON.stringify(cache[m.name] ?? [])) {
        writeRepeatCache(root, { ...cache, [m.name]: archived });
      }
    }
    const byId = new Map<string, RepeatTask>();
    for (const t of [...archived, ...live]) byId.set(t.id, { ...byId.get(t.id), ...t });
    const tasks = [...byId.values()];
    view.fired = tasks.length;
    const last = tasks.sort((a, b) =>
      a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1,
    )[tasks.length - 1];
    if (last) view.last = last;

    const finishedByCount = m.count !== undefined && view.fired >= m.count;
    let due: string | null = null;
    let dueAt: number | undefined;
    if (m.when) {
      const notBefore = m.start ? parseLocal(m.start) : -Infinity;
      if (nowMs >= notBefore && (!m.until || nowMs <= parseLocal(`${m.until} 23:59`) + 59_999)) {
        try {
          const key = this.conditionKey(parseCondition(m.when));
          if (key && !tasks.some((t) => t.slot === key)) {
            due = key;
            dueAt = nowMs;
          }
        } catch (err) {
          view.note = (err as Error).message;
        }
      }
    } else {
      const slot = latestSlot(m, nowMs);
      const lastSlot = tasks
        .map((t) => t.slot)
        .filter((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s))
        .sort()
        .pop();
      if (slot !== null && (!lastSlot || localStamp(slot) > lastSlot)) {
        due = localStamp(slot);
        dueAt = slot;
      }
      const next = nextSlot(m, nowMs);
      if (next !== null) view.next = localStamp(next);
    }
    const open = last?.status !== undefined && OPEN_STATUSES.has(last.status as Status);
    if (m.paused) view.state = 'paused';
    else if (finishedByCount || (!m.when && !due && !view.next)) view.state = 'finished';
    else if (due && open) {
      view.state = 'waiting';
      view.note = `${last!.id} from this repeat is still ${last!.status}; it fires once that closes`;
    }
    if (due && !finishedByCount) {
      view.due = due;
      if (dueAt !== undefined) view.dueAt = dueAt;
    }
    return view;
  }

  /** The key of a condition that holds now, or null. A new key fires the repeat again. */
  private conditionKey(c: Condition): string | null {
    const { root, id } = this.resolve(c.task);
    const closeEvent = (taskId: string): string | null => {
      if (OPEN_STATUSES.has(root.foldTask(taskId).status)) return null;
      const ev = root.readEvents(taskId).filter(closesTask).pop();
      return ev?.id ?? 'closed';
    };
    if (c.kind === 'closed') {
      const ev = closeEvent(id);
      return ev ? `closed ${id}@${ev}` : null;
    }
    const kids = root.states().filter((s) => s.meta.parent === id);
    if (kids.length === 0) return null;
    let newest = '';
    for (const k of kids) {
      const ev = closeEvent(k.meta.id);
      if (!ev) return null;
      if (ev > newest) newest = ev;
    }
    return `children-closed ${id}@${newest}`;
  }

  // ---- Inbox ---------------------------------------------------------------------------------

  /** The plan of milestone `v` that waits for approval, as the inbox shows it; else undefined. */
  private pendingPlan(v: TaskView): InboxItem['plan'] {
    const pending = v.meta.type === MILESTONE_TYPE ? v.plan?.pending : undefined;
    if (!pending || v.status === 'done' || v.status === 'parked') return undefined;
    const root = this.roots.find((r) => r.name === v.root);
    const event = root?.readEvents(v.meta.id).find((e) => e.id === pending.event);
    const doc = event ? readPlanBody(event.body) : null;
    if (!doc) return undefined;
    return {
      event: pending.event,
      items: doc.items.length,
      minutes: planMinutes(doc.items),
      change: v.plan?.approval != null,
    };
  }

  /** What waits for the actor: unread messages, asks, reviews and, for humans, owned tasks. */
  inbox(
    actor = this.requireActor(),
    opts: { markRead?: boolean; views?: TaskView[] } = {},
  ): InboxItem[] {
    const items: InboxItem[] = [];
    const human = isHuman(actor);
    const markers = new Map(this.roots.map((r) => [r.name, r.readMarker(actor)] as const));
    const newest = new Map<string, string>();
    // With several roots, ids can repeat across them: write root/id so each ref is unique.
    const qualify = this.roots.length > 1;
    const ref = (root: string, id: string): string => (qualify ? `${root}/${id}` : id);
    const views = opts.views?.filter((v) => !v.archived) ?? this.allViews();
    const pm = this.triagePm();
    let waiters: Map<string, string[]> | undefined;
    // The tasks that wait on this item's task (AO-0066), only when there are any.
    const blocks = (v: TaskView): { blocks?: BlockedSet } => {
      waiters ??= this.waitersIndex(views);
      const set = blockedSet(waiters, `${v.root}/${v.meta.id}`, this.keyRef());
      return set.direct.length > 0 ? { blocks: set } : {};
    };
    for (const v of views) {
      const marker = markers.get(v.root) ?? '';
      const task = ref(v.root, v.meta.id);
      const root = v.root;
      const forMe = (who: string | null): boolean => (who ? ownerMatches(who, actor) : human);
      // A milestone blocked on its plan waits for its tasks, not for an answer (AO-0110).
      const waits =
        v.status === 'blocked' && v.blockedOn.length === 0 && !v.waitsOnPlan && forMe(v.waitingOn);
      // The ask or block that started the current wait shows once, as the ask item below.
      const question = waits ? v.addressed.find((a) => a.event === v.waitEvent) : undefined;
      // An untriaged finding is one triage item: triage comes first, so its question rides on
      // the item and its review or ownership shows once it is accepted. Accepting it in the
      // Findings view or here clears it in both. With a PM, the PM triages every finding no
      // person owns, and a person sees only the findings assigned to them, which the PM
      // escalates (AO-0173); without one, every person sees each finding no other person owns.
      const personOwned = v.owner !== null && isHuman(v.owner);
      const triage =
        untriaged(v) &&
        (human
          ? pm
            ? personOwned && ownerMatches(v.owner, actor)
            : !personOwned || ownerMatches(v.owner, actor)
          : actor === pm && !personOwned);
      for (const a of v.addressed) {
        if (!ownerMatches(a.to, actor)) continue;
        if (a.event > (newest.get(v.root) ?? '')) newest.set(v.root, a.event);
        // A question is never a message too: an open one is the ask item, an answered one is
        // handled. Listing it as a message left it behind after the answer.
        if (a.type === 'ask' || a.event === question?.event) continue;
        // The reader wrote it, so it is not news to them, even when it names them as recipient.
        if (a.actor === actor) continue;
        // A review request is the review item while open, and handled after the verdict: as a
        // message too, it said the same thing twice and stayed after the verdict.
        if (a.type === 'review' || a.type === 'review-fallback') continue;
        // A plan change sent to a person is the plan item below while it waits, and handled
        // after the approval or the send-back.
        if (a.type === 'plan') continue;
        if (a.event <= marker) continue;
        items.push({
          kind: 'message',
          task,
          root,
          title: v.meta.title,
          event: a.event,
          from: a.actor,
          type: a.type,
          summary: a.summary,
          ...(a.detail !== undefined ? { detail: a.detail } : {}),
        });
      }
      if (triage) {
        items.push({
          kind: 'triage',
          task,
          root,
          title: v.meta.title,
          from: v.meta.created_by,
          at: v.meta.created_at,
          summary: `finding to triage: ${v.meta.title}`,
          ...(v.owner ? { owner: v.owner } : {}),
          priority: v.meta.priority,
          ...(question
            ? {
                question: {
                  event: question.event,
                  from: question.actor,
                  summary: question.summary,
                  ...(question.detail !== undefined ? { detail: question.detail } : {}),
                  ...(question.recommend ? { recommend: question.recommend } : {}),
                },
              }
            : {}),
          ...blocks(v),
        });
        continue;
      }
      if (waits) {
        items.push({
          kind: 'ask',
          task,
          root,
          title: v.meta.title,
          event: question?.event ?? v.waitEvent ?? undefined,
          from: question?.actor,
          summary: question?.summary ?? 'waits for your answer',
          ...(question?.detail !== undefined ? { detail: question.detail } : {}),
          ...(question?.recommend ? { recommend: question.recommend } : {}),
          ...blocks(v),
        });
      }
      // A milestone's plan that waits for a person (AO-0110): the first proposal is the
      // milestone's review; a change leaves the milestone blocked on its plan, so it has no
      // review of its own and gets this item.
      const plan = human ? this.pendingPlan(v) : undefined;
      if (plan?.change) {
        items.push({
          kind: 'review',
          task,
          root,
          title: v.meta.title,
          event: plan.event,
          from: v.plan?.pending?.actor,
          summary: `Plan change for ${v.meta.id}: ${planCount(plan)}`,
          plan,
          ...blocks(v),
        });
      }
      if (v.status === 'needs-review' && forMe(v.reviewer)) {
        // Say who asked for what, with the PR or commit, instead of a bare "waits for review".
        const req = v.lastReview;
        items.push({
          kind: 'review',
          task,
          root,
          title: v.meta.title,
          ...(req
            ? {
                event: req.event,
                from: req.actor,
                at: req.at,
                summary: summaryLine(req.body) || 'waits for your review',
                ...(detailText(req.body) !== undefined ? { detail: detailText(req.body) } : {}),
                ...reviewRefs(req.body),
                ...(req.commit ? { commit: req.commit.slice(0, 12) } : {}),
                ...(req.branch ? { branch: req.branch } : {}),
                ...(req.recommend ? { recommend: req.recommend } : {}),
              }
            : { summary: 'waits for your review' }),
          ...(plan && !plan.change ? { plan } : {}),
          ...blocks(v),
        });
      }
      // A gate whose tasks before it are done waits for this person's decision (W5).
      const gateReady = v.status === 'todo' || (v.status === 'blocked' && v.unblocked);
      if (human && v.meta.type === GATE_TYPE && v.owner === actor && gateReady) {
        const gate = v.meta.gate ?? { ask: v.meta.title };
        items.push({
          kind: 'gate',
          task,
          root,
          title: v.meta.title,
          type: GATE_TYPE,
          summary: gate.ask,
          gate,
          ...(v.meta.parent ? { milestone: ref(v.root, v.meta.parent) } : {}),
          ...blocks(v),
        });
        continue;
      }
      if (human && v.owner === actor && (v.status === 'todo' || v.status === 'in-progress')) {
        items.push({ kind: 'owned', task, root, title: v.meta.title, summary: v.status });
      }
    }
    // Work that waits on an id no agent answers to hangs silently; a person reassigns it.
    if (human) {
      for (const s of this.stranded(views)) {
        items.push({
          kind: 'stranded',
          task: ref(s.view.root, s.view.meta.id),
          root: s.view.root,
          title: s.view.meta.title,
          summary: `${s.reason}: reassign it, or add the agent`,
        });
      }
    }
    for (const r of this.roots) {
      const marker = markers.get(r.name) ?? '';
      for (const m of messagesSince(r, marker)) {
        if (m.actor === actor) continue;
        if (!(m.mentions ?? []).some((who) => ownerMatches(who, actor))) continue;
        if (m.id > (newest.get(r.name) ?? '')) newest.set(r.name, m.id);
        items.push({
          kind: 'mention',
          task: `#${m.channel}`,
          root: r.name,
          title: m.channel,
          event: m.id,
          from: m.actor,
          summary: m.body.split('\n')[0] ?? '',
          ...(detailText(m.body) !== undefined ? { detail: detailText(m.body) } : {}),
        });
      }
    }
    // A decision a person recorded goes to the PM (AO-0109), which checks it against the ones in
    // force and tells the person about a conflict the record does not name. A record the PM wrote
    // down itself, from a person's words, it checked in that turn. A record has no event id, so
    // its time stands in: it is new while it is later than the read marker, for some days.
    if (!human && actor === pm) {
      const nowMs = this.now();
      for (const r of this.roots) {
        // A Master Repo copy counts too: it is loaded only when its project root is not, so no
        // record shows twice.
        const marker = markers.get(r.name) ?? '';
        const since = Math.max(
          marker ? ulidTime(marker) : 0,
          nowMs - RECORD_INBOX_DAYS * 24 * 3_600_000,
        );
        for (const id of listDecisionIds(r)) {
          const m = readDecisionFiles(r, id, nowMs).meta;
          if (m.kind !== 'record' || !isHuman(m.created_by) || m.recorded_by) continue;
          const at = Date.parse(m.created_at);
          if (!(at > since)) continue;
          // Marking the inbox read moves the marker to the record's time.
          const read = ulidTimePrefix(at) + '0'.repeat(16);
          if (read > (newest.get(r.name) ?? '')) newest.set(r.name, read);
          const scope =
            m.scope === 'tree' && m.task
              ? `tree ${m.task}`
              : m.project
                ? `project ${r.projectName(m.project)}`
                : 'root';
          const names = [
            m.supersedes?.length ? `supersedes ${m.supersedes.join(', ')}` : '',
            m.narrows?.length ? `narrows ${m.narrows.join(', ')}` : '',
          ].filter(Boolean);
          items.push({
            kind: 'record',
            task: ref(r.name, m.id),
            root: r.name,
            title: m.question,
            from: m.created_by,
            at: m.created_at,
            summary: `decision recorded (${[scope, ...names].join('; ')}): ${m.question}`,
          });
        }
      }
    }
    for (const d of this.decisions()) {
      const t = d.tally;
      const listed = (d.meta.voters ?? []).some((v) => ownerMatches(v, actor));
      const voted = d.ballots.some((b) => b.actor === actor);
      let summary: string | null = null;
      let kind: InboxItem['kind'] = 'vote';
      if (t.state === 'open' && listed && !voted) {
        summary = `vote: ${d.meta.question}`;
      } else if ((t.state === 'tie' || t.state === 'no-quorum') && human) {
        kind = 'decide';
        summary = `${t.state}, you decide: ${d.meta.question}`;
      } else if (t.state === 'ready' && d.meta.created_by === actor) {
        kind = 'decide';
        summary = `ready (${t.leaders[0]}): ${d.meta.question}`;
      }
      if (summary) {
        items.push({
          kind,
          task: ref(d.root, d.meta.id),
          root: d.root,
          title: d.meta.question,
          summary,
        });
      }
    }
    if (opts.markRead) {
      for (const r of this.roots) {
        const last = newest.get(r.name);
        if (last && last > (markers.get(r.name) ?? '')) r.writeMarker(actor, last);
      }
    }
    return items;
  }
}

/**
 * A question goes to one agent, or a group of agents such as `codex:*`, and never to a person:
 * an agent asks a person with `swarmup ask` on the task it works. It never goes to the asker, or to a
 * group the asker belongs to, or it would sit in the asker's own queue. Checked when the question
 * is filed and whenever its owner or type changes.
 */
/** The text of each criterion, for the secret scan: a typed one's fields as JSON. */
function criteriaTexts(entries: readonly DoneWhenEntry[] | undefined): string[] {
  return (entries ?? []).map((e) => (typeof e === 'string' ? e : JSON.stringify(e)));
}

/** The criteria a new task gets: its own, else its type's defaults (`TYPE_CRITERIA`). */
/** True when a task input names no criteria: no `--done-when`, or only empty ones. */
function noCriteria(doneWhen: NewTaskInput['doneWhen']): boolean {
  if (doneWhen === undefined || doneWhen === null) return true;
  if (typeof doneWhen === 'string') return !doneWhen.trim();
  return doneWhen.every(
    (d) => d === undefined || d === null || (typeof d === 'string' && !d.trim()),
  );
}

function doneWhenOf(input: NewTaskInput): DoneWhenEntry[] | undefined {
  return (
    parseDoneWhen(input.doneWhen) ??
    parseDoneWhen([...(TYPE_CRITERIA[input.type ?? 'task']?.defaults ?? [])])
  );
}

/**
 * Work without a checkable criterion (one that is not prose): a note, or a refusal with exit 2
 * where the root sets `require_checkable_criteria`. Findings, ideas, questions and milestones
 * pass: they are not work a check closes, or have a rule of their own.
 */
function checkableNotes(input: NewTaskInput, type: string, root: Root): string[] {
  if (NOT_WORK_TYPES.has(type) || type === QUESTION_TYPE || type === MILESTONE_TYPE) return [];
  if (hasCheckable(doneWhenOf(input))) return [];
  const what =
    `the task has no checkable criterion: add ${criteriaHint(type)} ` +
    '(`--done-when` with a YAML object, or `swarmup criteria ID --add` later)';
  if (root.config.require_checkable_criteria === true) {
    throw new OpsError(`${what}; root '${root.name}' sets require_checkable_criteria`, 2);
  }
  return [what];
}

/**
 * A milestone has exactly one `done_when` line (AO-0110): the check that closes it. Without one
 * nobody can check it, so it never closes; with several, the check has no single answer.
 */
function assertMilestoneCheck(doneWhen: readonly unknown[] | undefined): void {
  const n = doneWhen?.length ?? 0;
  if (n === 1) return;
  throw new OpsError(
    n === 0
      ? 'a milestone needs one done-when line that an agent can check: pass --done-when "..."'
      : `a milestone has exactly one done-when line, not ${n}: join them into one check`,
    2,
  );
}

/**
 * Refuses a claim on a plan task that an approved plan change has not reached yet (AO-0110): a
 * claim now would run it under the old owner or dependencies.
 */
function refusePlanHold(v: TaskView): void {
  if (!v.planHold) return;
  const milestone = v.meta.plan_item?.split('#')[0] ?? 'its milestone';
  throw new OpsError(
    `${v.meta.id} waits for ${milestone}'s plan to apply; run swarmup plan apply ${milestone}`,
  );
}

/** `3 items, 6 h`: a plan's size as the inbox and the review request say it. */
function planCount(plan: { items: number; minutes: number }): string {
  return `${plan.items} item${plan.items === 1 ? '' : 's'}, ${minutesText(plan.minutes)}`;
}

/** A plan task's item in the effective plan of its milestone, with the tasks it waits for. */
interface PlanRule {
  task: string;
  milestone: string;
  key: string;
  item: EffectivePlanItem;
  /** The tasks of the item's `after` keys, closed ones included. */
  after: string[];
}

/** What a plan write did to other tasks, by plan key. */
interface PlanWrites {
  /** The tasks it created. */
  created: { key: string; id: string }[];
  /** The existing tasks a change reached, with the event type it wrote: park, handoff, block or unblock. */
  applied: { key: string; id: string; change: string }[];
  /** The changed tasks that had closed: each got a skip marker on the milestone. */
  skipped: { key: string; id: string }[];
}

/** The result of a `swarmup plan` write: the milestone, its new events, and the writes on its tasks. */
export interface PlanResult extends ActResult, PlanWrites {}

/** What a `swarmup plan` command gets under the milestone's lock. */
interface PlanWriteCtx {
  root: Root;
  id: string;
  /** The milestone, after incomplete applications are finished. */
  v: TaskView;
  ctx: ActCtx;
  actor: string;
  writes: PlanWrites;
  /** Writes one event on the milestone. */
  write: (e: PlannedEvent) => OpsEvent;
}

/** One item of a plan as `swarmup plan show` prints it. */
export interface PlanRow {
  key: string;
  title: string;
  owner: string;
  after: string[];
  estimate: string;
  origin?: PlanOrigin;
  for?: string;
  review?: string;
  /**
   * The plan's own values of the fields that live in `task.md`: an edited plan built from the
   * rows, as the desktop's edit mode sends it, keeps them and so passes the in-place check.
   */
  done_when?: DoneWhenEntry;
  type?: string;
  priority?: Priority;
  body?: string;
  /** A gate item (W5): what its person decides. */
  gate?: GateSpec;
  /** The item's task, once created, with its current status and owner and its runs' minutes. */
  task?: string;
  status?: Status;
  taskOwner?: string | null;
  spent?: number;
}

/** A milestone's progress on its plan, for a card: items done of all, minutes spent of estimated. */
export interface PlanProgress {
  root: string;
  id: string;
  title: string;
  /** The items of the effective plan, and how many of their tasks are done or parked. */
  total: number;
  done: number;
  parked: number;
  /** The estimate sum of the effective plan, and the minutes its tasks' runs took, in minutes. */
  minutes: number;
  spent: number;
  /** The plan that waits for approval: its item count and estimate sum. */
  pending: { items: number; minutes: number } | null;
}

/** A milestone's plan as `swarmup plan show` reports it. */
export interface PlanReport {
  id: string;
  root: string;
  title: string;
  doneWhen?: string;
  status: Status;
  /** The latest `plan-approve` event, or null before the first approval. */
  approval: string | null;
  planner: string | null;
  /** The effective plan. */
  items: PlanRow[];
  /** The estimate sum of the effective plan, in minutes. */
  minutes: number;
  /** The minutes its tasks' runs took so far. */
  spent: number;
  /** The plan that waits for approval; `changes` is its diff against the effective plan. */
  pending: {
    event: string;
    actor: string;
    stale: boolean;
    base?: string;
    notes?: string;
    items: PlanRow[];
    minutes: number;
    changes: string[];
  } | null;
  /** An incomplete application: keys without a task, and changed keys without their marker. */
  incomplete: { missing: string[]; unapplied: string[] } | null;
  /**
   * The failed checks since the latest approval or reopen, oldest first: the fix amendment of
   * each, the keys of its fix items and the checker's note on what failed.
   */
  failedChecks: Array<{ event: string; actor: string; at: string; keys: string[]; note: string }>;
  /** The failed checks that may add fix tasks; the one after them asks instead. */
  fixRounds: number;
  /** The effective plan as YAML, or the pending one before the first approval. */
  yaml: string;
}

/** What a refusal of a plan-task rule tells the caller to do instead. */
function planChangeHint(milestone: string): string {
  return `use swarmup plan amend ${milestone} --kind change`;
}

/** `<milestone>#<key>` as its two parts, or null. */
function splitPlanItem(item: string | undefined): { milestone: string; key: string } | null {
  const at = item?.indexOf('#') ?? -1;
  if (!item || at <= 0) return null;
  return { milestone: item.slice(0, at), key: item.slice(at + 1) };
}

function inIdOrder(events: readonly OpsEvent[]): OpsEvent[] {
  return [...events].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The `plan-approve` event that dropped `key` from a milestone's plan, if one did. */
function removedBy(events: readonly OpsEvent[], key: string): string | undefined {
  let present = false;
  let by: string | undefined;
  for (const e of inIdOrder(events)) {
    if (e.type !== 'plan-approve' && e.type !== 'plan-amend') continue;
    const has = readPlanBody(e.body)?.items.some((i) => i.key === key) ?? false;
    if (has) {
      present = true;
      by = undefined;
    } else if (present && e.type === 'plan-approve') {
      present = false;
      by = e.id;
    }
  }
  return by;
}

/** Who approved or amended each key into a milestone's plan: the `created_by` of its task. */
function planAuthors(events: readonly OpsEvent[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of inIdOrder(events)) {
    if (e.type !== 'plan-approve' && e.type !== 'plan-amend') continue;
    for (const item of readPlanBody(e.body)?.items ?? []) {
      if (e.type === 'plan-approve' || !out.has(item.key)) out.set(item.key, e.actor);
    }
  }
  return out;
}

function assertQuestionTo(owner: string | null | undefined, asker: string, actor: string): void {
  if (!owner) throw new OpsError('a question needs the agent it goes to: --to codex:qa', 2);
  if (isHuman(owner)) {
    throw new OpsError(
      `a question goes to an agent, not ${owner}: to ask a person, use swarmup ask on your task`,
      2,
    );
  }
  if (ownerMatches(owner, asker)) {
    const who = asker === actor ? 'you' : `the one who asked (${asker})`;
    const group = owner === asker ? '' : `: ${owner} includes ${asker}`;
    throw new OpsError(`a question goes to another agent than ${who}${group}`, 2);
  }
}

function archivable(status: Status, updatedAt: string, cutoff: number): boolean {
  return (status === 'done' || status === 'parked') && Date.parse(updatedAt) <= cutoff;
}

/**
 * True when this actor in this clone holds the task's claim: it is theirs and, for a claim with a
 * token, this clone made it. A caller with a run (`SWARMUP_RUN`) holds it only if the claim record
 * names that run, and a caller without one (a session outside swarmupd) only if the record names
 * no run: two sessions with one agent id on one PC are two holders (AO-0236). A claim recorded
 * without a run belongs to no run until swarmupd binds it. With `anyRun`, swarmupd asks for every
 * session of the agent on this clone, whichever run the record names.
 */
function holds(
  root: Root,
  v: TaskView,
  actor: string,
  run: string | null,
  anyRun = false,
): boolean {
  if (v.claimedBy !== actor) return false;
  if (!v.claimToken) return !run;
  const rec = root.claimRecord(v.meta.id);
  if (rec.token !== v.claimToken) return false;
  if (anyRun) return true;
  return run ? rec.run === run : !rec.run;
}

/** Permission and state checks for one write, collected so `--force` can be recorded. */
class ActCtx {
  forced = false;
  readonly privileged: boolean;

  constructor(
    /** Warnings for the caller, such as a wildcard owner that matches no agent. */
    readonly warnings: string[],
    readonly actor: string,
    private readonly force: boolean,
    private readonly v: TaskView,
    readonly human: string | undefined,
    readonly holds: boolean,
  ) {
    this.privileged = isHuman(actor) || isOrchestrator(actor);
    this.triager = triager(actor);
  }

  /** A person, the orchestrator or a PM: who triages findings and routes work (AO-0173). */
  readonly triager: boolean;

  /** Passes for humans and the orchestrator; with --force, passes and marks the event. */
  needPrivilege(reason: string): void {
    if (this.privileged) return;
    if (this.force) {
      this.forced = true;
      return;
    }
    throw new OpsError(`${reason} (use --force to override)`);
  }

  /**
   * Passes for humans and the orchestrator, and for a PM on a task nobody else holds (AO-0173);
   * with --force, passes and marks the event.
   */
  needTriager(reason: string): void {
    if (this.privileged) return;
    if (this.triager) {
      const holder = this.v.claimedBy;
      if (!holder || holder === this.actor) return;
      reason = `${this.v.meta.id} is held by ${holder}: a PM triages only tasks nobody holds`;
    }
    this.needPrivilege(reason);
  }

  /**
   * The owner or holder may act; so may a triager (person, orchestrator, PM) on a task nobody
   * holds, to route it (AO-0173).
   */
  needOwnerHolderOrRouter(): void {
    if (this.triager && !this.v.claimedBy) return;
    this.needOwnerOrHolder();
  }

  /** A rule that binds everyone, humans included; only --force passes, and the event says so. */
  needForce(reason: string): void {
    if (this.force) {
      this.forced = true;
      return;
    }
    throw new OpsError(`${reason} (use --force to override)`);
  }

  needHolder(): void {
    if (this.v.claimedBy === this.actor) {
      this.needPrivilege(
        `${this.v.meta.id} is held by ${this.actor} under another claim: another run on this ` +
          'PC, a session outside swarmupd, or a claim from another clone that won',
      );
      return;
    }
    this.needPrivilege(
      `${this.v.meta.id} is held by ${this.v.claimedBy ?? 'nobody'}; claim it first`,
    );
  }

  /**
   * The holder may act, and so may the owner. A wildcard owner (`claude:*`, `*:engineer`) names
   * who may claim, not who owns the work: once another agent holds the task, only the holder acts.
   */
  needOwnerOrHolder(opts: { notes?: boolean } = {}): void {
    if (this.holds) return;
    // Another session of the same agent id holds it: being the owner by name does not make this
    // session the holder, or two sessions would both finish the task (AO-0236). `notes` is for a
    // write that changes no state, which the owner may still add.
    if (this.v.claimedBy === this.actor && !opts.notes) return this.needHolder();
    const owner = this.v.owner;
    if (owner && ownerMatches(owner, this.actor) && (!isWildcard(owner) || !this.v.claimedBy)) {
      return;
    }
    this.needPrivilege(
      `${this.v.meta.id} is owned by ${this.v.owner ?? 'nobody'}` +
        (this.v.claimedBy ? ` and held by ${this.v.claimedBy}` : ''),
    );
  }

  requireStatus(allowed: Status[], verb: string): void {
    if (!allowed.includes(this.v.status)) this.wrongState(verb);
  }

  requireOpen(verb: string): void {
    if (!OPEN_STATUSES.has(this.v.status)) this.wrongState(verb);
  }

  wrongState(verb: string): never {
    throw new OpsError(`cannot ${verb} ${this.v.meta.id}: it is ${this.v.status}`);
  }
}
