import { askedSpecs, askRule, classify, differingSpecs, josa, missingSpecs, singleDifferences, specRule } from './classify.ts';
import { REQUESTS, SENT, type SentQuote } from './data.ts';
import type { Basis, Candidate, Classification, Message, QuoteRequest, RuleId, RuleStatus } from './types.ts';

/** 기준 제안의 근거가 되는 직원 판단. 고객 결과가 확인되면 customer를 채운다. */
export interface Judgment {
  rule: RuleId;
  id: string;
  agrees: boolean;
  note: string;
  customer?: 'accepted' | 'refused';
  customerNote?: string;
}

export interface Correction {
  to: 'standard' | 'exception';
  reason: string;
  memo: string;
}

export interface Decision {
  outcome: 'approved' | 'rejected';
  offered?: string;
  reason?: string;
  memo?: string;
}

export interface Result {
  outcome: '수주' | '실주' | '답변 없음';
  accepted?: '받아들임' | '거절함' | '확인 못 함';
  reason?: string;
  memo: string;
}

/** 적용한 기준의 묶음. 기준을 적용하거나 되돌릴 때마다 새 버전이 생긴다. */
export interface RuleVersion {
  version: number;
  rules: RuleId[];
  at: string;
  by: string;
  note: string;
}

export interface State {
  requests: QuoteRequest[];
  answers: Record<string, Record<string, string>>;
  messages: Record<string, Message[]>;
  waiting: Record<string, string>;
  corrections: Record<string, Correction>;
  checked: string[];
  /** 정정한 건과 같은 이유로 분류되어 추가로 점검할 표준 건 */
  recheck: string[];
  decisions: Record<string, Decision>;
  sent: SentQuote[];
  results: Record<string, Result>;
  judgments: Judgment[];
  /** 아직 결정하지 않은 기준은 들어 있지 않다. */
  rules: Partial<Record<RuleId, RuleStatus>>;
  versions: RuleVersion[];
  alerts: { rule: RuleId; text: string }[];
}

const judge = (rule: RuleId, note: string, rows: [string, Judgment['customer']?, string?][]): Judgment[] =>
  rows.map(([id, customer, customerNote]) => ({ rule, id, agrees: true, note, customer, customerNote }));

export const initialState: State = {
  requests: REQUESTS,
  answers: {},
  messages: {
    'Q-0107': [
      { from: '담당자', text: '베어링을 쓰는 설비의 회전수와 온도를 알려주실 수 있을까요?' },
      { from: '고객', text: '고속 모터이고 온도는 60도입니다.' },
    ],
    'Q-0124': [{ from: '담당자', text: '유압호스의 안지름과 사용 압력을 알려주실 수 있을까요?' }],
    'Q-0128': [{ from: '담당자', text: '케이블타이의 길이를 알려주실 수 있을까요?' }],
  },
  waiting: { 'Q-0124': '오늘 09:10', 'Q-0128': '오늘 10:40' },
  corrections: {},
  checked: [],
  recheck: [],
  decisions: {},
  sent: SENT,
  results: {},
  judgments: [
    ...judge('spec:절연테이프:색상', '색상 차이를 그대로 승인', [
      ['Q-0033', 'accepted'],
      ['Q-0051', 'accepted'],
      ['Q-0061', 'refused', '접지선 표시용이라 반드시 녹색이어야 함'],
      ['Q-0079'],
      ['Q-0088'],
    ]),
    ...judge('ask:육각볼트:재질', '질문에 재질을 추가', [
      ['Q-0012', 'accepted'], ['Q-0027', 'accepted'], ['Q-0044', 'accepted'], ['Q-0062'], ['Q-0073'], ['Q-0089'],
    ]),
  ],
  rules: {},
  versions: [{ version: 1, rules: [], at: '', by: '', note: '처음 기준' }],
  alerts: [],
};

export type Action =
  | { type: 'receive'; request: QuoteRequest }
  | { type: 'ask'; id: string; text: string }
  | { type: 'answer'; id: string; text: string; specs: Record<string, string> }
  | { type: 'correct'; id: string; correction: Correction }
  | { type: 'check'; id: string }
  | { type: 'approveStandards'; ids: string[] }
  | { type: 'decide'; id: string; decision: Decision }
  | { type: 'result'; id: string; result: Result }
  | { type: 'rule'; rule: RuleId; status: RuleStatus }
  | { type: 'revertRules'; version: number }
  /** 기존 방식으로 견적을 처리하는 데 걸린 시간. 효과를 비교할 때만 쓴다. */
  | { type: 'baseline'; minutes: number; memo: string };

