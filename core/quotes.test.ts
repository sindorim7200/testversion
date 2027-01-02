import { describe, expect, it } from 'vitest';
import { classify, draftQuestion, readSpecs } from './classify.ts';
import { REQUESTS } from './data.ts';
import { appliedRules, candidatesOf, initialState, proposalFor, reducer, rowFor, rowsOf, samplesOf, type Action, type State } from './state.ts';
import type { RuleId } from './types.ts';

const meta = { at: '2027-01-04T05:00:00Z', by: '담당자 1' };
const none = new Set<RuleId>();
const get = (id: string) => REQUESTS.find((r) => r.id === id)!;
const run = (...actions: Action[]) => actions.reduce<State>((state, action) => reducer(state, action, meta), initialState);
const places = (state: State) => {
  const rows = rowsOf(state);
  return (['exception', 'waiting', 'standard', 'done'] as const).map((p) => rows.filter((r) => r.place === p).length);
};
const row = (state: State, id: string) => rowFor(state, state.requests.find((r) => r.id === id)!);
const miss = { to: 'exception' as const, reason: '원문의 조건을 놓침', memo: '방염 조건이 빠짐' };

describe('분류', () => {
  it('30건을 예외 7건, 답변 대기 2건, 표준 21건으로 나눈다', () => {
    expect(places(initialState)).toEqual([7, 2, 21, 0]);
  });

  it('안전 인증품은 기준이나 직원 정정으로도 표준 건이 되지 않는다', () => {
    const tape = { ...get('Q-0121'), controlled: '안전 인증품' as const };
    expect(classify(tape, new Set<RuleId>(['spec:절연테이프:색상'])).kind).toBe('exception');
    const state = run({ type: 'correct', id: 'Q-0112', correction: { to: 'standard', reason: '기타', memo: '' } });
    expect(row(state, 'Q-0112').result.kind).toBe('exception');
  });

  it('육각볼트 기준을 적용하면 질문에 재질이 들어간다', () => {
    expect(draftQuestion(get('Q-0115'), none)).not.toContain('재질');
    expect(draftQuestion(get('Q-0115'), new Set<RuleId>(['ask:육각볼트:재질']))).toContain('재질');
  });
});

describe('고객 답변', () => {
  it('답변에서 규격을 읽는다', () => {
    expect(readSpecs(get('Q-0124').sampleAnswer!, ['안지름', '사용 압력'])).toEqual({ 안지름: '9.5mm', '사용 압력': '210bar' });
  });

  it('빠진 규격을 모두 채우면 표준 건으로 다시 분류한다', () => {
    const state = run({ type: 'answer', id: 'Q-0124', text: '', specs: { 안지름: '9.5mm', '사용 압력': '210bar' } });
    expect(row(state, 'Q-0124').place).toBe('standard');
  });

  it('일부만 채우면 규격 누락으로 남는다', () => {
    const state = run({ type: 'answer', id: 'Q-0124', text: '', specs: { 안지름: '9.5mm' } });
    expect(row(state, 'Q-0124').result).toMatchObject({ type: '규격 누락', reason: '사용 압력이 적혀 있지 않음' });
  });
});

describe('표준 건 점검', () => {
  it('표본은 3건이며 잘못 분류된 에어필터를 포함한다', () => {
    expect(samplesOf(initialState).map((r) => r.request.id)).toEqual(['Q-0104', 'Q-0127', 'Q-0117']);
  });

  it('예외로 정정하면 같은 이유로 분류된 3건을 점검 대상에 더한다', () => {
    const state = run({ type: 'correct', id: 'Q-0127', correction: miss });
    expect(places(state)).toEqual([8, 2, 20, 0]);
    expect(state.recheck.sort()).toEqual(['Q-0109', 'Q-0120', 'Q-0125']);
    expect(samplesOf(state).map((r) => r.request.id)).toEqual(expect.arrayContaining(state.recheck));
  });

  it('정정한 건은 놓친 조건을 기준으로 후보를 정렬한다', () => {
    const state = run({ type: 'correct', id: 'Q-0127', correction: miss });
    expect(candidatesOf(row(state, 'Q-0127'))[0].name).toContain('방염');
  });

  it('일괄 승인하면 표준 건이 모두 결과 기록으로 간다', () => {
    const state = run({ type: 'approveStandards', ids: rowsOf(initialState).filter((r) => r.place === 'standard').map((r) => r.request.id) });
    expect(places(state)).toEqual([7, 2, 0, 21]);
    expect(state.sent).toHaveLength(4 + 21);
  });
});

describe('기준 개선', () => {
  const refuse: Action = { type: 'result', id: 'Q-0088', result: { outcome: '실주', accepted: '거절함', reason: '규격', memo: '배선 구분' } };

  it('고객이 거절하면 반대 사례가 늘어난다', () => {
    expect(proposalFor(initialState, 'spec:절연테이프:색상').refused).toHaveLength(1);
    const after = proposalFor(run(refuse), 'spec:절연테이프:색상');
    expect([after.agreed.length, after.known.length, after.refused.length]).toEqual([5, 4, 2]);
  });

  it('고객 결과가 부족하면 기준을 제안하지 않는다', () => {
    const state = { ...initialState, judgments: initialState.judgments.map((j) => ({ ...j, customer: undefined })) };
    expect(proposalFor(state, 'spec:절연테이프:색상').ready).toBe(false);
  });

  it('절연테이프 기준을 적용하면 Q-0121이 표준 건이 되고 표본에서 먼저 나온다', () => {
    const state = run({ type: 'rule', rule: 'spec:절연테이프:색상', status: 'applied' });
    expect(appliedRules(state).has('spec:절연테이프:색상')).toBe(true);
    expect(places(state)).toEqual([6, 2, 22, 0]);
    expect(samplesOf(state)[0].request.id).toBe('Q-0121');
  });

  it('적용한 기준에서 정정이나 고객 거절이 나오면 알린다', () => {
    const apply: Action = { type: 'rule', rule: 'spec:절연테이프:색상', status: 'applied' };
    expect(run(apply, refuse).alerts).toHaveLength(1);
    expect(run(apply, { type: 'correct', id: 'Q-0121', correction: miss }).alerts).toHaveLength(1);
    expect(run(refuse).alerts).toHaveLength(0);
  });
});
