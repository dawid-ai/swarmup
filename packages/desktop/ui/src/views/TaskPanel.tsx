import type { LucideIcon } from 'lucide-react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  CircleDot,
  Eye,
  FileDiff,
  FileText,
  FlaskConical,
  GitMerge,
  GitPullRequestArrow,
  Hand,
  History,
  ListChecks,
  MessageCircleQuestion,
  MessageSquare,
  Pencil,
  Play,
  Reply,
  Rocket,
  RotateCcw,
  Send,
  Undo2,
  UserRoundPlus,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useReducer, useRef, useState } from 'react';
import type { Nav } from '../App';
import { GateActions } from '../ui/gate';

import { api, q, refreshSoon, useData } from '../api';
import {
  Button,
  ErrorLine,
  Field,
  Input,
  PriorityIcon,
  StatusIcon,
  toast,
  useAction,
  Who,
  cx,
} from '../components';
import { ago, localTime, minutes, ownerlessLabel, tokens } from '../lib/format';
import {
  dueLabel,
  identity,
  PRIORITIES,
  priorityInfo,
  STATUSES,
  statusInfo,
} from '../lib/identity';
import { renderMarkdown } from '../lib/markdown';
import {
  findEvent,
  NOTHING_WRITTEN,
  pairAnswers,
  pendingEvent,
  threadEvents,
  writtenReducer,
} from '../lib/thread';
import { taskLoop } from '../lib/statusloop';
import { moveTo, shownStatus } from '../lib/transitions';
import type { Criterion, CriterionLast, OpsEvent, Status, Task, TaskDetail } from '../types';
import { BriefSection } from '../ui/brief';
import { TaskScoresSection } from '../ui/task-scores';
import type { ArtifactFocus } from '../ui/work';
import { reviewWithArtifacts, WorkSection } from '../ui/work';
import type { ReviewMarks } from '../ui/criteria';
import {
  CriteriaForm,
  CriteriaList,
  CriteriaReview,
  EventCriteria,
  EventDoneWhen,
  failedIds,
  ForceApprove,
  notesOf,
  RUN_KINDS,
  JudgeButton,
  RunChecksButton,
  useCriteriaCheck,
  verdictCriteria,
} from '../ui/criteria';
import { DiffDialog } from '../ui/diff';
import { Markdown } from '../ui/markdown';
import { useMover } from '../ui/move';
import { MilestonePlan } from '../ui/plan';
import type { Due } from '../ui/pickers';
import { AgentPicker, DuePicker, dueToApi, MentionArea, Menu, useDirectory } from '../ui/pickers';
import type { TaskFocus } from '../ui/refs';
import { RefText } from '../ui/refs';
import { StatusLoop } from '../ui/statusloop';
import { TriageActions, waitsOn } from '../ui/triage';
import { Contradiction, DecisionMark, useDecisionMark } from '../ui/decision';
import { ProjectName } from '../ui/project-label';

type Panel = 'delegate' | 'launch' | 'publish' | 'adapter' | 'preview' | null;

/** Types that wait for a person to turn them into work, with the shared triage actions. */
const TRIAGED = new Set(['finding', 'idea']);

