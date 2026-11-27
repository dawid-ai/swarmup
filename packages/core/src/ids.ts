// Actor ids are `<runtime>:<role>` for agents (`claude:engineer`) and `human:<name>` for people.
// The runtime has no hyphen, so the file slug `<runtime>-<role>` maps back to exactly one id.
const ACTOR_RE = /^([a-z][a-z0-9]*):([a-z][a-z0-9-]*)$/;
const OWNER_RE = /^(?:[a-z][a-z0-9]*:(?:[a-z][a-z0-9-]*|\*)|\*:[a-z][a-z0-9-]*)$/;
const TASK_RE = /^([A-Za-z][A-Za-z0-9]*)-(\d+)$/;

export class OpsError extends Error {
  constructor(
    message: string,
    /** 1: refused (lost a claim, not allowed, wrong state). 2: bad input. */
    readonly code: 1 | 2 = 1,
  ) {
    super(message);
    this.name = 'OpsError';
  }
}

export function isActorId(s: string): boolean {
  return ACTOR_RE.test(s);
}

/**
 * An owner is an actor id, a runtime wildcard such as `claude:*` (any role of that provider), or a
 * role wildcard such as `*:engineer` (that role on any provider).
 */
export function isOwnerId(s: string): boolean {
  return OWNER_RE.test(s);
}

export function assertActor(s: string, what = 'actor'): string {
  if (!isActorId(s)) {
    throw new OpsError(`bad ${what} id '${s}': use <runtime>:<role> or human:<name>`, 2);
  }
  return s;
}

export function assertOwner(s: string): string {
  if (!isOwnerId(s)) {
    throw new OpsError(
      `bad owner '${s}': use <runtime>:<role>, <runtime>:*, *:<role> or human:<name>`,
      2,
    );
  }
  return s;
}

export function runtimeOf(actor: string): string {
  return actor.split(':')[0] ?? '';
}

export function isHuman(actor: string): boolean {
  return actor.startsWith('human:');
}

export function isOrchestrator(actor: string): boolean {
  return actor.endsWith(':orchestrator');
}

/**
 * True for a PM agent (`claude:pm`, `codex:pm`). The PM triages findings, routes work and answers
 * agents' asks, so the person sees only what needs them (AO-0173).
 */
export function isPm(actor: string): boolean {
  return !isHuman(actor) && actor.endsWith(':pm');
}

/** Returns true when `actor` is `owner` or falls under its runtime wildcard. */
export function ownerMatches(owner: string | null | undefined, actor: string): boolean {
  if (!owner) return false;
  if (owner === actor) return true;
  if (owner.startsWith('*:')) return !isHuman(actor) && roleOf(owner) === roleOf(actor);
  return owner.endsWith(':*') && runtimeOf(owner) === runtimeOf(actor);
}

/** The part of an id after the colon: `engineer` in `claude:engineer`. */
export function roleOf(actor: string): string {
  return actor.slice(actor.indexOf(':') + 1);
}

/** True for an owner that names a group (`claude:*`, `*:engineer`) rather than one actor. */
export function isWildcard(owner: string): boolean {
  return owner.endsWith(':*') || owner.startsWith('*:');
}

export function actorSlug(actor: string): string {
  return actor.replace(':', '-');
}

export function slugToActor(slug: string): string {
  const i = slug.indexOf('-');
  return i < 0 ? slug : `${slug.slice(0, i)}:${slug.slice(i + 1)}`;
}

export function formatTaskId(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, '0')}`;
}

export function parseTaskId(s: string): { prefix: string; n: number } | null {
  const m = TASK_RE.exec(s.trim());
  if (!m) return null;
  return { prefix: m[1]!.toUpperCase(), n: Number(m[2]) };
}

/**
 * A task reference in free text: `AO-0047`, `root/AO-0047`, or `AO-0014#<event id>`. The app links
 * the same form (packages/desktop/ui/src/lib/refs.ts), so keep the two patterns in step.
 */
