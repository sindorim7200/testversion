import { askedSpecs, differingSpecs, draftQuestion, missingSpecs, readSpecs } from './classify.ts';
import { CATALOG, type Product, type SentQuote } from './data.ts';
import {
  appliedRules, basisOf, candidatesOf, proposalFor, reducer, rowFor, rowsOf, ruleText, sameBasis, samplesOf, timeLabel,
  type Action, type Correction, type Decision, type Proposal, type Result, type Row, type RuleVersion, type State,
} from './state.ts';
import type { Candidate, Classification, Message, QuoteRequest, RuleId, RuleStatus } from './types.ts';

// ── 사용자 ──────────────────────────────────────────────

export interface Actor {
  id: string;
  name: string;
  manager: boolean;
}

/** 시연용 사용자. 로그인을 넣기 전까지는 화면에서 골라 쓴다. */
export const ACTORS: Actor[] = [
  { id: 'staff-1', name: '담당자 1', manager: false },
  { id: 'staff-2', name: '담당자 2', manager: false },
  { id: 'manager', name: '관리자', manager: true },
];

// ── 화면이 보내는 요청 ──────────────────────────────────

export interface Intake {
  product: string;
  qty: number;
  neededDay: number;
  message: string;
  usage: string;
  specs: Record<string, string>;
  question?: string;
}

export type Command =
  | { type: 'receive'; input: Intake }
  | { type: 'ask'; id: string; text: string }
  | { type: 'answer'; id: string; text: string; specs: Record<string, string> }
  | { type: 'correct'; id: string; correction: Correction }
  | { type: 'check'; id: string }
  | { type: 'approveStandards'; ids: string[] }
  | { type: 'decide'; id: string; decision: Decision; confirmed: string[] }
  | { type: 'result'; id: string; result: Result }
  | { type: 'rule'; rule: RuleId; status: RuleStatus; seen: string[] }
  | { type: 'revertRules'; version: number }
  | { type: 'baseline'; minutes: number; memo: string };

export const MISSED = ['원문의 조건을 놓침', '규격을 잘못 읽음', '재고·납기 오류', '기준이 맞지 않음', '기타'] as const;
export const REJECT = ['사용 조건이 맞지 않음', '규격이 맞지 않음', '납기를 맞출 수 없음', '가격이 맞지 않음', '고객이 취소함', '기타'] as const;
export const WHY = ['사용 조건에 맞음', '납기를 맞출 수 있음', '가격이 맞음', '기타'] as const;
export const OUTCOMES = ['수주', '실주', '답변 없음'] as const;
export const ACCEPTED = ['받아들임', '거절함', '확인 못 함'] as const;
export const LOST = ['가격', '납기', '규격', '거래처 변경', '기타', '확인 못 함'] as const;

// ── 저장소 ──────────────────────────────────────────────

/** 지우거나 고치지 않는 기록 한 줄 */
export interface Entry {
  seq: number;
  at: string;
  actor: string;
  action: Action | { type: 'undo'; seq: number };
  quotes: string[];
  /** 그때 적용하던 기준 버전 */
  version: number;
  /** 그때의 분류 */
  before?: Classification;
  /** 견적을 열어 본 시간(초) */
  seconds?: number;
}

export interface Store {
  seed(): State;
  entries(): Entry[];
  append(entry: Omit<Entry, 'seq'>): number;
  /** 읽고 검사하고 쓰는 동안 다른 기록이 끼어들지 않게 한다. */
  atomic<T>(work: () => T): T;
}

// ── 화면에 보내는 내용 ──────────────────────────────────

export interface QuoteRow extends Row {
  missing: string[];
  candidates: (Candidate & { differs: boolean })[];
  draft: string;
  /** 같은 이유로 표준 건이 된 다른 견적의 수 */
  peers: number;
  messages: Message[];
  waiting?: string;
  decision?: Decision;
  checked: boolean;
  recheck: boolean;
}

export interface RuleView extends Proposal {
  id: RuleId;
  text: ReturnType<typeof ruleText>;
  status: RuleStatus;
  alerts: string[];
  effect: { total: number; before: number; after: number; changed: string[] };
}

