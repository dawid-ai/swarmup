// Start a workflow (W5): pick one of a root's workflows (`workflows/<id>.yaml`), fill in its
// parameters, and start it, as `swarmup workflow start` does. A workflow with `approval: starter`
// is approved by your start and its tasks are created; any other waits in the Inbox as a plan.
import { Play, Workflow } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, refreshSoon, useData } from '../api';
import { Button, ErrorLine, Field, Input, Modal, Select, toast, useAction } from '../components';
import type { WorkflowInfo } from '../types';
import { useProjectLabel } from './project-label';

/** The key of a workflow in the dialog's choice: root and id. */
const keyOf = (w: Pick<WorkflowInfo, 'root' | 'id'>): string => `${w.root}/${w.id}`;

/** The parameters a start sends: the values filled in, then each default the person left alone. */
export function startParams(
  w: WorkflowInfo,
  values: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, p] of Object.entries(w.params)) {
    const v = values[k]?.trim() ?? '';
    if (v) out[k] = v;
    else if (p?.default !== undefined) out[k] = p.default;
  }
  return out;
}

/**
 * What a value that goes into a command criterion may be, as core's `COMMAND_VALUE_RE` says:
 * letters, digits and `. _ / : @ -`, not starting with `-`, 200 characters at most.
 */
const COMMAND_VALUE_RE = /^[A-Za-z0-9_./:@][A-Za-z0-9_./:@-]{0,199}$/;

/** The hint under a parameter that goes into a command criterion. */
export const COMMAND_PARAM_HINT =
  'Goes into a check command: letters, digits and . _ / : @ - only, not starting with -.';

/**
 * Why the start would refuse the value of parameter `k`, or null: a value that does not match
 * the parameter's `pattern`, or one that cannot go into the command criterion it fills. swarmupd
 * checks the same at start; this says it before you press **Start**.
 */
export function paramProblem(w: WorkflowInfo, k: string, value: string): string | null {
  const p = w.params[k];
  const v = value.trim() || p?.default || '';
  if (!v) return null;
  if (p?.pattern) {
    let ok = true;
    try {
      ok = new RegExp(`^(?:${p.pattern})$`, 'u').test(v);
    } catch {
      // A bad pattern is the workflow's problem; swarmupd names it.
    }
    if (!ok) return `${k} must match ${p.pattern}`;
  }
  if (w.command_params?.includes(k) && !COMMAND_VALUE_RE.test(v)) {
    return `${k} goes into a check command, so it takes only letters, digits and . _ / : @ - (no spaces or shell characters, not starting with -)`;
  }
  return null;
}

/** The required parameters without a value, by name. */
export function missingParams(w: WorkflowInfo, values: Record<string, string>): string[] {
  return Object.entries(w.params)
    .filter(([k, p]) => p?.required && p.default === undefined && !values[k]?.trim())
    .map(([k]) => k);
}

