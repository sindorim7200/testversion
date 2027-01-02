import { useState } from 'react';
import { draftQuestion } from './classify';
import { REQUESTS } from './data';
import { appliedRules, exceptionsFor, type Action, type State } from './state';
import type { RuleId, RuleStatus } from './types';

const RULES: Record<RuleId, { label: string; tone: string; name: string; title: string; now: [string, string]; next: [string, string] }> = {
  'tape-color': {
    label: '표준 건으로 전환', tone: 'info', name: '절연테이프의 색상 차이',
    title: '절연테이프는 색상만 다르면 표준 건으로 처리',
    now: ['색상이 다르면', '항상 예외로 보냄'],
    next: ['폭·두께·내전압이 같고', '색상만 다르면 표준 건으로 보냄'],
  },
  'bolt-material': {
    label: '질문 보완', tone: 'warn', name: '재질이 빠진 육각볼트',
    title: '육각볼트는 재질까지 함께 질문',
    now: ['규격이 빠지면', '길이만 물어봄'],
    next: ['규격이 빠지면', '길이와 재질을 함께 물어봄'],
  },
};

const STATUS: Record<RuleStatus, string> = { proposed: '', applied: '적용됨', held: '보류', kept: '현재 기준 유지' };
const IDS = Object.keys(RULES) as RuleId[];

export function RuleImprovement({ state, act }: { state: State; act: (action: Action, text: string) => void }) {
  const [id, setId] = useState<RuleId>('tape-color');
  const [open, setOpen] = useState(false);
  const rule = RULES[id];
  const status = state.rules[id];
  const evidence = state.judgments.filter((j) => j.rule === id);
  const agreed = evidence.filter((j) => j.agrees).length;

  // 이 제안만 켜고 끈 결과를 실제로 다시 분류해 비교한다.
  const without = appliedRules(state);
  without.delete(id);
  const applied = new Set(without).add(id);
  const before = exceptionsFor(without);
  const after = exceptionsFor(applied);
  const changed = REQUESTS.filter((request) =>
    before.some((r) => r.request === request) !== after.some((r) => r.request === request) ||
    draftQuestion(request, without) !== draftQuestion(request, applied));

  const waiting = IDS.filter((key) => state.rules[key] === 'proposed').length;
  const set = (next: RuleStatus, text: string) => act({ type: 'rule', rule: id, status: next }, text);

  return (
    <>
      <h1>{waiting > 0 ? `검토할 기준 제안 ${waiting}건` : '검토할 기준 제안이 없습니다'}</h1>
      <p className="sub">담당자가 남긴 판단에서 반복되는 내용을 찾았습니다. 승인하기 전에는 적용되지 않습니다.</p>

      <div className="columns rules">
        <div className="suggestions">
          {IDS.map((key) => (
            <button key={key} aria-pressed={key === id} onClick={() => { setId(key); setOpen(false); }}>
              <span>
                <span className={`chip ${RULES[key].tone}`}>{RULES[key].label}</span>
                {STATUS[state.rules[key]] && <span className="chip">{STATUS[state.rules[key]]}</span>}
              </span>
              <strong>{RULES[key].name}</strong>
              <small>같은 판단 {state.judgments.filter((j) => j.rule === key && j.agrees).length}건</small>
            </button>
          ))}
        </div>

        <div className="panel">
          <h2 className="big">{rule.title}</h2>
          <div className="pair">
            <div className="box"><small>지금 기준</small><p>{rule.now[0]}<br /><b>{rule.now[1]}</b></p></div>
            <div className="box new"><small>제안 기준</small><p>{rule.next[0]}<br /><b>{rule.next[1]}</b></p></div>
          </div>

          <h2>이렇게 제안한 근거</h2>
          <div className="between">
            <p>
              {agreed === evidence.length
                ? `최근 ${evidence.length}건 모두 담당자가 같은 판단을 했습니다.`
                : `최근 ${evidence.length}건 중 ${agreed}건에서 담당자가 같은 판단을 했습니다.`}
            </p>
            <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '닫기' : `${evidence.length}건 보기`}</button>
          </div>
          {open && <ul className="judgments">{evidence.map((j, i) => <li key={i}><span>{j.id}</span>{j.note}</li>)}</ul>}

          <hr />
          <h2>오늘 {REQUESTS.length}건에 적용하면</h2>
          <div className="pair">
            <div className="box line"><small>예외 건</small><p className="figure">{before.length}건 <span aria-label="에서">→</span> <b>{after.length}건</b></p></div>
            <div className="box line"><small>표준 건</small><p className="figure">{REQUESTS.length - before.length}건 <span aria-label="에서">→</span> <b>{REQUESTS.length - after.length}건</b></p></div>
          </div>
          <p>바뀌는 건: {changed.map((r) => `${r.id} ${r.item} · ${r.qty.toLocaleString()}${r.unit}`).join(', ')}</p>
          {id === 'bolt-material' && <p>질문에 재질이 추가되며, 예외 건수는 그대로입니다.</p>}
          <p className="sub">안전 인증품과 화학물질은 이 기준과 관계없이 계속 사람이 승인합니다.</p>

          <div className="rule-actions">
            {status === 'applied' ? (
              <>
                <span>이 기준을 적용하고 있습니다.</span>
                <button onClick={() => set('proposed', '기준 적용을 해제했습니다.')}>적용 해제</button>
              </>
            ) : (
              <>
                <button disabled={status === 'kept'} onClick={() => set('kept', '현재 기준을 유지합니다.')}>
                  {id === 'tape-color' ? '예외로 유지' : '현재 기준 유지'}
                </button>
                <span />
                <button disabled={status === 'held'} onClick={() => set('held', '제안을 보류했습니다.')}>보류</button>
                <button className="primary" onClick={() => set('applied', '새 기준을 적용했습니다.')}>기준 적용</button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