/** 누가 언제 한 일인지 */
export interface Meta {
  at: string;
  by: string;
}

export function appliedRules(state: State): Set<RuleId> {
  return new Set((Object.keys(state.rules) as RuleId[]).filter((id) => state.rules[id] === 'applied'));
}

/** 고객 답변과 직원이 찾은 조건을 더한 요청 */
function effective(state: State, request: QuoteRequest): QuoteRequest {
  const found = state.corrections[request.id]?.to === 'exception' ? request.overlooked : undefined;
  return { ...request, specs: { ...request.specs, ...state.answers[request.id], ...found } };
}

export interface Row {
  request: QuoteRequest;
  result: Classification;
  source: '시스템 분류' | '직원 정정';
  place: 'exception' | 'waiting' | 'standard' | 'done';
}

export function rowFor(state: State, original: QuoteRequest, rules = appliedRules(state)): Row {
  const request = effective(state, original);
  const correction = state.corrections[request.id];
  let result = classify(request, rules);
  if (correction?.to === 'exception') {
    result = { kind: 'exception', type: '직원 정정', reason: correction.memo || correction.reason };
  } else if (correction && !request.controlled) {
    result = { kind: 'standard', basis: 'manual', reason: `직원이 표준 건으로 정정했습니다. 이유: ${correction.reason}` };
  }
  return {
    request,
    result,
    source: correction ? '직원 정정' : '시스템 분류',
    place: state.decisions[request.id] ? 'done' : state.waiting[request.id] ? 'waiting' : result.kind,
  };
}

export const rowsOf = (state: State): Row[] => state.requests.map((request) => rowFor(state, request));

export const basisOf = (row: Row): Basis | undefined => (row.result.kind === 'standard' ? row.result.basis : undefined);

const isRule = (basis?: Basis): basis is RuleId => !!basis && basis.includes(':');

// 시연에서 같은 표본이 나오도록 순서를 정해 두었다. 실제로는 무작위로 뽑아야 한다.
const SAMPLE_ORDER = ['Q-0104', 'Q-0127', 'Q-0117'];

/** 일괄 승인 전에 꼭 점검할 표준 건. 10%이며 최소 3건이고, 재점검 대상을 더한다. */
export function samplesOf(state: State, rows = rowsOf(state)): Row[] {
  const standard = rows.filter((row) => row.place === 'standard');
  const rank = (row: Row) => {
    if (isRule(basisOf(row))) return 0;
    const order = SAMPLE_ORDER.indexOf(row.request.id);
    return order >= 0 ? order + 1 : 10;
  };
  const size = Math.max(3, Math.ceil(standard.length * 0.1));
  const picked = [...standard].sort((a, b) => rank(a) - rank(b)).slice(0, size);
  return [...picked, ...standard.filter((row) => state.recheck.includes(row.request.id) && !picked.includes(row))];
}

/** 예외 건에서 고를 수 있는 후보. 규격 차이가 적은 순이다. */
export function candidatesOf(row: Row): Candidate[] {
  const { request, result } = row;
  if (result.kind === 'exception' && result.type === '규격 누락') return [];
  if (request.candidates.length === 0) {
    return [{
      name: '요청품 그대로', specs: request.specs, arrival: request.arrival, price: request.price,
      evidence: [{ text: '시스템이 읽은 규격과 모두 같습니다.', source: '상품 정보', excerpt: Object.values(request.specs).join(', ') }],
      confirms: ['정정한 내용에 맞는 품목인지 확인했습니다.'],
    }];
  }
  return [...request.candidates].sort((a, b) => differingSpecs(request, a).length - differingSpecs(request, b).length);
}

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => id !== key));

const say = (state: State, id: string, message: Message) => ({
  ...state.messages,
  [id]: [...(state.messages[id] ?? []), message],
});

