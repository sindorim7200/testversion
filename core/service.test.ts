import { beforeEach, describe, expect, it } from 'vitest';
import { memoryStore } from './memory.ts';
import { Service, type Command } from './service.ts';

const TAPE = 'spec:절연테이프:색상' as const;
let service: Service;
let tick: number;
const row = (id: string) => service.view().rows.find((r) => r.request.id === id)!;
const rule = (id: string) => service.view().rules.find((r) => r.id === id)!;
const act = (command: Command, actor = 'staff-1', revision = service.view().revision, seconds?: number) =>
  service.act(command, actor, revision, seconds).seq;
const check = (id: string): Command => ({ type: 'check', id });
const fix: Command = { type: 'correct', id: 'Q-0127', correction: { to: 'exception', reason: '원문의 조건을 놓침', memo: '방염' } };
const refuse: Command = { type: 'result', id: 'Q-0088', result: { outcome: '실주', accepted: '거절함', reason: '규격', memo: '배선 구분' } };
const approve = (id: string, index: number): Command => {
  const choice = row(id).candidates[index];
  return { type: 'decide', id, decision: { outcome: 'approved', offered: choice.name, reason: '가격이 맞음' }, confirmed: choice.confirms };
};
const status = (code: number) => expect.objectContaining({ status: code });

beforeEach(() => {
  tick = 0;
  service = new Service(memoryStore(), () => new Date(Date.UTC(2027, 0, 4, 5, tick++)));
});

describe('이력과 실행 취소', () => {
  it('누가 무엇을 왜 바꿨는지와 당시 분류를 남긴다', () => {
    act(fix);
    expect(service.history('Q-0127')[0]).toMatchObject({
      by: '담당자 1', title: '예외 건으로 정정함', detail: '원문의 조건을 놓침 · 방염', time: '1월 4일 14:00', version: 1,
      before: expect.stringContaining('표준 건'),
    });
  });

  it('실행 취소하면 상태는 돌아가고 기록은 둘 다 남는다', () => {
    const seq = act(fix);
    service.undo(seq, 'staff-1');
    expect(row('Q-0127').place).toBe('standard');
    expect(service.history('Q-0127').map((h) => [h.title, h.undone])).toEqual([['실행 취소함', false], ['예외 건으로 정정함', true]]);
    expect(() => service.undo(seq, 'staff-1')).toThrow(status(409));
  });

  it('다른 사람이 한 일이나 이어진 처리가 있는 일은 취소할 수 없다', () => {
    const seq = act(fix);
    expect(() => service.undo(seq, 'staff-2')).toThrow(status(403));
    act(approve('Q-0127', 0));
    expect(() => service.undo(seq, 'staff-1')).toThrow(status(409));
  });

  it('취소한 접수의 번호를 다시 쓰지 않는다', () => {
    const receive: Command = { type: 'receive', input: { product: '유압호스', qty: 5, neededDay: 12, message: '', usage: '', specs: {} } };
    service.undo(act(receive), 'staff-1');
    act(receive);
    expect(service.view().rows.at(-1)!.request.id).toBe('Q-0132');
  });
});

describe('동시 처리', () => {
  it('먼저 바뀐 견적은 거절하고, 다른 견적은 받아들인다', () => {
    act(check('Q-0104'), 'staff-1', 0);
    expect(() => act({ ...fix, id: 'Q-0104' } as Command, 'staff-2', 0)).toThrow('담당자 1');
    expect(() => act(check('Q-0117'), 'staff-2', 0)).not.toThrow();
  });
});