export interface View {
  revision: number;
  rows: QuoteRow[];
  samples: string[];
  sent: SentQuote[];
  recorded: number;
  rules: RuleView[];
  versions: RuleVersion[];
  catalog: Product[];
}

export interface HistoryItem {
  seq: number;
  time: string;
  by: string;
  title: string;
  detail: string;
  before: string;
  version: number;
  undone: boolean;
}

export interface Measure {
  count: number;
  /** 중앙값(분). 기록이 없으면 비어 있다. */
  minutes?: number;
}

export interface Metrics {
  review: Measure;
  check: Measure;
  baseline: Measure;
  baselines: { time: string; by: string; minutes: number; memo: string }[];
  corrected: number;
  seen: number;
  accepted: number;
  answered: number;
  unknown: number;
}

/** status: 400 잘못된 입력, 403 권한 없음, 409 그 사이 바뀜 */
export class Rejected extends Error {
  status: 400 | 403 | 409;
  constructor(status: 400 | 403 | 409, message: string) {
    super(message);
    this.status = status;
  }
}

// ── 입력 검사 ───────────────────────────────────────────

function need(ok: unknown, message: string, status: 400 | 403 | 409 = 400): asserts ok {
  if (!ok) throw new Rejected(status, message);
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= 5000;
const text = (value: unknown, name: string): string => {
  need(isText(value) && value.trim(), `${name} 내용을 적어 주세요.`);
  return value.trim();
};
const optional = (value: unknown): string => {
  need(value === undefined || isText(value), '메모가 너무 길거나 글이 아닙니다.');
  return (value as string | undefined)?.trim() ?? '';
};
function oneOf<T extends string>(value: unknown, options: readonly T[], name: string): T {
  need(options.includes(value as T), `${name}을 골라 주세요.`);
  return value as T;
}
const list = (value: unknown): string[] => {
  need(Array.isArray(value) && value.every(isText), '목록 형식이 맞지 않습니다.');
  return value as string[];
};
function specsOf(value: unknown, names: string[]): Record<string, string> {
  need(value && typeof value === 'object', '규격 형식이 맞지 않습니다.');
  const entries = Object.entries(value).filter(([, v]) => isText(v) && v.trim());
  need(entries.every(([name]) => names.includes(name)), '이 품목에 없는 규격이 들어 있습니다.');
  return Object.fromEntries(entries.map(([name, v]) => [name, (v as string).trim()]));
}

// ── 서비스 ──────────────────────────────────────────────

const MOVED = { exception: '예외 판단', waiting: '고객 답변 대기', standard: '표준 점검', done: '완료' };

function buildRequest(input: Intake, number: number): QuoteRequest {
  need(input && typeof input === 'object', '접수 내용이 없습니다.');
  const product = CATALOG.find((p) => p.name === input.product);
  need(product, '품목을 골라 주세요.');
  const { qty, neededDay } = input;
  need(Number.isInteger(qty) && qty > 0 && qty <= 10_000_000, '수량을 1 이상의 정수로 적어 주세요.');
  need(Number.isInteger(neededDay) && neededDay >= 4 && neededDay < 4000, '필요한 날짜는 1월 4일 이후로 골라 주세요.');
  const usage = optional(input.usage);
  const request: QuoteRequest = {
    id: `Q-${String(number).padStart(4, '0')}`,
    category: product.name,
    item: product.name,
    qty,
    unit: product.unit,
    specs: specsOf(input.specs, product.required),
    required: product.required,
    stock: product.stock,
    restockDay: 6,
    neededDay,
    deadline: '내일 12:00',
    message: optional(input.message) || `${product.name} ${qty}${product.unit} 견적 부탁드립니다.`,
    detail: usage && `고객이 적은 용도: ${usage}`,
    price: product.price,
    arrival: qty <= product.stock ? '내일' : '수요일',
    candidates: [],
  };
  const question = optional(input.question);
  return question && missingSpecs(request).length > 0 ? { ...request, question } : request;
}

const describeClass = (result: Classification) => (result.kind === 'standard' ? '표준 건' : result.type);

function describe(action: Action): [title: string, detail: string] {
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');
  switch (action.type) {
    case 'receive': return ['견적 요청을 접수함', action.request.message];
    case 'ask': return ['고객에게 질문함', action.text];
    case 'answer': return ['고객 답변을 입력함', join(action.text, ...Object.entries(action.specs).map(([k, v]) => `${k} ${v}`))];
    case 'correct': return [`${action.correction.to === 'standard' ? '표준' : '예외'} 건으로 정정함`, join(action.correction.reason, action.correction.memo)];
    case 'check': return ['분류가 맞다고 확인함', ''];
    case 'approveStandards': return [`표준 건 ${action.ids.length}건을 일괄 승인함`, ''];
    case 'decide': return [action.decision.outcome === 'approved' ? '승인함' : '반려함', join(action.decision.offered, action.decision.reason, action.decision.memo)];
    case 'result': return [`고객 결과를 기록함: ${action.result.outcome}`, join(action.result.accepted && `대체품 ${action.result.accepted}`, action.result.reason, action.result.memo)];
    case 'rule': return ['기준을 결정함', ruleText(action.rule).name];
    case 'revertRules': return [`기준을 버전 ${action.version}로 되돌림`, ''];
    case 'baseline': return ['기존 방식의 시간을 기록함', `${action.minutes}분`];
  }
}

const median = (values: number[]): Measure => {
  if (values.length === 0) return { count: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { count: sorted.length, minutes: Math.round(value * 10) / 10 };
};

export class Service {
  private store: Store;
  private now: () => Date;
  constructor(store: Store, now: () => Date = () => new Date()) {
    this.store = store;
    this.now = now;
  }

  /** 저장된 기록을 차례로 반영한다. 실행 취소한 기록은 건너뛴다. */
  private load() {
    const entries = this.store.entries();
    const undone = new Set(entries.flatMap((e) => (e.action.type === 'undo' ? [e.action.seq] : [])));
    const active = entries.filter((e): e is Entry & { action: Action } => e.action.type !== 'undo' && !undone.has(e.seq));
    const state = active.reduce((s, e) => reducer(s, e.action, { at: e.at, by: nameOf(e.actor) }), this.store.seed());
    return { entries, active, undone, state, revision: entries.at(-1)?.seq ?? 0 };
  }

  view(): View {
    const { state, revision } = this.load();
    const rows = rowsOf(state);
    const applied = appliedRules(state);
    return {
      revision,
      rows: rows.map((row) => this.present(state, row, rows)),
      samples: samplesOf(state, rows).map((row) => row.request.id),
      sent: state.sent.filter((quote) => !state.results[quote.id]),
      recorded: Object.keys(state.results).length,
      rules: [...new Set(state.judgments.filter((j) => j.agrees).map((j) => j.rule))].map((id) => {
        // 이 기준만 켜고 끈 결과를 실제로 다시 분류해 비교한다.
        const off = new Set(applied);
        off.delete(id);
        const on = new Set(off).add(id);
        const compared = state.requests.map((r) => ({ before: rowFor(state, r, off), after: rowFor(state, r, on) }));
        const count = (key: 'before' | 'after') => compared.filter((c) => c[key].result.kind === 'exception').length;
        return {
          id,
          ...proposalFor(state, id),
          text: ruleText(id),
          status: state.rules[id] ?? 'proposed',
          alerts: state.alerts.filter((a) => a.rule === id).map((a) => a.text),
          effect: {
            total: compared.length,
            before: count('before'),
            after: count('after'),
            changed: compared
              .filter(({ before, after }) => before.result.kind !== after.result.kind
                || askedSpecs(before.request, off).length !== askedSpecs(after.request, on).length)
              .map(({ before: { request: r } }) => `${r.id} ${r.item} · ${r.qty.toLocaleString()}${r.unit}`),
          },
        };
      }),
      versions: state.versions,
      catalog: CATALOG,
    };
  }

  private present(state: State, row: Row, rows: Row[]): QuoteRow {
    const { id } = row.request;
    return {
      ...row,
      missing: missingSpecs(row.request),
      candidates: candidatesOf(row).map((c) => ({ ...c, differs: differingSpecs(row.request, c).length > 0 })),
      draft: draftQuestion(row.request, appliedRules(state)),
      peers: basisOf(row) ? sameBasis(rows, row).length : 0,
      messages: state.messages[id] ?? [],
      waiting: state.waiting[id],
      decision: state.decisions[id],
      checked: state.checked.includes(id),
      recheck: state.recheck.includes(id),
    };
  }

  /** revision은 화면이 마지막으로 받은 기록 번호다. 그 뒤 다른 사람이 같은 견적을 바꿨으면 거절한다. */
  act(command: Command, actorId: string, revision: number, seconds?: number): { seq: number } {
    return this.store.atomic(() => {
      const actor = actorOf(actorId);
      const loaded = this.load();
      const quotes = command.type === 'approveStandards' ? list(command.ids) : 'id' in command ? [command.id] : [];
      const changed = loaded.entries.filter((e) => e.seq > revision && e.quotes.some((id) => quotes.includes(id))).at(-1);
      if (changed) {
        const what = quotes.length === 1 ? quotes[0] : '승인할 견적 일부';
        throw new Rejected(409, `그 사이 ${what}의 상태가 바뀌었습니다. 먼저 처리한 사람: ${nameOf(changed.actor)}`);
      }
      const action = prepare(loaded.state, loaded.entries, command, actor);
      const target = action.type === 'receive' ? [action.request.id] : quotes;
      const before = quotes.length === 1 ? loaded.state.requests.find((r) => r.id === quotes[0]) : undefined;
      const seq = this.store.append({
        at: this.now().toISOString(),
        actor: actor.id,
        action,
        quotes: target,
        version: loaded.state.versions.length,
        before: before && rowFor(loaded.state, before).result,
        seconds: typeof seconds === 'number' && seconds >= 0 && seconds < 86_400 ? Math.round(seconds) : undefined,
      });
      return { seq };
    });
  }

  /** 원래 기록은 남기고, 취소했다는 기록을 더한다. */
  undo(seq: number, actorId: string): void {
    this.store.atomic(() => {
      const actor = actorOf(actorId);
      const { active, state } = this.load();
      const target = active.find((e) => e.seq === seq);
      need(target, '이미 취소했거나 없는 기록입니다.', 409);
      need(target.actor === actor.id, '다른 사람이 한 일은 취소할 수 없습니다.', 403);
      need(target.action.type !== 'rule' && target.action.type !== 'revertRules', '기준은 버전에서 되돌려 주세요.');
      const later = active.find((e) => e.seq > seq && e.quotes.some((id) => target.quotes.includes(id)));
      need(!later, '그 뒤에 같은 견적을 처리한 기록이 있어 취소할 수 없습니다.', 409);
      this.store.append({ at: this.now().toISOString(), actor: actor.id, action: { type: 'undo', seq }, quotes: target.quotes, version: state.versions.length });
    });
  }

  /** 저장하지 않고, 저장했을 때의 분류만 보여준다. */
  preview(command: Command, actorId: string): QuoteRow {
    need(command.type === 'receive' || command.type === 'answer', '미리 볼 수 없는 요청입니다.');
    const actor = actorOf(actorId);
    const { state, entries } = this.load();
    const action = prepare(state, entries, command, actor);
    const next = reducer(state, action, { at: this.now().toISOString(), by: actor.name });
    const id = action.type === 'receive' ? action.request.id : command.type === 'answer' ? command.id : '';
    const rows = rowsOf(next);
    return this.present(next, rows.find((r) => r.request.id === id)!, rows);
  }

  /** 글에서 품목, 수량, 규격을 읽는다. AI로 바꿀 수 있는 자리다. names가 있으면 그 규격만 읽는다. */
  read(source: string, names?: string[]): { product?: string; qty?: number; specs: Record<string, string> } {
    need(isText(source), '글이 너무 깁니다.');
    if (names) return { specs: readSpecs(source, list(names)) };
    const found = CATALOG.find((p) => source.replace(/\s/g, '').includes(p.name));
    if (!found) return { specs: {} };
    const amount = new RegExp(`([\\d,]+)\\s*${found.unit}(?![a-zA-Z])`).exec(source);
    return { product: found.name, qty: amount ? Number(amount[1].replace(/,/g, '')) : undefined, specs: readSpecs(source, found.required) };
  }

  history(quote: string): HistoryItem[] {
    const { entries, undone } = this.load();
    return entries.filter((e) => e.quotes.includes(quote)).reverse().map((e) => {
      const { action } = e;
      const origin = action.type === 'undo' ? entries.find((o) => o.seq === action.seq) : undefined;
      const [title, detail] = action.type !== 'undo' ? describe(action)
        : ['실행 취소함', origin && origin.action.type !== 'undo' ? `취소한 일: ${describe(origin.action)[0]}` : ''];
      return {
        seq: e.seq, time: timeLabel(e.at), by: nameOf(e.actor), title, detail, version: e.version, undone: undone.has(e.seq),
        before: e.before ? `${describeClass(e.before)}, ${e.before.reason}` : '',
      };
    });
  }

  metrics(): Metrics {
    const { active, state } = this.load();
    const minutes = (types: Action['type'][]) =>
      median(active.filter((e) => types.includes(e.action.type) && e.seconds !== undefined).map((e) => e.seconds! / 60));
    const touched = (types: Action['type'][]) => new Set(active.filter((e) => types.includes(e.action.type)).flatMap((e) => e.quotes));
    const baselines = active.flatMap((e) => (e.action.type === 'baseline'
      ? [{ time: timeLabel(e.at), by: nameOf(e.actor), minutes: e.action.minutes, memo: e.action.memo }] : []));
    const answers = Object.values(state.results).map((r) => r.accepted).filter(Boolean);
    const count = (value: string) => answers.filter((a) => a === value).length;
    return {
      review: minutes(['decide']),
      check: median(active.filter((e) => e.seconds !== undefined && e.before?.kind === 'standard' && ['check', 'correct'].includes(e.action.type)).map((e) => e.seconds! / 60)),
      baseline: median(baselines.map((b) => b.minutes)),
      baselines: baselines.reverse(),
      corrected: touched(['correct']).size,
      seen: touched(['correct', 'check', 'decide']).size,
      accepted: count('받아들임'),
      answered: count('받아들임') + count('거절함'),
      unknown: count('확인 못 함'),
    };
  }
}

function actorOf(id: string): Actor {
  const actor = ACTORS.find((a) => a.id === id);
  need(actor, '사용자를 골라 주세요.', 403);
  return actor;
}
const nameOf = (id: string) => ACTORS.find((a) => a.id === id)?.name ?? id;

/** 화면에서 이미 막은 것도 서버에서 다시 확인하고, 저장할 모양으로 바꾼다. */
function prepare(state: State, entries: Entry[], command: Command, actor: Actor): Action {
  const rows = rowsOf(state);
  const at = (id: string, ...places: Row['place'][]): Row => {
    const row = rows.find((r) => r.request.id === id);
    need(row, '없는 견적입니다.');
    need(places.includes(row.place), `이 견적은 지금 ${MOVED[row.place]} 상태라 처리할 수 없습니다.`, 409);
    return row;
  };
  const manager = () => need(actor.manager, '기준은 관리자만 바꿀 수 있습니다.', 403);

  switch (command.type) {
    case 'receive': {
      // 취소한 접수의 번호도 다시 쓰지 않는다.
      const received = entries.filter((e) => e.action.type === 'receive').length;
      return { type: 'receive', request: buildRequest(command.input, 131 + received) };
    }
    case 'ask':
      at(command.id, 'exception');
      return { type: 'ask', id: command.id, text: text(command.text, '질문') };
    case 'answer': {
      const row = at(command.id, 'waiting');
      return { type: 'answer', id: command.id, text: text(command.text, '답변'), specs: specsOf(command.specs, missingSpecs(row.request)) };
    }
    case 'correct': {
      const row = at(command.id, 'exception', 'standard');
      const to = oneOf(command.correction?.to, ['standard', 'exception'], '바꿀 분류');
      need(to !== row.result.kind, '이미 같은 분류입니다.', 409);
      need(to === 'exception' || !row.request.controlled, '안전 인증품과 화학물질은 표준 건으로 바꿀 수 없습니다.');
      need(to === 'exception' || missingSpecs(row.request).length === 0, '빠진 규격을 먼저 확인해야 합니다.');
      return { type: 'correct', id: command.id, correction: { to, reason: oneOf(command.correction.reason, MISSED, '놓친 내용'), memo: optional(command.correction.memo) } };
    }
    case 'check':
      at(command.id, 'standard');
      need(!state.checked.includes(command.id), '이미 점검한 견적입니다.', 409);
      return { type: 'check', id: command.id };
    case 'approveStandards': {
      const standard = rows.filter((r) => r.place === 'standard').map((r) => r.request.id);
      need(standard.length > 0, '승인할 표준 건이 없습니다.', 409);
      need(standard.length === command.ids.length && standard.every((id) => command.ids.includes(id)), '승인할 견적 목록이 그 사이 바뀌었습니다. 다시 확인해 주세요.', 409);
      const left = samplesOf(state, rows).filter((r) => !state.checked.includes(r.request.id)).length;
      need(left === 0, `표본 ${left}건을 더 점검해야 일괄 승인할 수 있습니다.`);
      return { type: 'approveStandards', ids: standard };
    }
    case 'decide': {
      const row = at(command.id, 'exception');
      const { decision } = command;
      const memo = optional(decision?.memo);
      if (oneOf(decision?.outcome, ['approved', 'rejected'], '결정') === 'rejected') {
        return { type: 'decide', id: command.id, decision: { outcome: 'rejected', reason: oneOf(decision.reason, REJECT, '반려 사유'), memo } };
      }
      const choice = candidatesOf(row).find((c) => c.name === decision.offered);
      need(choice, '승인할 후보를 골라 주세요.');
      const confirmed = list(command.confirmed);
      need(choice.confirms.every((c) => confirmed.includes(c)), '확인할 내용을 모두 확인해야 승인할 수 있습니다.');
      const reason = differingSpecs(row.request, choice).length > 0 ? oneOf(decision.reason, WHY, '고른 이유') : undefined;
      return { type: 'decide', id: command.id, decision: { outcome: 'approved', offered: choice.name, reason, memo } };
    }
    case 'result': {
      const quote = state.sent.find((q) => q.id === command.id);
      need(quote, '회신하지 않은 견적입니다.');
      need(!state.results[quote.id], '이미 결과를 기록한 견적입니다.', 409);
      const outcome = oneOf(command.result?.outcome, OUTCOMES, '견적 결과');
      const accepted = quote.substitute && outcome !== '답변 없음' ? oneOf(command.result.accepted, ACCEPTED, '대체품 채택 여부') : undefined;
      need(outcome !== '수주' || accepted !== '거절함', '수주한 견적의 대체품은 거절로 기록할 수 없습니다.');
      const reason = outcome === '실주' ? oneOf(command.result.reason, LOST, '실주 사유') : undefined;
      return { type: 'result', id: quote.id, result: { outcome, accepted, reason, memo: optional(command.result.memo) } };
    }
    case 'rule': {
      manager();
      const status = oneOf(command.status, ['proposed', 'applied', 'held', 'kept'], '기준 상태');
      need(state.judgments.some((j) => j.rule === command.rule), '없는 기준입니다.');
      need((state.rules[command.rule] ?? 'proposed') !== status, '이미 같은 상태입니다.', 409);
      if (status === 'applied') {
        const proposal = proposalFor(state, command.rule);
        need(proposal.ready, '근거가 부족해 아직 적용할 수 없습니다.');
        const seen = list(command.seen);
        need(proposal.refused.every((j) => seen.includes(j.id)), '반대 사례를 모두 확인해야 적용할 수 있습니다.');
      }
      return { type: 'rule', rule: command.rule, status };
    }
    case 'revertRules': {
      manager();
      const version = state.versions.find((v) => v.version === command.version);
      need(version, '없는 버전입니다.');
      const now = appliedRules(state);
      need(version.rules.length !== now.size || version.rules.some((id) => !now.has(id)), '지금 기준과 같은 버전입니다.', 409);
      return { type: 'revertRules', version: version.version };
    }
    case 'baseline': {
      const { minutes } = command;
      need(typeof minutes === 'number' && minutes > 0 && minutes <= 1440, '걸린 시간을 1440분 이하로 적어 주세요.');
      return { type: 'baseline', minutes: Math.round(minutes * 10) / 10, memo: optional(command.memo) };
    }
    default:
      throw new Rejected(400, '알 수 없는 요청입니다.');
  }
}
