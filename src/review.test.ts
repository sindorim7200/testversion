import { describe, expect, it } from 'vitest';
import { classify, draftQuestion } from './classify';
import { REQUESTS } from './data';
import { exceptionsFor, initialState, openExceptions, reducer } from './state';
import type { RuleId } from './types';

const none = new Set<RuleId>();
const get = (id: string) => REQUESTS.find((r) => r.id === id)!;

describe('분류', () => {
  it('30건을 표준 21건과 예외 9건으로 나눈다', () => {
    expect(new Set(REQUESTS.map((r) => r.id)).size).toBe(30);
    const rows = exceptionsFor(none);
    expect(rows).toHaveLength(9);
    const count = (type: string) => rows.filter((r) => r.type === type).length;
    expect([count('대체품 필요'), count('규격 누락'), count('안전·화학 확인')]).toEqual([4, 3, 2]);
  });

  it('화면 기획에 적은 사유를 만든다', () => {
    const reasons = Object.fromEntries(exceptionsFor(none).map((r) => [r.request.id, r.reason]));
    expect(reasons).toMatchObject({
      'Q-0107': '요청품 재고가 부족함',
      'Q-0115': '길이와 재질이 적혀 있지 않음',
      'Q-0121': '요청 색상이 단종됨',
      'Q-0124': '안지름과 사용 압력이 적혀 있지 않음',
      'Q-0126': '납기가 요청일보다 늦음',
      'Q-0128': '길이가 적혀 있지 않음',
    });
  });

  it('절연테이프 기준을 적용하면 Q-0121만 표준 건이 된다', () => {
    const before = exceptionsFor(none).map((r) => r.request.id);
    const after = exceptionsFor(new Set<RuleId>(['tape-color'])).map((r) => r.request.id);
    expect(before.filter((id) => !after.includes(id))).toEqual(['Q-0121']);
  });

  it('안전 인증품은 기준을 적용해도 예외로 남는다', () => {
    const tape = { ...get('Q-0121'), controlled: '안전 인증품' as const };
    expect(classify(tape, new Set<RuleId>(['tape-color'])).kind).toBe('exception');
  });

  it('육각볼트 기준을 적용하면 질문에 재질이 들어간다', () => {
    expect(draftQuestion(get('Q-0115'), none)).not.toContain('재질');
    expect(draftQuestion(get('Q-0115'), new Set<RuleId>(['bolt-material']))).toContain('재질');
  });
});

describe('판단 기록', () => {
  it('승인한 건은 목록에서 빠지고, 되돌리면 다시 나온다', () => {
    const next = reducer(initialState, { type: 'decide', id: 'Q-0107', outcome: 'approved', choice: '6204 2RS' });
    expect(openExceptions(next)).toHaveLength(8);
    expect(openExceptions(reducer(next, { type: 'restore', state: initialState }))).toHaveLength(9);
  });

  it('질문을 복사한 건은 답변 대기로 목록에 남는다', () => {
    const next = reducer(initialState, { type: 'ask', id: 'Q-0124', text: '질문' });
    expect(openExceptions(next)).toHaveLength(9);
    expect(next.outcomes['Q-0124'].outcome).toBe('waiting');
  });

  it('절연테이프 판단은 기준 제안의 근거에 쌓인다', () => {
    const next = reducer(initialState, { type: 'decide', id: 'Q-0121', outcome: 'rejected', reason: '고객이 선호함' });
    const tape = next.judgments.filter((j) => j.rule === 'tape-color');
    expect(tape).toHaveLength(6);
    expect(tape.filter((j) => j.agrees)).toHaveLength(5);
  });
});
