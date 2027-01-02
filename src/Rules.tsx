import { useState } from 'react';
import type { Act } from './App';
import { draftQuestion } from './classify';
import { appliedRules, proposalFor, rowFor, type State } from './state';
import type { RuleId, RuleStatus } from './types';
import { amount } from './ui';

const RULES: Record<RuleId, { name: string; title: string; now: [string, string]; next: [string, string] }> = {
  'tape-color': {
    name: '절연테이프의 색상 차이',
    title: '절연테이프는 색상만 다르면 표준 건으로 처리',
    now: ['색상이 다르면', '예외로 보냄'],
    next: ['폭·두께·내전압이 같고', '색상만 다르면 표준 건으로 보냄'],
  },
  'bolt-material': {
    name: '재질이 빠진 육각볼트',
    title: '육각볼트는 재질까지 함께 질문',
    now: ['규격이 빠지면', '길이만 물어봄'],
    next: ['규격이 빠지면', '길이와 재질을 함께 물어봄'],
  },
};
const STATUS: Record<RuleStatus, string> = { proposed: '', applied: '적용됨', held: '보류', kept: '현재 기준 유지' };
const IDS = Object.keys(RULES) as RuleId[];

export function Rules({ state, act }: { state: State; act: Act }) {
  const [id, setId] = useState<RuleId>('tape-color');
  const [seen, setSeen] = useState<string[]>([]);
  const [open, setOpen] = useState<string[]>([]);

  const rule = RULES[id];
  const status = state.rules[id];
  const { agreed, disagreed, known, refused, ready } = proposalFor(state, id);
  const unseen = refused.filter((j) => !seen.includes(`${id}:${j.id}`)).length;

  // 이 기준만 켜고 끈 결과를 실제로 다시 분류해 비교한다.
  const off = appliedRules(state);
  off.delete(id);
  const on = new Set(off).add(id);
  const compared = state.requests.map((r) => ({ before: rowFor(state, r, off), after: rowFor(state, r, on) }));
  const count = (key: 'before' | 'after') => compared.filter((c) => c[key].result.kind === 'exception').length;
  const changed = compared.filter(({ before, after }) =>
    before.result.kind !== after.result.kind || draftQuestion(before.request, off) !== draftQuestion(after.request, on));

  const waiting = IDS.filter((key) => state.rules[key] === 'proposed' && proposalFor(state, key).ready).length;
  const set = (next: RuleStatus, text: string) => act({ type: 'rule', rule: id, status: next }, text);
  const alerts = state.alerts.filter((a) => a.rule === id);

  return (
    <>
      <h1>{waiting > 0 ? `검토할 기준 제안 ${waiting}건` : '검토할 기준 제안이 없습니다'}</h1>
      <p className="sub">직원의 판단과 고객 결과가 함께 쌓이면 제안합니다. 승인하기 전에는 적용되지 않습니다.</p>

      <div className="columns">
        <aside className="samples">
          {IDS.map((key) => {
            const p = proposalFor(state, key);
            return (
              <button key={key} className="card" aria-pressed={key === id} onClick={() => { setId(key); setOpen([]); }}>
                <span className="chips">
                  <span className={`chip ${p.refused.length ? 'bad' : 'ok'}`}>{p.refused.length ? '고객 거절 있음' : '고객 거절 없음'}</span>
                  {STATUS[state.rules[key]] && <span className="chip">{STATUS[state.rules[key]]}</span>}
                  {state.alerts.some((a) => a.rule === key) && <span className="chip warn">다시 검토 필요</span>}
                </span>
                <strong>{RULES[key].name}</strong>
                <small>같은 판단 {p.agreed.length}건 · 고객 결과 {p.known.length}건</small>
              </button>
            );
          })}
        </aside>

        <section className="panel">
          <h2 className="big">{rule.title}</h2>
          {alerts.length > 0 && (
            <div className="note warn" role="alert"><b>적용한 뒤 문제가 나왔습니다. 되돌릴지 검토해 주세요.</b>{alerts.map((a, i) => <span key={i}>{a.text}</span>)}</div>
          )}
          <div className="pair">
            <div className="box"><small>지금 기준</small><p>{rule.now[0]}<br /><b>{rule.now[1]}</b></p></div>
            <div className="box new"><small>제안 기준</small><p>{rule.next[0]}<br /><b>{rule.next[1]}</b></p></div>
          </div>

          <h2>{refused.length > 0 ? '직원 판단과 고객 결과가 다릅니다' : '직원 판단과 고객 결과'}</h2>
          <div className="pair">
            <div className="box">
              <small>직원 판단</small>
              <p className="figure">{disagreed.length === 0 ? `${agreed.length}건 모두 같은 판단` : `${agreed.length + disagreed.length}건 중 ${agreed.length}건 같은 판단`}</p>
            </div>
            <div className={`box ${refused.length ? 'refused' : ''}`}>
              <small>고객 결과{agreed.length > known.length && ` · ${agreed.length - known.length}건은 아직 모름`}</small>
              <p className="figure">{known.length}건 중 {refused.length}건 거절</p>
            </div>
          </div>

          {refused.length > 0 && (
            <>
              <h2>반대 사례 {refused.length}건</h2>
              <ul className="against">
                {refused.map((j) => (
                  <li key={j.id}>
                    <div className="between">
                      <b>{j.id}</b>
                      <button
                        className="link"
                        aria-expanded={open.includes(j.id)}
                        aria-label={`${j.id} 이유 ${open.includes(j.id) ? '닫기' : '보기'}`}
                        onClick={() => { setOpen(open.includes(j.id) ? open.filter((o) => o !== j.id) : [...open, j.id]); setSeen([...seen, `${id}:${j.id}`]); }}
                      >
                        {open.includes(j.id) ? '닫기' : '이유 보기'}
                      </button>
                    </div>
                    {open.includes(j.id) && <p>직원은 ‘{j.note}’했지만 고객이 거절했습니다. 이유: {j.customerNote || '기록 없음'}</p>}
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2>오늘 {state.requests.length}건에 적용하면</h2>
          <p>
            {count('before') === count('after') ? `예외는 ${count('before')}건으로 같습니다.` : `예외 ${count('before')}건이 ${count('after')}건으로 줄어듭니다.`}
            {changed.length > 0
              ? ` ${id === 'bolt-material' ? '질문이 바뀌는 건' : '바뀌는 건'}: ${changed.map(({ before: { request: r } }) => `${r.id} ${r.item} · ${amount(r)}`).join(', ')}`
              : ' 바뀌는 견적이 없습니다.'}
          </p>
          <p className="sub">안전 인증품과 화학물질은 이 기준과 관계없이 계속 사람이 승인합니다.</p>

          <div className="dialog-actions bottom">
            {status === 'applied' ? (
              <>
                <span>이 기준을 적용하고 있습니다.</span>
                <button onClick={() => set('proposed', '기준을 되돌렸습니다.')}>기준 되돌리기</button>
              </>
            ) : (
              <>
                <button disabled={status === 'kept'} onClick={() => set('kept', '현재 기준을 유지합니다.')}>현재 기준 유지</button>
                <span />
                <button disabled={status === 'held'} onClick={() => set('held', '제안을 보류했습니다.')}>보류</button>
                <button disabled={!ready || unseen > 0} onClick={() => set('applied', '새 기준을 적용했습니다.')}>
                  {!ready ? '근거가 부족합니다' : unseen > 0 ? `반대 사례 ${unseen}건을 먼저 보세요` : '기준 적용'}
                </button>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
