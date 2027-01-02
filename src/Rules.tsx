import { useState } from 'react';
import { timeLabel } from '../core/state.ts';
import type { RuleView, View as Data } from '../core/service.ts';
import type { RuleId, RuleStatus } from '../core/types.ts';
import type { Act } from './App.tsx';

const STATUS: Record<RuleStatus, string> = { proposed: '', applied: '적용됨', held: '보류', kept: '현재 기준 유지' };

export function Rules({ data, act, manager }: { data: Data; act: Act; manager: boolean }) {
  const { rules, versions } = data;
  // 제안할 만큼 근거가 쌓인 기준을 먼저 보여준다.
  const shown = [...rules].sort((a, b) => Number(b.ready || b.status === 'applied') - Number(a.ready || a.status === 'applied'));
  const [id, setId] = useState<RuleId>(shown[0].id);
  const [seen, setSeen] = useState<string[]>([]);
  const [open, setOpen] = useState<string[]>([]);

  const rule = rules.find((r) => r.id === id) ?? shown[0];
  const { agreed, disagreed, known, refused, ready, effect, text, status } = rule;
  const unseen = refused.filter((j) => !seen.includes(j.id)).length;
  const waiting = rules.filter((r) => r.status === 'proposed' && r.ready).length;
  const current = versions.at(-1)!;
  const set = (next: RuleStatus, message: string) => void act({ type: 'rule', rule: rule.id, status: next, seen }, message);
  const names = (ids: RuleId[]) => ids.map((ruleId) => rules.find((r) => r.id === ruleId)?.text.name ?? ruleId).join(', ');

  return (
    <>
      <h1>{waiting > 0 ? `검토할 기준 제안 ${waiting}건` : '검토할 기준 제안이 없습니다'}</h1>
      <p className="sub">같은 판단이 5건, 고객 결과가 3건 이상 쌓이면 제안합니다. 관리자가 승인하기 전에는 적용되지 않습니다.</p>

      <div className="columns">
        <aside className="samples">
          {shown.map((r) => <RuleCard key={r.id} rule={r} selected={r.id === rule.id} pick={() => { setId(r.id); setSeen([]); setOpen([]); }} />)}
        </aside>

        <div className="stack">
          <section className="panel">
            <h2 className="big">{text.title}</h2>
            {rule.alerts.length > 0 && (
              <div className="note warn" role="alert"><b>적용한 뒤 문제가 나왔습니다. 되돌릴지 검토해 주세요.</b>{rule.alerts.map((a, i) => <span key={i}>{a}</span>)}</div>
            )}
            <div className="pair">
              <div className="box"><small>처음 기준</small><p>{text.now[0]}<br /><b>{text.now[1]}</b></p></div>
              <div className="box new"><small>{status === 'applied' ? '적용한 기준' : '제안 기준'}</small><p>{text.next[0]}<br /><b>{text.next[1]}</b></p></div>
            </div>

            <h2>{refused.length > 0 && disagreed.length === 0 ? '직원 판단과 고객 결과가 다릅니다' : '직원 판단과 고객 결과'}</h2>
            <div className="pair">
              <div className="box">
                <small>직원 판단</small>
                <p className="figure">{disagreed.length === 0 ? `${agreed.length}건 모두 같은 판단` : `${agreed.length + disagreed.length}건 중 ${agreed.length}건 같은 판단`}</p>
              </div>
              <div className={`box ${refused.length ? 'refused' : ''}`}>
                <small>고객 결과{agreed.length > known.length && ` · ${agreed.length - known.length}건은 아직 모름`}</small>
                <p className="figure">{known.length > 0 ? `${known.length}건 중 ${refused.length}건 거절` : '아직 없음'}</p>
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
                          onClick={() => { setOpen(open.includes(j.id) ? open.filter((o) => o !== j.id) : [...open, j.id]); setSeen([...seen, j.id]); }}
                        >
                          {open.includes(j.id) ? '닫기' : '이유 보기'}
                        </button>
                      </div>
                      {open.includes(j.id) && <p>직원 판단: {j.note}<br />고객이 거절한 이유: {j.customerNote || '기록 없음'}</p>}
                    </li>
                  ))}
                </ul>
              </>
            )}

            <h2>지금 견적 {effect.total}건에 적용하면</h2>
            <p>
              {effect.before === effect.after ? `예외는 ${effect.before}건으로 같습니다.` : `예외 ${effect.before}건이 ${effect.after}건으로 줄어듭니다.`}
              {effect.changed.length > 0
                ? ` ${rule.id.startsWith('ask') ? '질문이 바뀌는 건' : '바뀌는 건'}: ${effect.changed.join(', ')}`
                : ' 바뀌는 견적이 없습니다.'}
            </p>
            <p className="sub">안전 인증품과 화학물질은 이 기준과 관계없이 계속 사람이 승인합니다.</p>

            <div className="dialog-actions bottom">
              {!manager ? <span>기준은 관리자만 바꿀 수 있습니다. 위쪽에서 사용자를 관리자로 바꿔 보세요.</span>
                : status === 'applied' ? (
                  <>
                    <span>이 기준을 적용하고 있습니다.</span>
                    <button onClick={() => set('proposed', '기준을 해제했습니다.')}>기준 해제</button>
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

          <section className="panel">
            <h2>기준 버전</h2>
            <ol className="history">
              {[...versions].reverse().map((v) => (
                <li key={v.version} className="between">
                  <div>
                    <small>{v.at ? `${timeLabel(v.at)} · ${v.by}` : '시작할 때'}</small>
                    <b>버전 {v.version}: {v.note}</b>
                    <p className="sub">{v.rules.length > 0 ? `추가로 적용한 기준: ${names(v.rules)}` : '추가로 적용한 기준이 없습니다.'}</p>
                  </div>
                  {v === current ? <span className="chip info">지금 적용 중</span>
                    : manager && [...v.rules].sort().join() !== [...current.rules].sort().join()
                      && <button onClick={() => void act({ type: 'revertRules', version: v.version }, `버전 ${v.version}의 기준으로 되돌렸습니다.`)}>이 버전으로 되돌리기</button>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}

function RuleCard({ rule, selected, pick }: { rule: RuleView; selected: boolean; pick: () => void }) {
  return (
    <button className="card" aria-pressed={selected} onClick={pick}>
      <span className="chips">
        {rule.refused.length > 0 ? <span className="chip bad">고객 거절 있음</span> : rule.known.length > 0 && <span className="chip ok">고객 거절 없음</span>}
        {STATUS[rule.status] && <span className="chip">{STATUS[rule.status]}</span>}
        {!rule.ready && rule.status !== 'applied' && <span className="chip">근거 모으는 중</span>}
        {rule.alerts.length > 0 && <span className="chip warn">다시 검토 필요</span>}
      </span>
      <strong>{rule.text.name}</strong>
      <small>같은 판단 {rule.agreed.length}건 · 고객 결과 {rule.known.length}건</small>
    </button>
  );
}