describe('서버 검사', () => {
  it('표본을 점검하지 않으면 일괄 승인할 수 없다', () => {
    const ids = service.view().rows.filter((r) => r.place === 'standard').map((r) => r.request.id);
    expect(() => act({ type: 'approveStandards', ids })).toThrow('표본 3건');
    for (const id of service.view().samples) act(check(id));
    expect(() => act({ type: 'approveStandards', ids: ids.slice(1) })).toThrow(status(409));
    act({ type: 'approveStandards', ids });
    expect(service.view().rows.filter((r) => r.place === 'done')).toHaveLength(21);
  });

  it('확인 항목과 고른 이유가 없으면 승인할 수 없다', () => {
    const ok = approve('Q-0121', 0) as Extract<Command, { type: 'decide' }>;
    expect(() => act({ ...ok, confirmed: [] })).toThrow('모두 확인');
    expect(() => act({ ...ok, decision: { ...ok.decision, reason: undefined } })).toThrow('고른 이유');
  });

  it('안전 인증품은 표준 건으로 바꿀 수 없다', () => {
    expect(() => act({ type: 'correct', id: 'Q-0112', correction: { to: 'standard', reason: '기타', memo: '' } })).toThrow('안전 인증품');
  });

  it('잘못된 입력은 저장하지 않는다', () => {
    const bad = [{}, { type: 'check' }, { type: 'receive' }, { type: 'answer', id: 'Q-0124', text: '답', specs: { 색상: '검정' } }, { type: 'baseline', minutes: -1 }];
    for (const command of bad) expect(() => act(command as Command)).toThrow(status(400));
    expect(service.view().revision).toBe(0);
  });
});

describe('기준', () => {
  const apply: Command = { type: 'rule', rule: TAPE, status: 'applied', seen: ['Q-0061'] };

  it('관리자가 반대 사례를 모두 본 뒤에만 적용한다', () => {
    expect(() => act(apply)).toThrow(status(403));
    expect(() => act({ ...apply, seen: [] } as Command, 'manager')).toThrow('반대 사례');
    act(apply, 'manager');
    expect(row('Q-0121').place).toBe('standard');
  });

  it('이전 버전으로 되돌려도 버전 번호는 계속 늘어난다', () => {
    const seq = act(apply, 'manager');
    expect(() => service.undo(seq, 'manager')).toThrow('버전');
    act({ type: 'revertRules', version: 1 }, 'manager');
    expect(row('Q-0121').place).toBe('exception');
    expect(service.view().versions.map((v) => v.rules)).toEqual([[], [TAPE], []]);
  });

  it('고객이 거절하면 적용한 기준을 다시 검토하라고 알린다', () => {
    act(apply, 'manager');
    act(refuse);
    expect(rule(TAPE).alerts).toHaveLength(1);
    expect(rule(TAPE).refused).toHaveLength(2);
  });

  it('미리 정하지 않은 품목도 규격 하나만 다른 판단을 모아 제안 후보로 만든다', () => {
    act(approve('Q-0107', 0));
    const found = rule('spec:베어링:밀봉');
    expect(found).toMatchObject({ ready: false, text: { title: '베어링은 밀봉만 다르면 표준 건으로 처리' } });
    act({ type: 'result', id: 'Q-0107', result: { outcome: '수주', accepted: '받아들임', memo: '' } });
    expect(rule('spec:베어링:밀봉').known).toHaveLength(1);
  });

  it('고객이 취소해 반려한 견적은 근거로 쓰지 않는다', () => {
    act({ type: 'decide', id: 'Q-0121', decision: { outcome: 'rejected', reason: '고객이 취소함' }, confirmed: [] });
    expect(rule(TAPE).disagreed).toHaveLength(0);
  });
});

describe('효과 측정', () => {
  it('취소하지 않은 기록으로 시간, 정정 비율, 채택률을 계산한다', () => {
    act(approve('Q-0121', 0), 'staff-1', undefined, 120);
    act(approve('Q-0107', 0), 'staff-1', undefined, 240);
    service.undo(act(approve('Q-0126', 0), 'staff-1', undefined, 9000), 'staff-1');
    act(fix, 'staff-1', undefined, 30);
    act(refuse);
    act({ type: 'baseline', minutes: 12, memo: '' });
    expect(service.metrics()).toMatchObject({
      review: { count: 2, minutes: 3 }, check: { count: 1, minutes: 0.5 }, baseline: { count: 1, minutes: 12 },
      corrected: 1, seen: 3, accepted: 0, answered: 1,
    });
  });
});