const TASK_REF_RE = /(?:^|[^\w./-])(?:[A-Za-z0-9][\w.-]*\/)?[A-Z][A-Z0-9]*-\d{4,}(?![\w-])/;

/** Whether the text names a task in the form the app links. */
export function hasTaskRef(text: string): boolean {
  return TASK_REF_RE.test(text);
}

const TASK_REFS_RE = /(?:^|[^\w./-])((?:[A-Za-z0-9][\w.-]*\/)?[A-Z][A-Z0-9]*-\d{4,})(?![\w-])/g;

/** Every task the text names (`AO-0047`, `root/AO-0047`), once each, in order. */
export function taskRefs(text: string): string[] {
  return [...new Set([...text.matchAll(TASK_REFS_RE)].map((m) => m[1]!))];
}

/** Every project the text names as `project:<name>`, the form the # picker inserts. */
export function projectRefs(text: string): string[] {
  const re = /(?:^|[^\w-])project:([A-Za-z0-9][\w.-]*[A-Za-z0-9]|[A-Za-z0-9])/g;
  return [...new Set([...text.matchAll(re)].map((m) => m[1]!))];
}

/** Fewer words than this reads as a fragment, not a sentence a person can act on. */
const MIN_WORDS = 5;

/**
 * Soft checks for a message to a person (AO-0057): the reader must see what it is about and what
 * they need to do without remembering or searching. Returns notes to print; never refuses.
 * `onTask`: the message is an event of a task, and the inbox, the app and `show` print it with
 * that task's id, so it need not name a task itself.
 */
export function messageNotes(message: string, opts: { onTask?: boolean } = {}): string[] {
  const notes: string[] = [];
  if (!opts.onTask && !hasTaskRef(message)) {
    notes.push(
      'the message names no task: write the task id (AO-0014), and AO-0014#<event id> or the date and author for a comment, so the reader can open it',
    );
  }
  if (message.trim().split(/\s+/).filter(Boolean).length < MIN_WORDS) {
    notes.push(
      'the message is shorter than a sentence: say what it is about and the decision or action you need',
    );
  }
  return notes;
}

/**
 * `done_when` as a list of one-line checks, or undefined when there are none (AO-0290). Accepts
 * what a hand-written `task.md` can hold: one string or a list. A string with several lines is
 * one check per line, and a leading list marker is dropped.
 */
export function doneWhenLines(value: unknown): string[] | undefined {
  const items = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  const lines = items
    .flatMap((item) => String(item).split(/\r?\n/))
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : undefined;
}

/** Programs that are a whole command on their own, such as `pytest`. */
const BARE_COMMAND_RE =
  /^(?:npx|make|pytest|tox|vitest|jest|mocha|tsc|eslint|prettier|ruff|mypy|rspec|rake|phpunit|ctest|ninja|just)$/;

/**
 * Programs an agent runs to check work. A span that starts with one of these and has an
 * argument is a command; an unknown first word needs other evidence (see `isCommand`), because
 * prose in code font (`has identical copies`) starts with a lower-case word too.
 */
const KNOWN_PROGRAM_RE =
  /^(?:npm|npx|pnpm|yarn|bun|deno|node|tsx|ts-node|tsc|vitest|jest|mocha|playwright|cypress|eslint|prettier|biome|swarmup|ops|git|gh|python3?|py|pip3?|pipx|uv|poetry|pytest|tox|ruff|mypy|cargo|rustc|go|make|cmake|ctest|ninja|just|dotnet|java|mvn|gradle|gradlew|ruby|bundle|rake|rspec|php|composer|phpunit|docker|podman|kubectl|helm|terraform|curl|wget|bash|sh|zsh|pwsh|powershell|cmd|grep|rg|ls|cat|diff|jq|sed|awk|electron|vite|webpack|rollup|esbuild|turbo|nx)(?:\.(?:exe|cmd|bat))?$/;