export function StartWorkflow(props: {
  me: string | null;
  onClose: () => void;
  /** The milestone was created: its ref. */
  onStarted: (ref: string) => void;
  /** Opens with this workflow chosen, as `root/id` or `id`. */
  initial?: string;
  /** Opens the Workflows view, where a person creates one. */
  onOpenWorkflows?: () => void;
  /**
   * The project (data root) New task chose: only its workflows are offered. Without it, every
   * project's workflows are, each with its project's name.
   */
  root?: string;
}) {
  const list = useData<WorkflowInfo[]>('/api/workflows');
  const label = useProjectLabel();
  const scope = props.root;
  const mine = useMemo(
    () => (list.data ?? []).filter((w) => scope === undefined || w.root === scope),
    [list.data, scope],
  );
  const usable = useMemo(() => mine.filter((w) => w.ok), [mine]);
  const broken = mine.filter((w) => !w.ok);
  const [chosen, setChosen] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [title, setTitle] = useState('');
  const act = useAction();
  useEffect(() => {
    if (chosen || usable.length === 0) return;
    const want = props.initial;
    const hit = want ? usable.find((w) => keyOf(w) === want || w.id === want) : undefined;
    setChosen(keyOf(hit ?? usable[0]!));
  }, [usable, chosen, props.initial]);
  const w = usable.find((x) => keyOf(x) === chosen);
  const missing = w ? missingParams(w, values) : [];
  const invalid = w
    ? Object.keys(w.params).flatMap((k) => {
        const why = paramProblem(w, k, values[k] ?? '');
        return why ? [[k, why] as const] : [];
      })
    : [];
  const start = (): void => {
    if (!w || missing.length > 0 || invalid.length > 0) return;
    act.run(async () => {
      const res = await api<{ milestone: { id: string }; approved: boolean; created: unknown[] }>(
        'POST',
        '/api/workflows/start',
        {
          as: props.me,
          id: w.id,
          root: w.root,
          params: startParams(w, values),
          ...(title.trim() ? { title: title.trim() } : {}),
        },
      );
      // Qualified by its root: a bare id may also name a task of another project.
      const ref = `${w.root}/${res.milestone.id}`;
      toast(
        res.approved
          ? `Started ${w.id} as ${res.milestone.id}: ${res.created.length} task(s) created`
          : `Started ${w.id} as ${res.milestone.id}: its plan waits for approval in the Inbox`,
      );
      refreshSoon();
      props.onStarted(ref);
    });
  };
  return (
    <Modal title="Start a workflow" icon={Workflow} onClose={props.onClose} width={600}>
      <div className="flex flex-col gap-4" data-start-workflow>
        <ErrorLine error={list.error} />
        {list.data && usable.length === 0 && (
          <div className="flex flex-col items-start gap-2 text-sm text-fg-3" data-no-workflows>
            <p>
              {scope === undefined ? 'No workflows yet.' : `${label(scope)} has no workflows yet.`}{' '}
              Create one in <b>Workflows</b>, under Agents in the sidebar, from a starter template
              (feature, bug fix, content piece, campaign launch) or blank.
            </p>
            {props.onOpenWorkflows && (
              <Button icon={Workflow} onClick={props.onOpenWorkflows}>
                Open Workflows
              </Button>
            )}
          </div>
        )}
        {usable.length > 0 && (
          <Field label="Workflow">
            <Select
              value={chosen}
              onChange={(v) => {
                setChosen(v);
                setValues({});
              }}
              options={usable.map((x) => [
                keyOf(x),
                `${scope === undefined ? `${label(x.root)}: ` : ''}${x.title ?? x.id}`,
              ])}
            />
          </Field>
        )}
        {w && (
          <>
            {w.description && <p className="-mt-2 text-xs text-fg-3">{w.description}</p>}
            <p className="-mt-2 text-xs text-fg-4" data-approval={w.approval}>
              {`${w.stages} ${w.stages === 1 ? 'stage' : 'stages'}. `}
              {w.approval === 'starter'
                ? 'Your start approves the plan, and its tasks are created.'
                : 'The plan waits for your approval in the Inbox.'}
            </p>
            {Object.entries(w.params).map(([k, p]) => (
              <Field
                key={k}
                label={`${k}${p?.required && p.default === undefined ? ' *' : ''}`}
                hint={
                  <>
                    {p?.description}
                    {w.command_params?.includes(k) && !p?.options && (
                      <span className="block" data-command-param={k}>
                        {COMMAND_PARAM_HINT}
                      </span>
                    )}
                    {invalid.some(([n]) => n === k) && (
                      <span className="block text-bad" data-param-problem={k}>
                        {invalid.find(([n]) => n === k)![1]}
                      </span>
                    )}
                  </>
                }
              >
                {p?.options ? (
                  <Select
                    value={values[k] ?? p.default ?? ''}
                    onChange={(v) => setValues({ ...values, [k]: v })}
                    options={[
                      ...(p.default === undefined
                        ? ([['', 'pick one']] as Array<[string, string]>)
                        : []),
                      ...p.options.map((o): [string, string] => [o, o]),
                    ]}
                  />
                ) : (
                  <Input
                    value={values[k] ?? ''}
                    onChange={(v) => setValues({ ...values, [k]: v })}
                    placeholder={p?.default ?? ''}
                  />
                )}
              </Field>
            ))}
            <Field label="Milestone title" hint="Empty: the title the workflow gives.">
              <Input value={title} onChange={setTitle} placeholder="From the workflow" />
            </Field>
          </>
        )}
        {broken.length > 0 && (
          <p className="text-xs text-warn">
            {broken.map((b) => b.id).join(', ')} do not check: run swarmup validate.
          </p>
        )}
        <div className="flex items-center gap-2 border-t border-white/6 pt-4">
          {/* With nothing to start, Start would do nothing: only Cancel and Open Workflows. */}
          {!(list.data && usable.length === 0) && (
            <Button
              kind="primary"
              icon={Play}
              disabled={act.busy || !w || missing.length > 0 || invalid.length > 0}
              onClick={start}
            >
              Start
            </Button>
          )}
          <Button kind="ghost" onClick={props.onClose}>
            Cancel
          </Button>
          {missing.length > 0 && (
            <span className="text-xs text-fg-4">Fill in {missing.join(', ')}</span>
          )}
          <div className="min-w-0 flex-1">
            <ErrorLine error={act.error} />
          </div>
        </div>
      </div>
    </Modal>
  );
}
