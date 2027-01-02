import { classify } from './classify';
import { REQUESTS } from './data';
import type { Outcome, QuoteRequest, RuleId, RuleStatus } from './types';

/** 기준 제안의 근거가 되는 담당자 판단 기록 */
export interface Judgment {
  rule: RuleId;
  id: string;
  note: string;
  agrees: boolean;
}

export interface State {
  outcomes: Record<string, { outcome: Outcome; reason?: string; memo?: string; choice?: string }>;
  rules: Record<RuleId, RuleStatus>;
  judgments: Judgment[];
}

const past = (rule: RuleId, note: string, ids: string[]): Judgment[] =>
  ids.map((id) => ({ rule, id, note, agrees: true }));

export const initialState: State = {
  outcomes: {},
  rules: { 'tape-color': 'proposed', 'bolt-material': 'proposed' },
  judgments: [
    ...past('tape-color', '색상 차이를 그대로 승인', ['Q-0018', 'Q-0033', 'Q-0051', 'Q-0076', 'Q-0094']),
    ...past('bolt-material', '질문에 재질을 추가', ['Q-0027', 'Q-0062', 'Q-0089']),
  ],
};

export type Action =
  | { type: 'decide'; id: string; outcome: 'approved' | 'modified' | 'rejected'; choice?: string; reason?: string; memo?: string }
  | { type: 'ask'; id: string; text: string }
  | { type: 'rule'; rule: RuleId; status: RuleStatus }
  | { type: 'restore'; state: State };

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'decide': {
      const { id, outcome, choice, reason, memo } = action;
      const judgments =
        id === 'Q-0121'
          ? [...state.judgments, {
              rule: 'tape-color' as const,
              id,
              agrees: outcome === 'approved',
              note: outcome === 'approved' ? '색상 차이를 그대로 승인' : `${outcome === 'modified' ? '수정 승인' : '반려'}: ${reason}`,
            }]
          : state.judgments;
      return { ...state, judgments, outcomes: { ...state.outcomes, [id]: { outcome, choice, reason, memo } } };
    }
    case 'ask': {
      const again = state.outcomes[action.id]?.outcome === 'waiting';
      const addsMaterial = action.id === 'Q-0115' && !again && state.rules['bolt-material'] !== 'applied' && action.text.includes('재질');
      return {
        ...state,
        judgments: addsMaterial
          ? [...state.judgments, { rule: 'bolt-material', id: action.id, note: '질문에 재질을 추가', agrees: true }]
          : state.judgments,
        outcomes: { ...state.outcomes, [action.id]: { outcome: 'waiting' } },
      };
    }
    case 'rule':
      return { ...state, rules: { ...state.rules, [action.rule]: action.status } };
    case 'restore':
      return action.state;
  }
}

export function appliedRules(state: State): Set<RuleId> {
  return new Set((Object.keys(state.rules) as RuleId[]).filter((id) => state.rules[id] === 'applied'));
}

export interface ExceptionRow {
  request: QuoteRequest;
  type: '대체품 필요' | '규격 누락' | '안전·화학 확인';
  reason: string;
}

export function exceptionsFor(rules: ReadonlySet<RuleId>): ExceptionRow[] {
  return REQUESTS.flatMap((request) => {
    const result = classify(request, rules);
    return result.kind === 'exception' ? [{ request, type: result.type, reason: result.reason }] : [];
  });
}

/** 아직 승인하거나 반려하지 않은 예외 건 */
export function openExceptions(state: State): ExceptionRow[] {
  return exceptionsFor(appliedRules(state)).filter(({ request }) => {
    const outcome = state.outcomes[request.id]?.outcome;
    return !outcome || outcome === 'waiting';
  });
}