/**
 * Known programs whose name is also an English word. Prose in code font starts with them too
 * (`make sure it works`, `go to the page`), so an argument alone is no sign of a command: the
 * arguments must fit the program (see `fitsProgram`).
 */
const TARGET_PROGRAM_RE = /^(?:make|just|rake|ninja)$/;
const FILE_PROGRAM_RE = /^(?:cat|diff|ls|java|ruby)$/;
const SUBCOMMANDS: Record<string, RegExp> = {
  go: /^(?:build|test|vet|run|fmt|mod|generate|install|list|get|version|tool|clean|doc|env|work)$/,
  cargo:
    /^(?:build|test|check|clippy|fmt|run|doc|bench|install|update|publish|tree|metadata|nextest|audit|\+\w+)$/,
  bundle: /^(?:exec|install|update|check|outdated|audit)$/,
  poetry: /^(?:run|install|check|build|lock|show|update)$/,
  helm: /^(?:lint|template|install|upgrade|test|status|list|dependency|version)$/,
  composer: /^(?:install|update|test|validate|run|run-script|audit|exec)$/,
  turbo: /^(?:run|build|test|lint|typecheck|prune)$/,
};

/** Usual names of a build target or recipe, for `make test` and the like. */
const TARGET_RE =
  /^(?:all|test|tests|check|lint|build|clean|install|dist|release|typecheck|format|fmt|docs?|ci|verify|e2e|coverage|run|dev|default|spec|bench)$/;

/** Words of a sentence that no target, subcommand argument or file is named after. */
const PROSE_WORD_RE =
  /^(?:a|an|the|it|its|is|are|was|be|to|of|and|or|but|for|with|on|in|at|by|from|that|this|these|those|sure|so|if|when|then|not|no|we|you|i|they|there|here|again|now|still|also)$/i;

/** A word that a sentence does not hold: a flag, `VAR=value`, or a name with a digit or `_=./\:-`. */
function machineWord(word: string): boolean {
  return /^--?[A-Za-z]/.test(word) || /[\d_=./\\:-]/.test(word.replace(/[.,;:]$/, ''));
}

/**
 * Whether the arguments fit a program whose name is also an English word:
 *
 * - `make`, `just`, `rake`, `ninja`: every argument is a usual target name (`test`, `lint`) or
 *   a machine word (`build-all`, `-j4`, `CC=gcc`);
 * - `go`, `cargo`, `bundle`, `poetry`, `helm`, `composer`, `turbo`: the first argument that is
 *   not a flag is one of the program's subcommands;
 * - `cat`, `diff`, `ls`, `java`, `ruby`: an argument is a flag or a path.
 *
 * In every case a sentence word (`the`, `to`, `sure`) among the arguments means prose. Returns
 * undefined for a program that is not ambiguous.
 */
function fitsProgram(name: string, args: string[]): boolean | undefined {
  const sub = SUBCOMMANDS[name];
  const targets = TARGET_PROGRAM_RE.test(name);
  if (!sub && !targets && !FILE_PROGRAM_RE.test(name)) return undefined;
  if (args.some((arg) => PROSE_WORD_RE.test(arg))) return false;
  if (targets) return args.every((arg) => TARGET_RE.test(arg) || machineWord(arg));
  if (sub) return sub.test(args.find((arg) => !arg.startsWith('-')) ?? '');
  return args.some(machineWord);
}

/** A program name or a path to one, in lower case. */
const PROGRAM_RE = /^(?:\.{0,2}[\\/])?[a-z][\w.+-]*(?:[\\/][\w.+-]+)*$/;

/** A script by its extension, such as `scripts/check.sh`. */
const SCRIPT_RE = /\.(?:sh|bash|ps1|py|js|mjs|cjs|ts|rb|pl|cmd|bat|exe)$/;

