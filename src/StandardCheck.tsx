import { useState } from 'react';
import type { View as Data } from '../core/service.ts';
import type { Act, Go } from './App.tsx';
import { CorrectionDialog, HistoryDialog } from './dialogs.tsx';
import { amount, dayLabel, Dialog, useReviewTime } from './ui.tsx';

export function StandardCheck({ data, act, go }: { data: Data; act: Act; go: Go }) {
  const standard = data.rows.filter((row) => row.place === 'standard');
  const samples = standard.filter((row) => data.samples.includes(row.request.id)).sort((a, b) => data.samples.indexOf(a.request.id) - data.samples.indexOf(b.request.id));
  const rest = standard.filter((row) => !samples.includes(row));
  const isChecked = (id: string) => standard.some((row) => row.request.id === id && row.checked);
  const firstOpen = samples.find((row) => !isChecked(row.request.id)) ?? samples[0];

  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [dialog, setDialog] = useState<'correct' | 'approve' | 'history' | null>(null);

  const row = standard.find((r) => r.request.id === picked) ?? firstOpen;
  const { request, result } = row;
  const elapsed = useReviewTime(request.id);
  const left = samples.filter((r) => !isChecked(r.request.id)).length;
  const stock = request.stock >= request.qty ? '재고로 바로 출고 가능' : `추가 입고 후 ${dayLabel(request.restockDay)} 출고 가능`;

  return (
    <div className="with-actions">
      <div className="columns">
        <aside className="panel samples">
          <h2>점검할 표본 {samples.length}건</h2>
          <p className="sub">기준이 바뀐 품목을 먼저 고릅니다. 나머지는 시연용으로 정해 두었습니다.</p>
          {samples.map((sample) => {
            const { id, item } = sample.request;
            return (
              <button key={id} className="card" aria-pressed={id === request.id} onClick={() => setPicked(id)}>
                <span><small>{id}</small><small className={isChecked(id) ? 'ok' : ''}>{isChecked(id) ? '맞음' : sample.recheck ? '재점검' : '점검 전'}</small></span>
                <strong>{item} · {amount(sample.request)}</strong>
              </button>
            );
          })}
          {rest.length > 0 && (
            <div className="section">
              <h2>나머지 {rest.length}건</h2>
              <ul className="rest">
                {(all ? rest : rest.slice(0, 3)).map((other) => (
                  <li key={other.request.id}>
                    <span>{other.request.item} · {amount(other.request)}</span>
                    <button className="link" aria-label={`${other.request.item} 열어 보기`} onClick={() => setPicked(other.request.id)}>
                      {other.request.id === request.id ? '보는 중' : isChecked(other.request.id) ? '맞음' : '열어 보기'}
                    </button>
                  </li>
                ))}
              </ul>
              {rest.length > 3 && <button className="link" onClick={() => setAll(!all)}>{all ? '접기' : `${rest.length - 3}건 더 보기`}</button>}
            </div>
          )}
        </aside>

        <section className="panel" aria-live="polite">
          <div className="title">
            <h2 className="big">{request.item} · {amount(request)}</h2>
            <span className="chip info">{row.source}: 표준</span>
            <span className="sub end">{request.id}</span>
          </div>
          <p className="sub">고객이 쓴 조건이 시스템이 읽은 조건에 모두 있는지 비교해 주세요.</p>
          <div className="pair">
            <div className="box">
              <h2>고객 요청 원문</h2>
              <p className="original">{request.message}</p>
              {row.messages.filter((m) => m.from === '고객').map((m, i) => <p key={i} className="original">추가 답변: {m.text}</p>)}
            </div>
            <div className="box line">
              <h2>시스템이 읽은 조건</h2>
              <dl>
                {Object.entries(request.specs).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
                <div><dt>수량</dt><dd>{amount(request)}</dd></div>
                <div><dt>필요한 날짜</dt><dd>{dayLabel(request.neededDay)}</dd></div>
                <div><dt>재고</dt><dd>{result.kind === 'standard' && result.basis.includes(':') ? '요청품은 없고 대체품 있음' : stock}</dd></div>
              </dl>
            </div>
          </div>
          <h2>표준 건으로 본 이유</h2>
          <p>{result.reason}</p>
          <div className="dialog-actions">
            <span><button className="link" onClick={() => setDialog('history')}>처리 이력</button></span>
            <button onClick={() => setDialog('correct')}>분류 정정</button>
            <button
              disabled={isChecked(request.id)}
              onClick={async () => {
                if (await act({ type: 'check', id: request.id }, `${request.id} 분류가 맞다고 확인했습니다.`, elapsed())) setPicked(null);
              }}
            >
              {isChecked(request.id) ? '확인함' : '맞음'}
            </button>
          </div>
        </section>
      </div>

      <div className="actions">
        <span>
          표본 {samples.length}건 중 {samples.length - left}건을 점검했습니다.
          {left > 0 ? ` ${left}건을 더 점검하면 승인할 수 있습니다.` : ' 승인할 수 있습니다.'}
        </span>
        <button className="primary" disabled={left > 0} onClick={() => setDialog('approve')}>{standard.length}건 일괄 승인</button>
      </div>

      {dialog === 'correct' && (
        <CorrectionDialog
          row={row}
          close={() => setDialog(null)}
          save={async (correction) => {
            const saved = await act({ type: 'correct', id: request.id, correction }, `${request.id} 분류를 정정하고 예외 판단으로 옮겼습니다.`, elapsed());
            setDialog(null);
            if (saved) setPicked(null);
          }}
        />
      )}
      {dialog === 'history' && <HistoryDialog id={request.id} close={() => setDialog(null)} />}
      {dialog === 'approve' && (
        <Dialog
          title={`표준 건 ${standard.length}건을 승인할까요?`}
          sub={`직접 점검한 견적은 ${standard.filter((r) => isChecked(r.request.id)).length}건입니다. 나머지는 시스템 분류를 따릅니다.`}
          close={() => setDialog(null)}
          submit={async () => {
            const ids = standard.map((r) => r.request.id);
            if (await act({ type: 'approveStandards', ids }, `표준 건 ${ids.length}건을 승인했습니다.`)) go({ name: 'list', tab: 'done' }, true);
            else setDialog(null);
          }}
        >
          <div className="dialog-actions">
            <button type="button" onClick={() => setDialog(null)}>취소</button>
            <button type="submit" className="primary">{standard.length}건 승인</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
