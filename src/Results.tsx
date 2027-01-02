import { useState } from 'react';
import type { Act } from './App';
import type { SentQuote } from './data';
import type { Result, State } from './state';
import { Choices } from './ui';

const OUTCOMES = ['수주', '실주', '답변 없음'] as const;
const ACCEPTED = ['받아들임', '거절함', '확인 못 함'] as const;
const LOST = ['가격', '납기', '규격', '거래처 변경', '기타', '확인 못 함'] as const;

export function Results({ state, act }: { state: State; act: Act }) {
  const pending = state.sent.filter((quote) => !state.results[quote.id]);
  const [picked, setPicked] = useState<string | null>(null);
  const quote = pending.find((q) => q.id === picked) ?? pending[0];
  const saved = Object.keys(state.results).length;

  return (
    <>
      <h1>{pending.length > 0 ? `결과를 기다리는 견적 ${pending.length}건` : '결과를 기다리는 견적이 없습니다'}</h1>
      <p className="sub">
        고객이 실제로 어떻게 결정했는지 남기면 기준을 바로잡는 데 쓰입니다.{saved > 0 && ` 결과를 기록한 견적은 ${saved}건입니다.`}
      </p>
      {quote && (
        <div className="columns results">
          <aside className="panel samples">
            <h2>회신한 견적</h2>
            <div className="tall">
              {pending.map((q) => (
                <button key={q.id} className="card" aria-pressed={q.id === quote.id} onClick={() => setPicked(q.id)}>
                  <span><small>{q.id}</small><small>{q.waited}</small></span>
                  <strong>{q.item}</strong>
                  <small>{q.substitute ? `대체품: ${q.offered}` : q.offered}</small>
                </button>
              ))}
            </div>
            <p className="sub">실제로 도입할 때는 수주 여부를 주문 시스템에서 가져오는 것을 전제로 합니다.</p>
          </aside>
          <ResultForm
            key={quote.id}
            quote={quote}
            save={(result) => {
              act({ type: 'result', id: quote.id, result }, `${quote.id} 결과를 저장했습니다.`);
              setPicked(null);
            }}
          />
        </div>
      )}
    </>
  );
}

function ResultForm({ quote, save }: { quote: SentQuote; save: (result: Result) => void }) {
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number] | ''>('');
  const [accepted, setAccepted] = useState<(typeof ACCEPTED)[number] | ''>('');
  const [reason, setReason] = useState<(typeof LOST)[number] | ''>('');
  const [memo, setMemo] = useState('');
  const asksAccepted = quote.substitute && (outcome === '수주' || outcome === '실주');
  const ready = outcome && (!asksAccepted || accepted) && (outcome !== '실주' || reason);

  return (
    <form
      className="panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) save({ outcome, accepted: asksAccepted && accepted ? accepted : undefined, reason: outcome === '실주' ? reason : undefined, memo: memo.trim() });
      }}
    >
      <h2 className="big">{quote.item}</h2>
      <p className="sub">{quote.note}</p>
      <Choices
        legend="견적 결과"
        options={OUTCOMES}
        value={outcome}
        columns={3}
        onChange={(value) => {
          setOutcome(value);
          // 수주했다면 제안한 대체품을 받아들인 것이므로 미리 채운다.
          setAccepted(value === '수주' ? '받아들임' : '');
        }}
      />
      {asksAccepted && (
        <Choices legend="고객이 대체품을 받아들였나요?" options={ACCEPTED} value={accepted} columns={3} onChange={setAccepted} disabled={outcome === '수주' ? ['거절함'] : []} />
      )}
      {outcome === '실주' && <Choices legend="실주 사유" options={LOST} value={reason} columns={3} onChange={setReason} />}
      <label className="field">
        메모 (선택)
        <input value={memo} onChange={(e) => setMemo(e.target.value)} />
      </label>
      <div className="dialog-actions">
        {quote.rule && accepted === '거절함' && <span className="sub">절연테이프 색상 기준의 반대 사례로 쓰입니다.</span>}
        <button type="submit" className="primary" disabled={!ready}>결과 저장</button>
      </div>
    </form>
  );
}