/**
 * Whether a code span reads as a command. A review request also puts branches, commits, paths,
 * identifiers and quoted test names in code font, and none of those is evidence, so the span
 * needs a positive sign of a command, one of:
 *
 * - a shell prompt in front (`$ anything here`);
 * - a known program with at least one argument (`npm test`), or one that runs alone (`pytest`);
 *   a program whose name is also an English word needs arguments that fit it (`make test`,
 *   `go test ./...`), so `make sure it works` and `go to the page` are prose;
 * - a script with an argument (`scripts/check.sh --all`), or alone behind `./` (`./check.sh`);
 * - a program name followed by a flag (`mytool --check`).
 *
 * `VAR=value` words in front of the program are skipped.
 */
function isCommand(span: string): boolean {
  const text = span.trim();
  const prompt = /^\$\s+\S/.test(text);
  const words = text.replace(/^\$\s+/, '').split(/\s+/);
  while (words.length > 1 && /^[A-Za-z_]\w*=\S*$/.test(words[0] ?? '')) words.shift();
  const program = words[0] ?? '';
  if (!PROGRAM_RE.test(program)) return false;
  if (prompt) return true;
  const script = SCRIPT_RE.test(program);
  if (words.length === 1) {
    return BARE_COMMAND_RE.test(program) || (script && /^\.{1,2}[\\/]/.test(program));
  }
  const name = program.split(/[\\/]/).pop() ?? '';
  const fits = fitsProgram(name.replace(/\.(?:exe|cmd|bat)$/, ''), words.slice(1));
  if (fits !== undefined) return fits;
  if (KNOWN_PROGRAM_RE.test(name) || script) return true;
  return words.slice(1).some((word) => /^--?[A-Za-z]/.test(word));
}

/** A command in a message: a fenced block, or an inline code span that reads as a command. */
function namesCommand(message: string): boolean {
  if (message.includes('```')) return true;
  return [...message.matchAll(/`([^`\n]+)`/g)].some((m) => isCommand(m[1] ?? ''));
}

/** A result in a message: an outcome word, a count, an exit code, or pasted output. */
const RESULT_RE =
  /```|\b(?:pass(?:es|ed|ing)?|fail(?:s|ed|ing|ures?)?|green|red|clean|ok|succeed(?:s|ed)?|errors?|warnings?|output|prints?|printed|returns?|returned|shows?|showed|exit(?:s|ed)?(?: code)? \d+)\b|\b\d+ (?:tests?|files?|checks?|of \d+)\b/i;

/**
 * Soft check for a review request on a task with `done_when` (AO-0290): the request should name
 * the commands that were run and what they printed, so the reviewer can check each line without
 * taking "tests pass" on trust. A task with no `command` criterion (`opts.commands` false), such
 * as copy or a post (W8), owes the reviewer the work itself instead: the note asks for artifacts
 * when the request records none (`opts.artifacts`). Returns notes to print; never refuses.
 */
export function evidenceNotes(
  message: string,
  doneWhen: string[] | undefined,
  opts?: { commands: boolean; artifacts: number },
): string[] {
  if (!doneWhen || doneWhen.length === 0) return [];
  const n = doneWhen.length;
  const lines = `${n} done-when line${n === 1 ? '' : 's'}`;
  if (opts && !opts.commands) {
    if (opts.artifacts > 0) return [];
    return [
      `the task has ${lines} and no command to run, and the request names no artifact: ` +
        'pass --artifact PATH or --artifact URL for each piece of work, so the reviewer reads it',
    ];
  }
  const missing = [
    namesCommand(message) ? null : 'no command (in code font, such as `npm test`)',
    RESULT_RE.test(message) ? null : 'no result (what each command printed, or what you saw)',
  ].filter(Boolean);
  if (missing.length === 0) return [];
  return [
    `the task has ${lines} and the request names ${missing.join(' and ')}: ` +
      'say which commands you ran and their output, so the reviewer can check each line',
  ];
}