export function TaskPanel({
  id,
  focus,
  showDiff,
  editPlan,
  nav,
  onClose,
  onBack,
  onForward,
}: {
  id: string;
  /** Opens a milestone with its waiting plan in edit mode, as the screenshot run asks. */
  editPlan?: boolean;
  /** Opens with the diff of the task's work shown, as the screenshot run asks. */
  showDiff?: boolean;
  /** An event to scroll to and highlight, from an `AO-0014#<event id>` reference. */
  focus?: TaskFocus;
  nav: Nav;
  onClose: () => void;
  /** Returns to the task this one was opened from; no **Back** button without it. */
  onBack?: () => void;
  /** Returns to the task Back left; no **Forward** button without it. */
  onForward?: () => void;
}) {
  const { data, error, reload } = useData<TaskDetail>(`/api/tasks/${q(id)}`);
  const [panel, setPanel] = useState<Panel>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  // Events this window wrote, shown at once, until a read started after the write returns.
  const [written, dispatch] = useReducer(writtenReducer, NOTHING_WRITTEN);
  // useData lets only its newest request set data, so after `reload()` below the next new
  // `data` comes from a read that started after the write.
  useEffect(() => {
    if (data) dispatch({ type: 'loaded' });
  }, [data]);
  const mover = useMover(nav, setMoveError);
  const act = useAction();
  const t = data?.task;
  const events = threadEvents(data?.events ?? [], written);
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useFollow(scroller, events.length);
  // Escape closes the panel, as it closes a dialog, unless that could lose work or belongs to
  // something else: a dialog open on top or a picker that took the key (both handle their own
  // Escape), a key typed in a text field, the plan editor open, or text left in any field of the
  // panel, such as a comment not sent yet.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const textField = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement &&
        !/^(checkbox|radio|button|submit|range|color)$/.test(el.type));
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || textField(el)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const box = sheet.current;
      if (box?.querySelector('[data-plan-editor]')) return;
      if (
        [...(box?.querySelectorAll('input, textarea') ?? [])].some(
          (f) => textField(f) && f.value.trim(),
        )
      ) {
        return;
      }
      closeRef.current();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  /** `pending`: the pending event the write replaces. */
  const wrote = (res: unknown, pending?: string): void => {
    const evs = (res as { events?: OpsEvent[] } | undefined)?.events ?? [];
    dispatch({ type: 'wrote', events: evs, pending });
    follow.toEnd();
    reload();
    refreshSoon();
  };
  const sending = (e: OpsEvent): void => {
    dispatch({ type: 'pending', event: e });
    follow.toEnd();
  };
  const post = (action: string, body: Record<string, unknown> = {}) =>
    act.run(async () => {
      wrote(await api('POST', `/api/tasks/${q(id)}/${action}`, { as: nav.me, ...body }));
    });
  const open = t && !['done', 'parked'].includes(t.status);
  const waitsOnMe = t?.status === 'blocked' && !t.blockedOn && t.waitingOn === nav.me;
  // A milestone's review is its plan's: Approve plan and Send back in the plan section create
  // the tasks or mark the plan rejected, which a plain verdict does not (AO-0110).
  const milestone = t?.type === 'milestone';
  const reviewsMe =
    !milestone && t?.status === 'needs-review' && (t.reviewer === nav.me || !t.reviewer);
  // The one loop of this panel: the task's state, large, next to its title.
  const loop = t ? taskLoop(t, events) : null;
  const lastAsk = waitsOnMe ? [...events].reverse().find((e) => e.type === 'ask') : undefined;
  const asker = lastAsk?.actor;
  // A review request names the commits to look at; swarmupd reads their diff (AO-0106).
  const hasWork = events.some((e) => e.type === 'review' && !e.pending);
  const [diff, setDiff] = useState(Boolean(showDiff));
  const criteria = data?.criteria ?? [];
  const [editCriteria, setEditCriteria] = useState(false);
  // The artifact a criterion's evidence asked to open in Work (W8).
  const [artifactFocus, setArtifactFocus] = useState<ArtifactFocus | null>(null);
  const workPaths = (reviewWithArtifacts(events)?.artifacts ?? [])
    .filter((a) => a.kind === 'file' || a.kind === 'image')
    .map((a) => a.ref);
  const artifactLinks =
    workPaths.length > 0
      ? {
          paths: workPaths,
          open: (path: string) => setArtifactFocus((f) => ({ path, n: (f?.n ?? 0) + 1 })),
        }
      : undefined;
  const check = useCriteriaCheck(id, reload);
  const judge = useCriteriaCheck(id, reload, 'criteria-judge');
  // A review with criteria gives a result per criterion: the form replaces the plain buttons.
  const reviewForm = reviewsMe && criteria.length > 0;
  // A publish task is a person's (W8): they post the approved work, then record where it went.
  const publishable = Boolean(open && t?.type === 'publish' && t.owner?.startsWith('human:'));
  // A done publish task publishes again with Again, so its adapter stays in reach.
  const republish = Boolean(
    t?.type === 'publish' && t.status === 'done' && (!t.owner || t.owner.startsWith('human:')),
  );
  // The adapter its `publish:<name>` label names, which swarmupd runs once on Publish (W8 phase 3).
  const adapter = publishable || republish ? publishAdapterLabel(t?.labels) : undefined;
  // A milestone, a parent, or a task that has a brief anyway.
  const briefShown = Boolean(t && (milestone || (data?.children?.length ?? 0) > 0 || data?.brief));

  return (
    <div
      className="animate-fade fixed inset-0 z-30 flex justify-end bg-black/35"
      onMouseDown={onClose}
    >
      <div
        ref={sheet}
        className="flex h-full w-[660px] max-w-[96vw] flex-col border-l border-white/10 bg-ink-900 shadow-[-30px_0_80px_-20px_rgba(0,0,0,0.8)]"
        onMouseDown={(e) => e.stopPropagation()}
        style={{ animation: 'rise 0.25s cubic-bezier(0.2,0.7,0.2,1) both' }}
      >
        <header className="border-b border-white/7 px-6 pt-4 pb-4">
          <div className="flex items-center gap-2">
            {onBack && (
              <button
                type="button"
                className="-ml-1 rounded-md p-1 text-fg-3 hover:bg-white/8 hover:text-fg"
                onClick={onBack}
                aria-label="Back"
                title="Back (Alt+Left)"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            {onForward && (
              <button
                type="button"
                className={`${onBack ? '' : '-ml-1 '}rounded-md p-1 text-fg-3 hover:bg-white/8 hover:text-fg`}
                onClick={onForward}
                aria-label="Forward"
                title="Forward (Alt+Right)"
              >
                <ArrowRight size={16} />
              </button>
            )}
            <span className="font-mono text-xs text-fg-4">
              {t?.root}/{t?.id ?? id}
            </span>
            {t?.type && t.type !== 'task' && (
              <span className="rounded bg-white/6 px-1.5 text-[10px] font-semibold tracking-wider text-fg-3 uppercase">
                {t.type}
              </span>
            )}
            {t?.archived && <span className="text-xs text-fg-4">archived</span>}
            <button
              className="ml-auto rounded-md p-1 text-fg-3 hover:bg-white/8 hover:text-fg"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-1.5 flex items-start gap-4">
            <h2 className="min-w-0 flex-1 font-display text-[22px] leading-tight font-semibold tracking-wide">
              {t ? <RefText text={t.title} /> : '…'}
            </h2>
            {loop && <StatusLoop state={loop} className="-mt-1 shrink-0" />}
          </div>
          {t && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <StatusMenu t={t} onPick={(s) => mover.request(t, s)} />
              <Menu
                title="Priority"
                value={t.priority}
                onPick={(p) => post('priority', { priority: p })}
                items={PRIORITIES.map((p) => ({
                  value: p.key,
                  label: p.label,
                  hint: p.key,
                  icon: <PriorityIcon p={p.key} />,
                  disabled: !open,
                }))}
                trigger={() => (
                  <Pill>
                    <PriorityIcon p={t.priority} />
                    <span
                      style={{
                        color:
                          priorityInfo(t.priority).color === '#566074'
                            ? '#7f8899'
                            : priorityInfo(t.priority).color,
                      }}
                    >
                      {priorityInfo(t.priority).label}
                    </span>
                    <ChevronDown size={13} className="text-fg-4" />
                  </Pill>
                )}
              />
              {t.delegation?.due && <DueChip iso={t.delegation.due} />}
              {t.project && (
                <Pill>
                  <ProjectName name={t.project} />
                </Pill>
              )}
              {(t.labels ?? []).map((l) => (
                <Pill key={l}>#{l}</Pill>
              ))}
            </div>
          )}
        </header>

        <div
          ref={scroller}
          data-panel-scroll
          className="relative min-h-0 flex-1 overflow-auto px-6 py-5"
        >
          <ErrorLine error={error ?? moveError ?? act.error} />
          {t && (
            <div className="panel grid grid-cols-[120px_1fr] items-center gap-x-3 gap-y-2.5 p-4 text-sm">
              <Prop icon={UserRoundPlus} label="Owner" />
              <OwnerField t={t} nav={nav} id={id} />
              {t.claimedBy && (
                <>
                  <Prop icon={Hand} label="Held by" />
                  <div className="flex items-center gap-2">
                    <Who id={t.claimedBy} />
                    {t.leaseUntil && (
                      <span className="text-xs text-fg-4">lease {ago(t.leaseUntil)}</span>
                    )}
                  </div>
                </>
              )}
              {t.reviewer && (
                <>
                  <Prop icon={Eye} label="Reviewer" />
                  <Who id={t.reviewer} />
                </>
              )}
              {(t.waitingOn || t.blockedOn) && (
                <>
                  <Prop icon={CircleDot} label="Waits on" />
                  <div>
                    {t.waitingOn ? (
                      <Who id={t.waitingOn} />
                    ) : (
                      <span className="font-mono text-xs">{t.blockedOn?.join(', ')}</span>
                    )}
                  </div>
                </>
              )}
              {t.delegation && (
                <>
                  <Prop icon={ArrowRightLeft} label="Delegated" />
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-3">
                    <span className="inline-flex items-center gap-1">
                      by <Who id={t.delegation.by} plain />
                    </span>
                    {t.delegation.budget_minutes !== undefined && (
                      <span>· {minutes(t.delegation.budget_minutes)} budget</span>
                    )}
                    {t.delegation.tokens !== undefined && (
                      <span>· {tokens(t.delegation.tokens)} tokens</span>
                    )}
                    {t.delegation.review && (
                      <span className="inline-flex items-center gap-1">
                        · review <Who id={t.delegation.review} plain />
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {t?.checkpoint && (
            <div className="mt-3 rounded-xl border border-info/20 bg-info/6 p-3 text-sm">
              <div className="label-caps !text-info">Checkpoint · {ago(t.checkpoint.at)}</div>
              <Markdown text={t.checkpoint.summary} className="md-tight mt-1 text-fg-2" />
              {t.checkpoint.next && (
                <div className="mt-1 text-fg-3">
                  Next: <Markdown inline text={t.checkpoint.next} />
                </div>
              )}
            </div>
          )}

          {milestone && data && (
            <MilestonePlan
              id={id}
              goal={data.body}
              events={events}
              nav={nav}
              edit={editPlan}
              onWrote={wrote}
            />
          )}

          {briefShown && t && (
            <BriefSection
              task={id}
              me={nav.me}
              brief={data?.brief}
              children={data?.children}
              closed={data?.closedSinceBrief}
              onWrote={wrote}
            />
          )}

          {open && t && TRIAGED.has(t.type) && (
            <div className="mt-4 rounded-xl border border-warn/20 bg-warn/[0.04] p-3">
              <div className="label-caps mb-2 !text-warn">
                {t.type === 'idea' ? 'Turn this idea into work' : 'Finding to triage'}
              </div>
              <TriageActions
                key={`${t.root}/${t.id}/${t.type}`}
                task={`${t.root}/${t.id}`}
                type={t.type}
                owner={t.owner}
                priority={t.priority}
                question={t.question && waitsOn(t.waitingOn, nav.me) ? t.question : undefined}
                me={nav.me}
                onDone={() => {
                  reload();
                  follow.toEnd();
                }}
              />
            </div>
          )}

          {t && (
            <div className="mt-4 flex flex-wrap gap-2">
              {reviewsMe && !reviewForm && (
                <>
                  <Button
                    kind="primary"
                    icon={Check}
                    onClick={() => post('verdict', { verdict: 'approve' })}
                  >
                    Approve
                  </Button>
                  <Button icon={Undo2} onClick={() => mover.request(t, 'todo')}>
                    Request changes
                  </Button>
                </>
              )}
              {hasWork && (
                <Button
                  icon={FileDiff}
                  onClick={() => setDiff(true)}
                  title="The diff of the commits the review names, from the local repo"
                >
                  View changes
                </Button>
              )}
              {t.type === 'publish' && (
                <Button
                  icon={Eye}
                  onClick={() => setPanel(panel === 'preview' ? null : 'preview')}
                  title="The approved files a publish hands over, rendered"
                >
                  Preview
                </Button>
              )}
              {adapter && (
                <Button
                  kind="primary"
                  icon={Rocket}
                  onClick={() => setPanel(panel === 'adapter' ? null : 'adapter')}
                  title={`Run the publish adapter ${adapter} on the approved files`}
                >
                  Publish
                </Button>
              )}
              {publishable && (
                <Button
                  kind={adapter ? 'plain' : 'primary'}
                  icon={Send}
                  onClick={() => setPanel(panel === 'publish' ? null : 'publish')}
                  title="Record the URL where you published the approved work"
                >
                  Mark published
                </Button>
              )}
              {open && (
                <Button
                  icon={ArrowRightLeft}
                  onClick={() => setPanel(panel === 'delegate' ? null : 'delegate')}
                >
                  Delegate
                </Button>
              )}
              {open && (
                <Button icon={Play} onClick={() => setPanel(panel === 'launch' ? null : 'launch')}>
                  Run agent
                </Button>
              )}
            </div>
          )}
          {reviewForm && t && (
            <ReviewForm
              id={id}
              nav={nav}
              criteria={criteria}
              results={data?.criteriaResults}
              onWrote={wrote}
            />
          )}
          {open && panel === 'delegate' && t && (
            <DelegateForm id={id} t={t} nav={nav} onDone={() => setPanel(null)} />
          )}
          {/* A gate of a workflow's plan (W5): your decision closes or rejects it, once the
              stages it waits for are done. */}
          {open &&
            t?.type === 'gate' &&
            t.owner === nav.me &&
            (t.status !== 'blocked' || t.unblocked) && (
              <div className="panel mt-4 p-3" data-gate-panel>
                <h3 className="label-caps mb-2">Your decision</h3>
                <GateActions
                  task={id}
                  gate={t.gate ?? { ask: t.title }}
                  me={nav.me}
                  onDone={() => {
                    reload();
                    refreshSoon();
                  }}
                />
              </div>
            )}
          {t?.type === 'publish' && panel === 'preview' && <PublishPreview id={id} />}
          {adapter && panel === 'adapter' && (
            <PublishAdapterForm
              id={id}
              adapter={adapter}
              done={republish}
              nav={nav}
              onDone={() => {
                setPanel(null);
                reload();
                refreshSoon();
              }}
            />
          )}
          {publishable && panel === 'publish' && (
            <PublishForm
              id={id}
              nav={nav}
              onDone={() => {
                setPanel(null);
                reload();
                refreshSoon();
              }}
            />
          )}
          {open && panel === 'launch' && t && (
            <LaunchForm id={id} owner={t.owner ?? ''} nav={nav} onDone={() => nav.go('runs')} />
          )}

          {/* A milestone's body is its goal, shown with the plan. */}
          {!milestone && data?.body.trim() && (
            <>
              <h3 className="label-caps mt-6 mb-2 flex items-center gap-1.5">
                <FileText size={12} /> Description
              </h3>
              <div
                className="md text-sm text-fg-2"
                dangerouslySetInnerHTML={{ __html: renderMarkdown(data.body) }}
              />
            </>
          )}

          {/* A milestone's one criterion shows with its plan. */}
          {!milestone && t && (criteria.length > 0 || open) && (
            <section data-done-when>
              <h3 className="label-caps mt-6 mb-2 flex items-center gap-1.5">
                <ListChecks size={12} /> Done when
                {open && !editCriteria && (
                  <button
                    type="button"
                    onClick={() => setEditCriteria(true)}
                    className="ml-auto inline-flex items-center gap-1 font-sans text-xs font-normal tracking-normal text-fg-4 normal-case hover:text-signal"
                  >
                    <Pencil size={11} /> {criteria.length > 0 ? 'Edit' : 'Add criteria'}
                  </button>
                )}
              </h3>
              {editCriteria ? (
                <CriteriaForm
                  task={id}
                  me={nav.me}
                  criteria={criteria}
                  onSaved={(res) => {
                    setEditCriteria(false);
                    wrote(res);
                  }}
                  onCancel={() => setEditCriteria(false)}
                />
              ) : criteria.length > 0 ? (
                <>
                  <CriteriaList
                    criteria={criteria}
                    results={data?.criteriaResults}
                    job={check.job}
                    judge={judge.job}
                    links={artifactLinks}
                  />
                  {criteria.some((c) => RUN_KINDS.has(c.kind) || c.kind === 'rubric') && (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      {criteria.some((c) => RUN_KINDS.has(c.kind)) && (
                        <RunChecksButton
                          check={check}
                          me={nav.me}
                          count={criteria.filter((c) => RUN_KINDS.has(c.kind)).length}
                        />
                      )}
                      {criteria.some((c) => c.kind === 'rubric') && (
                        <JudgeButton
                          judge={judge}
                          me={nav.me}
                          count={criteria.filter((c) => c.kind === 'rubric').length}
                        />
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-fg-4">
                  No criteria yet. Add a command, a check or a question someone can verify.
                </p>
              )}
            </section>
          )}

          {t && <WorkSection task={id} events={events} focus={artifactFocus} />}

          {t && <TaskScoresSection task={`${t.root}/${t.id}`} nav={nav} />}

          <h3 className="label-caps mt-7 mb-3 flex items-center gap-1.5">
            <History size={12} /> Conversation and history
            <span className="font-normal tracking-normal text-fg-4 normal-case">
              · oldest first, newest at the bottom
            </span>
          </h3>
          <Thread events={events} focus={focus} onRun={(run) => nav.go('runs', run)} />
          {follow.unseen > 0 && (
            <button
              type="button"
              onClick={follow.toEnd}
              className="sticky bottom-2 left-full z-10 ml-auto flex items-center gap-1.5 rounded-full bg-signal px-3 py-1 text-xs font-semibold text-ink-950 shadow-lg"
            >
              <ArrowDown size={13} /> {follow.unseen} new
            </button>
          )}
        </div>

        {open && t && (
          <Composer
            id={id}
            nav={nav}
            answer={waitsOnMe}
            asker={asker}
            ask={lastAsk ? `${t.title}\n${lastAsk.body}` : undefined}
            onSending={sending}
            onSent={wrote}
            onFailed={(p) => dispatch({ type: 'failed', pending: p })}
          />
        )}
        {/* A question stays a conversation: an answer never takes the box away (AO-0134). */}
        {!open && t?.type === 'question' && (
          <Composer
            id={id}
            nav={nav}
            answer={false}
            reply
            owner={t.owner ?? undefined}
            onSending={sending}
            onSent={wrote}
            onFailed={(p) => dispatch({ type: 'failed', pending: p })}
          />
        )}
      </div>
      {mover.dialog}
      {/* Next to the panel, not in it: it covers the window. */}
      {diff && <DiffDialog task={id} onClose={() => setDiff(false)} />}
    </div>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/10 bg-white/4 px-2.5 text-xs text-fg-2">
      {children}
    </span>
  );
}

function DueChip({ iso }: { iso: string }) {
  const d = dueLabel(iso);
  return (
    <span
      className={cx(
        'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs',
        d.overdue ? 'bg-bad/15 text-bad' : d.soon ? 'bg-warn/12 text-warn' : 'bg-white/5 text-fg-2',
      )}
      title={new Date(iso).toLocaleString()}
    >
      <CalendarClock size={13} /> Due {d.text}
      {d.overdue && ' · overdue'}
    </span>
  );
}

function Prop({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <span className="flex items-center gap-2 text-xs text-fg-3">
      <Icon size={14} className="text-fg-4" /> {label}
    </span>
  );
}

/** The status pill: a menu of every status, with the ones the protocol does not allow from here dimmed. */
function StatusMenu({ t, onPick }: { t: Task; onPick: (s: Status) => void }) {
  const cur = shownStatus(t);
  const info = statusInfo(cur);
  return (
    <Menu
      title="Status"
      value={cur === 'claimed' ? 'in-progress' : cur}
      width={280}
      onPick={(s) => onPick(s as Status)}
      items={STATUSES.filter((s) => s.key !== 'claimed').map((s) => {
        const m = moveTo(t, s.key);
        return {
          value: s.key,
          label: typeof m === 'string' ? s.label : m.label,
          icon: <StatusIcon status={s.key} />,
          hint: typeof m === 'string' && s.key !== cur ? m : undefined,
          disabled:
            typeof m === 'string' &&
            s.key !== cur &&
            !(s.key === 'in-progress' && cur === 'claimed'),
        };
      })}
      trigger={() => (
        <span
          className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium"
          style={{
            color: info.color,
            background: `color-mix(in oklab, ${info.color} 12%, transparent)`,
            boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${info.color} 30%, transparent)`,
          }}
        >
          <StatusIcon status={cur} size={13} />
          {info.label}
          {t.stale && <span className="text-warn">· stale</span>}
          <ChevronDown size={13} />
        </span>
      )}
    />
  );
}

/** The owner as a tag; picking another one reassigns the task. */
function OwnerField({ t, nav, id }: { t: Task; nav: Nav; id: string }) {
  const [editing, setEditing] = useState(false);
  const act = useAction();
  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        {ownerlessLabel(t) ? (
          <span className="text-xs text-fg-4">{ownerlessLabel(t)}</span>
        ) : (
          <Who id={t.owner} label />
        )}
        {!['done', 'parked'].includes(t.status) && (
          <button className="text-xs text-fg-4 hover:text-signal" onClick={() => setEditing(true)}>
            change
          </button>
        )}
      </div>
    );
  }
  return (
    <div>
      <AgentPicker
        value={[]}
        me={nav.me}
        autoFocus
        placeholder="New owner: agent, group or person"
        onChange={(v) => {
          if (!v[0]) return;
          act.run(
            () => api('POST', `/api/tasks/${q(id)}/assign`, { as: nav.me, to: v[0] }),
            () => {
              setEditing(false);
              refreshSoon();
            },
          );
        }}
      />
      <div className="mt-1 flex items-center gap-2">
        <button className="text-xs text-fg-4 hover:text-fg" onClick={() => setEditing(false)}>
          cancel
        </button>
        <ErrorLine error={act.error} />
      </div>
    </div>
  );
}

const EVENT_STYLE: Record<string, { icon: LucideIcon; color: string; label?: string }> = {
  comment: { icon: MessageSquare, color: '#b4bccb' },
  claim: { icon: Hand, color: '#5ce1e6' },
  start: { icon: Play, color: '#5aa9ff' },
  review: { icon: GitPullRequestArrow, color: '#b18cff', label: 'asked for review' },
  verdict: { icon: Eye, color: '#b18cff' },
  merge: { icon: GitMerge, color: '#3ddc97', label: 'merged' },
  done: { icon: Check, color: '#3ddc97' },
  delegate: { icon: ArrowRightLeft, color: '#ffc857' },
  'run-start': { icon: Bot, color: '#5ce1e6' },
  'run-end': { icon: Bot, color: '#7f8899' },
  block: { icon: CircleDot, color: '#ffb547' },
  ask: { icon: MessageCircleQuestion, color: '#ffb547', label: 'asked' },
  answer: { icon: Reply, color: '#3ddc97', label: 'answered' },
  retype: { icon: ListChecks, color: '#ffd166', label: 'changed the type' },
  plan: { icon: ListChecks, color: '#ff7eb6', label: 'proposed a plan' },
  'plan-approve': { icon: Check, color: '#3ddc97', label: 'approved the plan' },
  'plan-amend': { icon: ListChecks, color: '#ff7eb6', label: 'added to the plan' },
  'plan-reject': { icon: Undo2, color: '#ffb547', label: 'sent the plan back' },
  criteria: { icon: ListChecks, color: '#ffd166', label: 'changed the criteria' },
  'criteria-check': { icon: FlaskConical, color: '#5aa9ff', label: 'ran the checks' },
  brief: { icon: BookOpen, color: '#5ce1e6', label: 'wrote the brief' },
};

/**
 * Keeps the thread's end in view: `toEnd` scrolls there (after a send); events that arrive while
 * the reader is scrolled up count as `unseen` instead of moving the page under them.
 */
function useFollow(box: React.RefObject<HTMLDivElement | null>, count: number) {
  const [unseen, setUnseen] = useState(0);
  const last = useRef(count);
  const pinned = useRef(false);
  const toEnd = (): void => {
    pinned.current = true;
    setUnseen(0);
    requestAnimationFrame(() => {
      const el = box.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
  };
  useEffect(() => {
    const before = last.current;
    last.current = count;
    // The first load is not news.
    if (before === 0 || count <= before) return;
    const el = box.current;
    const near = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 160 : true;
    if (pinned.current || near) toEnd();
    else setUnseen((n) => n + count - before);
  }, [count]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onScroll = (): void => {
      const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      if (atEnd) setUnseen(0);
      else pinned.current = false;
    };
    el.addEventListener('scroll', onScroll);
    return () => el.removeEventListener('scroll', onScroll);
  }, [box]);
  return { unseen, toEnd };
}

/** How long a referenced event is kept in view while the panel loads, and how often it is checked. */
const HOLD_MS = 2500;
const HOLD_POLL_MS = 100;
/**
 * How a jump scrolls: smoothly, except in a window the system reports hidden, where a smooth
 * scroll does not move until the window shows.
 */
const centered = (): ScrollIntoViewOptions => ({
  behavior: document.visibilityState === 'hidden' ? 'auto' : 'smooth',
  block: 'center',
});
/** What you do in the panel that ends that hold: the position is yours from then on. */
const YOUR_SCROLL = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

function Thread({
  events,
  focus,
  onRun,
}: {
  events: OpsEvent[];
  focus?: TaskFocus;
  onRun: (run: string) => void;
}) {
  const pairs = pairAnswers(events);
  const [flash, setFlash] = useState<string | null>(null);
  // The pending flash timeout, cleared on unmount so it does not fire after the panel closes (or
  // after a test environment is torn down).
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Stops following a referenced event (see `jumpAndHold`). */
  const release = useRef<(() => void) | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(flashTimer.current);
      release.current?.();
    },
    [],
  );
  const flashOn = (id: string): void => {
    setFlash(id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };
  const jump = (id: string): void => {
    document.getElementById(`ev-${id}`)?.scrollIntoView(centered());
    flashOn(id);
  };
  /**
   * Jumps to a referenced event and keeps it in view while the panel settles: the description,
   * criteria, artifacts and scores above the thread load after the events and push the event
   * down. For a short time, each move of the event within the panel's content scrolls to it again
   * and restarts the flash, until you scroll or click in the panel yourself.
   */
  const jumpAndHold = (id: string): void => {
    release.current?.();
    jump(id);
    const el = document.getElementById(`ev-${id}`);
    const box = el?.closest<HTMLElement>('[data-panel-scroll]');
    if (!el || !box) return;
    // The event's place in the panel's content, the same however far the panel is scrolled.
    const place = (): number =>
      el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    let last = place();
    const until = Date.now() + HOLD_MS;
    const timer = setInterval(() => {
      if (!el.isConnected || Date.now() > until) return stop();
      const now = place();
      if (Math.abs(now - last) < 2) return;
      last = now;
      el.scrollIntoView(centered());
      flashOn(id);
    }, HOLD_POLL_MS);
    const stop = (): void => {
      clearInterval(timer);
      for (const type of YOUR_SCROLL) box.removeEventListener(type, stop);
      if (release.current === stop) release.current = undefined;
    };
    for (const type of YOUR_SCROLL) box.addEventListener(type, stop, { passive: true });
    release.current = stop;
  };
  // Jump to the referenced event once it has loaded, once per reference opened. The effect runs
  // after the rows are in the page; no animation frame, which never comes while the window is
  // behind another one.
  const jumped = useRef<number | null>(null);
  const target = focus ? findEvent(events, focus.event) : undefined;
  useEffect(() => {
    if (!focus || !target || jumped.current === focus.n) return;
    jumped.current = focus.n;
    jumpAndHold(target.id);
  }, [focus, target]);
  const byId = new Map(events.map((e) => [e.id, e]));
  return (
    <ol className="relative ml-3 border-l border-white/8">
      {events.map((e) => {
        const other = pairs.get(e.id);
        return (
          <EventRow
            key={e.id}
            e={e}
            onRun={onRun}
            flash={flash === e.id}
            link={
              e.type === 'answer' && other
                ? { text: `answers ${byId.get(other)?.actor ?? ''}'s question`, to: other }
                : e.type === 'ask' && other
                  ? { text: 'answered below', to: other }
                  : e.type === 'ask'
                    ? { text: 'waiting for an answer' }
                    : undefined
            }
            onJump={jump}
          />
        );
      })}
    </ol>
  );
}

function EventRow({
  e,
  onRun,
  link,
  flash,
  onJump,
}: {
  e: OpsEvent;
  onRun: (run: string) => void;
  link?: { text: string; to?: string };
  flash?: boolean;
  onJump: (id: string) => void;
}) {
  const style = EVENT_STYLE[e.type] ?? { icon: CircleDot, color: '#566074' };
  const Icon = style.icon;
  const extra =
    e.type === 'run-end'
      ? `${e.reason && e.reason !== 'exit' ? e.reason : `exit ${e.exit ?? '-'}`}${e.minutes !== undefined ? `, ${minutes(e.minutes)}` : ''}${e.tokens ? `, ${tokens(e.tokens)} tokens` : ''}`
      : e.priority
        ? priorityInfo(e.priority).label
        : e.task_type
          ? `to ${e.task_type}`
          : (e.verdict ?? e.ref ?? (e.on ? `on ${e.on.join(', ')}` : ''));
  const quiet =
    ['renew', 'progress', 'run-start', 'run-end', 'claim'].includes(e.type) && !e.body.trim();
  const said = [
    'comment',
    'review',
    'ask',
    'answer',
    'verdict',
    'delegate',
    'handoff',
    'block',
    'brief',
  ];
  // A run that resumed the session of an earlier one (`resume_on_changes`).
  const resumed = e.type === 'run-start' && e.session;
  const results =
    e.criteria && ['verdict', 'criteria-check', 'merge'].includes(e.type) ? e.criteria : null;
  return (
    <li id={`ev-${e.id}`} className={cx('relative pb-4 pl-6', quiet && 'pb-2.5')}>
      <span
        className="absolute top-0.5 -left-[11px] flex h-[21px] w-[21px] items-center justify-center rounded-full bg-ink-900"
        style={{ boxShadow: `0 0 0 1px color-mix(in oklab, ${style.color} 40%, transparent)` }}
      >
        <Icon size={11} color={style.color} />
      </span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
        <Who id={e.actor} size="xs" />
        <span className="font-medium" style={{ color: style.color }}>
          {style.label ?? e.type}
        </span>
        {extra && <span className="text-fg-3">{extra}</span>}
        {e.to && (
          <span className="inline-flex items-center gap-1 text-fg-4">
            → <Who id={e.to} size="xs" plain />
          </span>
        )}
        {e.forced && <span className="text-warn">forced</span>}
        {resumed && (
          <span
            data-resumed
            className="inline-flex items-center gap-1 rounded bg-info/10 px-1.5 text-[11px] text-info"
            title={`Resumed session ${e.session}`}
          >
            <RotateCcw size={10} /> Resumed
          </span>
        )}
        {e.decision && (
          <span
            data-event-decision
            className="rounded bg-signal/10 px-1.5 font-mono text-[11px] text-signal"
            title="This event records a decision; the Decisions view lists it"
          >
            decision {e.decision}
          </span>
        )}
        {link &&
          (link.to ? (
            <button
              type="button"
              className="text-signal hover:underline"
              onClick={() => onJump(link.to!)}
            >
              {link.text}
            </button>
          ) : (
            <span className="text-warn">{link.text}</span>
          ))}
        {e.run && (
          <button className="text-signal hover:underline" onClick={() => onRun(e.run!)}>
            log
          </button>
        )}
        {e.pending ? (
          <span className="ml-auto text-fg-4" data-pending>
            sending…
          </span>
        ) : (
          <span className="ml-auto text-fg-4" title={new Date(e.at).toLocaleString()}>
            {ago(e.at)}
          </span>
        )}
      </div>
      {e.body.trim() && (
        <div
          className={cx(
            'md mt-1.5 text-sm text-fg-2 transition-shadow',
            e.pending && 'opacity-60',
            said.includes(e.type) ? 'rounded-lg border px-3 py-2' : '',
            e.type === 'ask'
              ? 'border-warn/25 bg-warn/[0.05]'
              : e.type === 'answer'
                ? 'border-ok/25 bg-ok/[0.05]'
                : 'border-white/7 bg-white/[0.025]',
            flash && 'shadow-[0_0_0_2px_rgba(92,225,230,0.7)]',
          )}
          dangerouslySetInnerHTML={{ __html: renderMarkdown(e.body) }}
        />
      )}
      {results && Object.keys(results).length > 0 && <EventCriteria results={results} />}
      {e.type === 'criteria' && e.done_when && <EventDoneWhen list={e.done_when} />}
    </li>
  );
}

/**
 * The verdict of a review on a task with criteria: pass, fail or n/a per criterion with notes,
 * sent as the verdict's `criteria` map. **Approve** with a failed criterion asks first and then
 * sends `force`, as `swarmup verdict --force`; **Request changes** needs a message.
 */
function ReviewForm({
  id,
  nav,
  criteria,
  results,
  onWrote,
}: {
  id: string;
  nav: Nav;
  criteria: Criterion[];
  results?: Record<string, CriterionLast>;
  onWrote: (res: unknown) => void;
}) {
  const [marks, setMarks] = useState<ReviewMarks>({});
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const act = useAction();
  const failed = failedIds(marks);
  const wait = act.busy || uploading;
  const send = (verdict: 'approve' | 'changes', force = false): void =>
    act.run(async () => {
      const res = await api('POST', `/api/tasks/${q(id)}/verdict`, {
        as: nav.me,
        verdict,
        message: text,
        criteria: verdictCriteria(marks),
        ...(force ? { force: true } : {}),
      });
      setConfirm(false);
      setMarks({});
      setText('');
      onWrote(res);
      for (const n of notesOf(res)) toast(n);
    });
  return (
    <div data-review-form className="panel animate-rise mt-3 flex flex-col gap-3 p-4">
      <div className="label-caps">Review against the criteria</div>
      <CriteriaReview criteria={criteria} results={results} value={marks} onChange={setMarks} />
      <MentionArea
        value={text}
        onChange={setText}
        me={nav.me}
        rows={2}
        placeholder="What to fix, or why it is good"
        attach={{ task: id }}
        onUploading={setUploading}
      />
      {confirm && (
        <ForceApprove
          failed={failed}
          onConfirm={() => send('approve', true)}
          onCancel={() => setConfirm(false)}
        />
      )}
      <div className="flex items-center gap-2">
        <Button
          kind="primary"
          icon={Check}
          disabled={wait}
          onClick={() => (failed.length > 0 ? setConfirm(true) : send('approve'))}
        >
          Approve
        </Button>
        <Button
          icon={Undo2}
          disabled={!text.trim() || wait}
          title={text.trim() ? 'Sends the task back with your results' : 'Write what to fix first'}
          onClick={() => send('changes')}
        >
          Request changes
        </Button>
      </div>
      <ErrorLine error={act.error} />
    </div>
  );
}

const MENTION_RE = /(?:^|[^\w@])@([a-z*][a-z0-9]*:(?:[a-z][a-z0-9-]*[a-z0-9]|[a-z]|\*))/;

/**
 * The reply box at the bottom: `@` mentions, an optional agent to notify, and Ctrl+Enter, which
 * sends the highlighted button: Answer while the task waits on you, Reply on an answered
 * question, else Comment. Reply reopens the question with your text as the next round, so its
 * owner answers again.
 */
function Composer({
  id,
  nav,
  answer,
  asker,
  reply,
  owner,
  ask,
  onSending,
  onSent,
  onFailed,
}: {
  id: string;
  nav: Nav;
  answer: boolean;
  asker?: string;
  /** The task is an answered question: the primary button reopens it with the text. */
  reply?: boolean;
  owner?: string;
  /** The open ask the task waits on you for: a contradiction it names gets **Accept change**. */
  ask?: string;
  /** The text shows in the thread at once, as a pending event, before opsd answers. */
  onSending: (pending: OpsEvent) => void;
  /** opsd stored it: `res` holds the events it wrote, which replace the pending one. */
  onSent: (res: unknown, pending?: string) => void;
  /** The write failed: the pending event goes, and the text returns to the box. */
  onFailed: (pending: string) => void;
}) {
  const [text, setText] = useState('');
  const [to, setTo] = useState<string[]>([]);
  const act = useAction();
  const [uploading, setUploading] = useState(false);
  // The decision a comment or an answer records (AO-0109).
  const mark = useDecisionMark(text);
  const hold = !text.trim() || act.busy || uploading || mark.problem !== null;
  const others = useDirectory(nav.me).filter((e) => e.id !== nav.me && !e.group && e.configured);
  // The inbox takes one addressee per comment: the picked one, else the first @mention. Never the
  // writer: their own comment is not news to them.
  const mention = MENTION_RE.exec(text)?.[1];
  const picked = to[0] ?? mention;
  const target = picked === nav.me ? undefined : picked;
  const send = (action: 'comment' | 'answer' | 'reopen'): void => {
    // A reply reopens the question; that event marks no decision.
    if (hold || (action === 'reopen' && mark.on)) return;
    const message = text;
    const fields = mark.fields;
    const picks = to;
    const notify = action === 'comment' ? target || undefined : undefined;
    // Shown at once, before opsd answers (AO-0171). Without `me`, opsd refuses it anyway.
    const pending = nav.me ? pendingEvent(action, nav.me, message, notify) : null;
    if (pending) onSending(pending);
    setText('');
    setTo([]);
    mark.reset();
    act.run(async () => {
      try {
        const res = await api('POST', `/api/tasks/${q(id)}/${action}`, {
          as: nav.me,
          message,
          to: notify,
          ...fields,
        });
        onSent(res, pending?.id);
      } catch (err) {
        if (pending) onFailed(pending.id);
        // Back in the box, unless something new was typed meanwhile.
        setText((now) => (now.trim() ? now : message));
        setTo((now) => (now.length > 0 ? now : picks));
        throw err;
      }
    });
  };
  const primary: 'answer' | 'comment' | 'reopen' = answer ? 'answer' : reply ? 'reopen' : 'comment';
  const kbd = (
    <kbd className="ml-1 rounded bg-black/20 px-1 font-mono text-[10px] font-normal">
      Ctrl+Enter
    </kbd>
  );
  return (
    <div className="border-t border-white/7 bg-ink-900/95 px-6 py-3">
      {answer && (
        <div className="mb-2 flex items-center gap-2 text-xs text-warn">
          <MessageCircleQuestion size={13} />
          <span>
            {asker ? <Who id={asker} size="xs" plain /> : 'An agent'} is waiting for your answer.
          </span>
        </div>
      )}
      <MentionArea
        value={text}
        onChange={setText}
        me={nav.me}
        rows={2}
        placeholder={
          answer
            ? 'Your answer. Ctrl+Enter sends it as the answer'
            : reply
              ? 'Reply. Ctrl+Enter sends it and asks again'
              : 'Comment. @ mentions an agent; Ctrl+Enter sends'
        }
        onSubmit={() => send(primary)}
        attach={{ task: id }}
        onUploading={setUploading}
      />
      {answer && ask && <Contradiction text={ask} task={id} mark={mark} me={nav.me} />}
      <div className="mt-2">
        <DecisionMark mark={mark} me={nav.me} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        {others.length > 0 && (
          <div className="w-64" title="Puts this comment in that agent's inbox">
            <AgentPicker
              value={to}
              onChange={setTo}
              me={nav.me}
              noSelf
              placeholder="Notify an agent"
            />
          </div>
        )}
        {target && !to[0] && (
          <span className="text-xs text-fg-4">
            notifies <span style={{ color: identity(target).provider.color }}>{target}</span>
          </span>
        )}
        <div className="ml-auto flex gap-2">
          {reply && (
            <Button
              kind="primary"
              icon={Reply}
              disabled={hold || mark.on}
              onClick={() => send('reopen')}
              title={
                mark.on
                  ? 'A reply records no decision: send it as a comment, or turn Decision off'
                  : `Reopens the question with your reply, so ${owner ?? 'its owner'} answers again`
              }
            >
              Reply {kbd}
            </Button>
          )}
          {answer && (
            <Button
              kind="primary"
              icon={Reply}
              disabled={hold}
              onClick={() => send('answer')}
              title="Closes the question and puts the task back to todo, so the agent goes on"
            >
              Answer {kbd}
            </Button>
          )}
          <Button
            kind={primary === 'comment' ? 'primary' : 'plain'}
            icon={MessageSquare}
            disabled={hold}
            onClick={() => send('comment')}
            title={
              answer
                ? 'Adds a note; the question stays open and the task keeps waiting on you'
                : reply
                  ? 'Adds a note; the question stays closed'
                  : 'Adds a note to the task'
            }
          >
            Comment {primary === 'comment' && kbd}
          </Button>
        </div>
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-fg-4">
        {reply ? (
          <>
            <b className="font-semibold text-fg-3">Reply</b> reopens the question with your text as
            the next round; {owner ?? 'its owner'} answers again and the answer lands in your inbox.{' '}
            <b className="font-semibold text-fg-3">Comment</b> adds a note and keeps it closed.
          </>
        ) : answer ? (
          <>
            <b className="font-semibold text-fg-3">Answer</b> closes the question and puts the task
            back to todo, so the agent goes on. <b className="font-semibold text-fg-3">Comment</b>{' '}
            adds a note; the task keeps waiting on you.
          </>
        ) : (
          <>
            <b className="font-semibold text-fg-3">Comment</b> adds a note to the task.
            {others.length > 0 && ' Notify, or an @mention, also puts it in that inbox.'}
          </>
        )}
      </p>
      <ErrorLine error={act.error} />
    </div>
  );
}

const BUDGETS = ['30m', '1h', '2h', '4h', '8h'];

function DelegateForm({
  id,
  t,
  nav,
  onDone,
}: {
  id: string;
  t: Task;
  nav: Nav;
  onDone: () => void;
}) {
  const [to, setTo] = useState<string[]>([]);
  const [review, setReview] = useState<string[]>(t.delegation?.review ? [t.delegation.review] : []);
  const [budget, setBudget] = useState('2h');
  const [tok, setTok] = useState('');
  const [due, setDue] = useState<Due | null>(null);
  const [msg, setMsg] = useState('');
  const act = useAction();
  const sameProvider =
    to[0] &&
    review[0] &&
    !review[0].startsWith('human:') &&
    !to[0].startsWith('*:') &&
    to[0].split(':')[0] === review[0].split(':')[0];
  return (
    <div className="panel animate-rise mt-3 flex flex-col gap-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Delegate to">
          <AgentPicker
            value={to}
            onChange={setTo}
            me={nav.me}
            placeholder="Agent, group or person"
            autoFocus
          />
        </Field>
        <Field
          label="Reviewer"
          hint={
            sameProvider ? (
              <span className="text-warn">Pick another provider than the delegate</span>
            ) : undefined
          }
        >
          <AgentPicker
            value={review}
            onChange={setReview}
            me={nav.me}
            noGroups
            placeholder="Who reviews"
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Budget">
          <div className="flex items-center gap-1">
            {BUDGETS.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBudget(b)}
                className={cx(
                  'h-[34px] rounded-lg px-2.5 font-mono text-xs transition',
                  budget === b
                    ? 'bg-signal/15 text-signal ring-1 ring-signal/40'
                    : 'bg-white/5 text-fg-3 hover:bg-white/10',
                )}
              >
                {b}
              </button>
            ))}
            <Input
              value={BUDGETS.includes(budget) ? '' : budget}
              onChange={setBudget}
              placeholder="other"
              className="w-20"
            />
          </div>
        </Field>
        <Field label="Tokens">
          <Input value={tok} onChange={setTok} placeholder="400k" className="w-24" />
        </Field>
        <Field label="Due">
          <DuePicker value={due} onChange={setDue} />
        </Field>
      </div>
      <Field label="Note">
        <MentionArea
          value={msg}
          onChange={setMsg}
          me={nav.me}
          rows={2}
          placeholder="What to do, what done means"
        />
      </Field>
      <div className="flex items-center gap-2">
        <Button
          kind="primary"
          icon={ArrowRightLeft}
          disabled={!to[0] || act.busy}
          onClick={() =>
            act.run(
              () =>
                api('POST', `/api/tasks/${q(id)}/delegate`, {
                  as: nav.me,
                  to: to[0],
                  budget: budget || undefined,
                  tokens: tok || undefined,
                  due: dueToApi(due) || undefined,
                  review: review[0] || undefined,
                  message: msg,
                }),
              () => {
                refreshSoon();
                onDone();
              },
            )
          }
        >
          Delegate
        </Button>
        <Button kind="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <ErrorLine error={act.error} />
    </div>
  );
}

/** One file of `GET /api/tasks/:id/preview`. */
interface PreviewFile {
  path: string;
  kind: 'markdown' | 'image' | 'text';
  text?: string;
  data?: string;
}

/**
 * **Preview** on a publish task (W8 phase 3): the approved files a publish hands over, at the
 * approved commit, with Markdown rendered as the app renders any text.
 */
export function PublishPreview({ id }: { id: string }) {
  const { data, error } = useData<{ commit: string; files: PreviewFile[] }>(
    `/api/tasks/${q(id)}/preview`,
  );
  return (
    <div data-publish-preview className="panel animate-rise mt-3 flex flex-col gap-4 p-4">
      {!data && !error && <span className="text-xs text-fg-4">Reading the approved files…</span>}
      <ErrorLine error={error} />
      {data && (
        <span className="text-[11px] text-fg-4">
          What a publish hands over, at {data.commit.slice(0, 10)}
        </span>
      )}
      {data?.files.map((f) => (
        <section key={f.path} data-preview-file={f.path} className="flex flex-col gap-2">
          <span className="font-mono text-[11px] text-fg-3">{f.path}</span>
          {f.kind === 'image' ? (
            f.data ? (
              <img src={f.data} alt={f.path} className="max-w-full rounded-md" />
            ) : (
              <span className="text-xs text-fg-4">Too large to show</span>
            )
          ) : f.kind === 'markdown' ? (
            <Markdown text={f.text ?? ''} />
          ) : (
            <pre className="overflow-x-auto text-xs">{f.text}</pre>
          )}
        </section>
      ))}
    </div>
  );
}

/** The adapter a `publish:<name>` label names, if any. */
export function publishAdapterLabel(labels: readonly string[] | undefined): string | undefined {
  const l = (labels ?? []).find((x) => x.startsWith('publish:'));
  return l ? l.slice('publish:'.length).trim() || undefined : undefined;
}

/**
 * swarmupd's refusal of a publish in the app's words: the CLI's "adapter X already ran on these
 * files (<event id> by <actor>, <time>); pass --again …" names the adapter and a local time, and
 * points at **Again** instead of the flag. Any other error as it came.
 */
export function publishRefusal(error: string | null): ReactNode {
  if (!error) return null;
  const ran = /adapter (\S+) already ran on these files \(([^)]*)\); pass --again/.exec(error);
  if (ran) {
    const at = ran[2]!.split(/[\s,]+/).at(-1) ?? '';
    return (
      <>
        Already published these files with {ran[1]} on {localTime(at)}. Tick <b>Again</b> to publish
        them again.
      </>
    );
  }
  if (/ is \S+; pass --again to publish it again/.test(error)) {
    return (
      <>
        The task is closed. Tick <b>Again</b> to publish it again.
      </>
    );
  }
  return error;
}

/**
 * Publishes the task with its adapter (W8 phase 3): swarmupd records the attempt, hands the
 * adapter the approved files and records the URL it prints. It runs once for the same files;
 * **Again** runs it once more. The form lists the files and commit the preview reads, and the
 * publish sends that commit, those paths and this adapter, so a base branch that moved, a
 * changed label or a new `blocked_by` since can't change what goes out.
 */
export function PublishAdapterForm({
  id,
  adapter,
  nav,
  onDone,
  done: closed = false,
}: {
  id: string;
  adapter: string;
  nav: Nav;
  onDone: () => void;
  /** The task is done: swarmupd publishes it only again, so Again stays ticked. */
  done?: boolean;
}) {
  const [ticked, setAgain] = useState(false);
  const again = closed || ticked;
  const act = useAction();
  const done = useRef<{ url?: string; problems?: string[] } | null>(null);
  const preview = useData<{ commit: string; files: PreviewFile[] }>(`/api/tasks/${q(id)}/preview`);
  const what = preview.data;
  return (
    <div data-publish-adapter className="panel animate-rise mt-3 flex flex-col gap-3 p-4">
      <p className="text-sm text-fg-2">
        Runs the adapter <span className="font-mono">{adapter}</span> on the approved files at the
        approved commit. It publishes for real, once for these files, and records the URL it prints.
      </p>
      {!what && !preview.error && (
        <span className="text-xs text-fg-4">Reading the approved files…</span>
      )}
      <ErrorLine error={preview.error} />
      {what && (
        <div data-publish-files className="text-xs text-fg-3">
          At <span className="font-mono">{what.commit.slice(0, 10)}</span>:{' '}
          {what.files.map((f) => f.path).join(', ') || 'no files'}
        </div>
      )}
      <label className="flex items-center gap-2 text-xs text-fg-3">
        <input
          type="checkbox"
          checked={again}
          disabled={closed}
          onChange={(e) => setAgain(e.target.checked)}
        />
        Again: run it even though it ran on these files before
      </label>
      {closed && (
        <span className="-mt-1 text-[11px] text-fg-4">
          The task is done: a publish now runs the adapter again.
        </span>
      )}
      <div className="flex items-center gap-2">
        <Button
          kind="primary"
          icon={Rocket}
          disabled={act.busy || !what || what.files.length === 0}
          onClick={() =>
            act.run(
              async () => {
                done.current = (await api('POST', `/api/tasks/${q(id)}/publish`, {
                  as: nav.me,
                  adapter,
                  commit: what!.commit,
                  artifacts: what!.files.map((f) => f.path),
                  ...(again ? { again: true } : {}),
                })) as { url?: string; problems?: string[] };
              },
              () => {
                const r = done.current;
                // Live either way; a step of recording it that failed is named, never retried.
                toast(
                  r?.problems?.length
                    ? `Published at ${r.url}, but ${r.problems.join('; ')}`
                    : `Published with ${adapter}: the task is done`,
                );
                onDone();
              },
            )
          }
        >
          {act.busy ? 'Publishing…' : 'Publish now'}
        </Button>
      </div>
      <ErrorLine error={publishRefusal(act.error)} />
    </div>
  );
}

/**
 * Records that a person published the work (W8): the URL it went live at and, optionally, the
 * file published. swarmupd tags the commit, closes the task and runs its `when: publish` checks.
 */
export function PublishForm({ id, nav, onDone }: { id: string; nav: Nav; onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [artifact, setArtifact] = useState('');
  const act = useAction();
  const u = url.trim();
  const urlError = u && !/^https?:\/\/\S+$/i.test(u) ? 'An http or https URL' : null;
  return (
    <div data-publish-form className="panel animate-rise mt-3 flex flex-col gap-3 p-4">
      <div className="flex items-end gap-3">
        <Field
          label="Published at"
          className="flex-1"
          hint={urlError ? <span className="text-warn">{urlError}</span> : undefined}
        >
          <Input
            value={url}
            onChange={setUrl}
            placeholder="https://x.com/you/status/1"
            autoFocus
            className="font-mono"
          />
        </Field>
        <Field label="File published (optional)" className="flex-1">
          <Input
            value={artifact}
            onChange={setArtifact}
            placeholder="posts/x-thread.md"
            className="font-mono"
          />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Button
          kind="primary"
          icon={Send}
          disabled={!u || Boolean(urlError) || act.busy}
          onClick={() =>
            act.run(
              () =>
                api('POST', `/api/tasks/${q(id)}/published`, {
                  as: nav.me,
                  url: u,
                  ...(artifact.trim() ? { artifact: artifact.trim() } : {}),
                }),
              () => {
                toast('Recorded the publish: the task is done');
                onDone();
              },
            )
          }
        >
          Record publish
        </Button>
        <span className="text-[11px] text-fg-4">
          Tags the approved commit and runs the checks that hold after publishing.
        </span>
      </div>
      <ErrorLine error={act.error} />
    </div>
  );
}

function LaunchForm({
  id,
  owner,
  nav,
  onDone,
}: {
  id: string;
  owner: string;
  nav: Nav;
  onDone: () => void;
}) {
  const [agent, setAgent] = useState<string[]>(
    owner && !owner.includes('*') && !owner.startsWith('human:') ? [owner] : [],
  );
  const [budget, setBudget] = useState('');
  const act = useAction();
  return (
    <div className="panel animate-rise mt-3 flex items-end gap-3 p-4">
      <Field label="Agent" className="flex-1">
        <AgentPicker
          value={agent}
          onChange={setAgent}
          me={nav.me}
          noGroups
          runnable
          placeholder="Who runs it"
          autoFocus
        />
      </Field>
      <Field label="Budget">
        <Input value={budget} onChange={setBudget} placeholder="2h" className="w-20" />
      </Field>
      <Button
        kind="primary"
        icon={Play}
        disabled={!agent[0] || act.busy}
        onClick={() =>
          act.run(
            () =>
              api('POST', '/api/runs', { agent: agent[0], task: id, budget: budget || undefined }),
            onDone,
          )
        }
      >
        Start run
      </Button>
      <ErrorLine error={act.error} />
    </div>
  );
}