/** 화면에 보여줄 시각. 예: 1월 4일 14:05 */
export function timeLabel(iso: string): string {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('month')}월 ${part('day')}일 ${part('hour')}:${part('minute')}`;
}

/** 표준 건으로 승인할 때 고객에게 제안하는 품목 */
function standardOffer(row: Row): { name: string; spec?: string } {
  const basis = basisOf(row);
  const match = singleDifferences(row.request).find(({ spec }) => specRule(row.request.category, spec) === basis);
  return match ? { name: match.candidate.name, spec: match.spec } : { name: '요청품' };
}

/** 대체품을 고르거나 반려한 결정에서 기준의 근거를 뽑는다. */
function judgmentsFrom(row: Row, decision: Decision): Judgment[] {
  const { request } = row;
  // 고객이 취소한 견적은 규격 차이에 대한 판단이 아니다.
  if (request.controlled || decision.reason === '고객이 취소함') return [];
  const singles = singleDifferences(request);
  const chosen = singles.find(({ candidate }) => candidate.name === decision.offered)?.spec;
  return [...new Set(singles.map(({ spec }) => spec))].map((spec) => ({
    rule: specRule(request.category, spec),
    id: request.id,
    agrees: spec === chosen,
    note: spec === chosen ? `${spec} 차이를 그대로 승인`
      : decision.outcome === 'rejected' ? `반려: ${decision.reason}` : `다른 후보 승인: ${decision.offered}`,
  }));
}

function withVersion(state: State, rules: State['rules'], note: string, meta: Meta): State {
  const applied = (Object.keys(rules) as RuleId[]).filter((id) => rules[id] === 'applied');
  return { ...state, rules, versions: [...state.versions, { version: state.versions.length + 1, rules: applied, note, ...meta }] };
}

/** 기록 하나를 상태에 반영한다. 서버는 저장된 기록을 차례로 반영해 현재 상태를 만든다. */
export function reducer(state: State, action: Action, meta: Meta): State {
  switch (action.type) {
    case 'receive':
      return { ...state, requests: [...state.requests, action.request] };

    case 'ask': {
      const { request } = rowFor(state, state.requests.find((r) => r.id === action.id)!);
      const asked = askedSpecs(request, appliedRules(state));
      // 초안에 없던 규격을 담당자가 덧붙였으면 기준의 근거로 남긴다.
      const added = missingSpecs(request).filter((spec) => !asked.includes(spec) && action.text.includes(spec))
        .map((spec) => askRule(request.category, spec))
        .filter((rule) => !state.judgments.some((j) => j.id === action.id && j.rule === rule));
      return {
        ...state,
        waiting: { ...state.waiting, [action.id]: timeLabel(meta.at) },
        messages: say(state, action.id, { from: '담당자', text: action.text }),
        judgments: [...state.judgments, ...added.map((rule) => ({
          rule, id: action.id, agrees: true, note: `질문에 ${rule.split(':')[2]} 추가`,
        }))],
      };
    }

    case 'answer':
      return {
        ...state,
        waiting: without(state.waiting, action.id),
        answers: { ...state.answers, [action.id]: { ...state.answers[action.id], ...action.specs } },
        messages: say(state, action.id, { from: '고객', text: action.text }),
      };

    case 'correct': {
      const rows = rowsOf(state);
      const row = rows.find((r) => r.request.id === action.id)!;
      const basis = basisOf(row);
      const next = { ...state, corrections: { ...state.corrections, [action.id]: action.correction } };
      if (action.correction.to === 'standard' || !basis) return next;
      next.recheck = [...state.recheck, ...sameBasis(rows, row).map((r) => r.request.id)];
      if (isRule(basis)) {
        next.alerts = [...state.alerts, { rule: basis, text: `${action.id}을 직원이 예외로 정정했습니다.` }];
      }
      return next;
    }

    case 'check':
      return { ...state, checked: [...state.checked, action.id] };

    case 'approveStandards': {
      const items = rowsOf(state)
        .filter((row) => action.ids.includes(row.request.id))
        .map((row) => ({ row, offer: standardOffer(row) }));
      return {
        ...state,
        decisions: {
          ...state.decisions,
          ...Object.fromEntries(items.map(({ row, offer }) => [row.request.id, {
            outcome: 'approved' as const, offered: offer.name, reason: '표준 건 일괄 승인',
          }])),
        },
        sent: [...state.sent, ...items.map(({ row, offer }) => toSent(row, offer.name, offer.spec ? [offer.spec] : [], meta))],
        judgments: [...state.judgments, ...items.filter(({ offer }) => offer.spec).map(({ row, offer }) => ({
          rule: specRule(row.request.category, offer.spec!), id: row.request.id, agrees: true, note: '기준에 따라 표준 건으로 승인',
        }))],
      };
    }

    case 'decide': {
      const row = rowFor(state, state.requests.find((r) => r.id === action.id)!);
      const { decision } = action;
      const choice = candidatesOf(row).find((c) => c.name === decision.offered);
      return {
        ...state,
        judgments: [...state.judgments, ...judgmentsFrom(row, decision)],
        decisions: { ...state.decisions, [action.id]: decision },
        sent: choice
          ? [...state.sent, toSent(row, choice.name, differingSpecs(row.request, choice), meta)]
          : state.sent,
      };
    }

    case 'result': {
      const { id, result } = action;
      const customer = result.accepted === '받아들임' ? 'accepted' : result.accepted === '거절함' ? 'refused' : undefined;
      const rule = state.sent.find((quote) => quote.id === id)?.rule;
      return {
        ...state,
        results: { ...state.results, [id]: result },
        judgments: state.judgments.map((j) =>
          j.id === id && j.agrees && customer ? { ...j, customer, customerNote: result.memo || result.reason } : j),
        alerts: rule && customer === 'refused' && state.rules[rule] === 'applied'
          ? [...state.alerts, { rule, text: `${id}의 고객이 대체품을 거절했습니다.` }]
          : state.alerts,
      };
    }

    case 'rule': {
      const was = state.rules[action.rule];
      const rules = { ...state.rules, [action.rule]: action.status };
      const next = { ...state, alerts: state.alerts.filter((alert) => alert.rule !== action.rule) };
      if (action.status !== 'applied' && was !== 'applied') return { ...next, rules };
      return withVersion(next, rules, `${ruleText(action.rule).name} ${action.status === 'applied' ? '기준 적용' : '기준 해제'}`, meta);
    }

    case 'revertRules': {
      const target = state.versions.find((v) => v.version === action.version)!.rules;
      const rules = { ...state.rules };
      for (const id of appliedRules(state)) rules[id] = 'proposed';
      for (const id of target) rules[id] = 'applied';
      return withVersion({ ...state, alerts: [] }, rules, `버전 ${action.version}로 되돌림`, meta);
    }

    case 'baseline':
      return state;
  }
}

function toSent({ request }: Row, offered: string, diff: string[], meta: Meta): SentQuote {
  return {
    id: request.id,
    item: `${request.item} · ${request.qty.toLocaleString()}${request.unit}`,
    offered,
    substitute: diff.length > 0,
    waited: `${timeLabel(meta.at).split(' ').slice(0, 2).join(' ')} 회신`,
    note: diff.length > 0 ? `대체품을 제안했습니다: ${offered}` : '요청품 그대로 제안했습니다.',
    rule: diff.length === 1 && !request.controlled ? specRule(request.category, diff[0]) : undefined,
  };
}

/** 기준을 설명하는 글 */
export function ruleText(id: RuleId) {
  const [kind, category, spec] = id.split(':');
  return kind === 'spec'
    ? {
        name: `${category}의 ${spec} 차이`,
        title: `${josa(category, '은', '는')} ${spec}만 다르면 표준 건으로 처리`,
        now: [`${josa(spec, '이', '가')} 다르면`, '예외로 보냄'],
        next: ['다른 규격이 모두 같고', `${spec}만 다르면 표준 건으로 보냄`],
      }
    : {
        name: `${josa(spec, '이', '가')} 빠진 ${category}`,
        title: `${josa(category, '은', '는')} ${spec}까지 함께 질문`,
        now: ['규격이 빠지면', `${josa(spec, '은', '는')} 묻지 않음`],
        next: ['규격이 빠지면', `${spec}도 함께 물어봄`],
      };
}

/** 같은 이유로 표준 건이 된 다른 견적 */
export function sameBasis(rows: Row[], row: Row): Row[] {
  return rows.filter((other) =>
    other.request.id !== row.request.id && other.place === 'standard' && basisOf(other) === basisOf(row));
}

export interface Proposal {
  agreed: Judgment[];
  disagreed: Judgment[];
  known: Judgment[];
  refused: Judgment[];
  ready: boolean;
}

/** 직원 판단 5건과 고객 결과 3건이 모두 쌓여야 기준을 제안한다. 두 숫자는 가정이다. */
export function proposalFor(state: State, rule: RuleId): Proposal {
  const all = state.judgments.filter((j) => j.rule === rule);
  const agreed = all.filter((j) => j.agrees);
  const known = agreed.filter((j) => j.customer);
  return {
    agreed,
    disagreed: all.filter((j) => !j.agrees),
    known,
    refused: known.filter((j) => j.customer === 'refused'),
    ready: agreed.length >= 5 && known.length >= 3,
  };
}
