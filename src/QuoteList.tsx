import { useState } from 'react';
import type { Act, Tab, View } from './App';
import { AnswerDialog } from './dialogs';
import { StandardCheck } from './StandardCheck';
import { rowsOf, samplesOf, type Row, type State } from './state';
import { amount, Deadline, TYPE_TONE } from './ui';

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'exception', label: '예외 판단' },
  { tab: 'waiting', label: '고객 답변 대기' },
  { tab: 'standard', label: '표준 점검' },
  { tab: 'done', label: '완료' },
];

const DEADLINES = ['오늘', '내일'];
const urgency = ({ request: { deadline } }: Row) => {
  const day = DEADLINES.findIndex((d) => deadline.startsWith(d));
  return `${day < 0 ? 9 : day}${deadline}`;
};

interface Props {
  state: State;
  tab: Tab;
  act: Act;
  go: (view: View, keepToast?: boolean) => void;
}

export function QuoteList({ state, tab, act, go }: Props) {
  const [answering, setAnswering] = useState<Row | null>(null);
  const rows = rowsOf(state);
  const shown = rows.filter((row) => row.place === tab);
  const count = (place: Tab) => rows.filter((row) => row.place === place).length;
  const standard = count('standard');
  const left = samplesOf(state, rows).filter((row) => !state.checked.includes(row.request.id)).length;
  const open = rows.length - count('done');

  return (
    <>
      <h1>{open > 0 ? `오늘 처리할 견적 ${open}건` : '오늘 견적을 모두 처리했습니다'}</h1>
      <p className="sub">표준 건도 점검을 마쳐야 승인할 수 있습니다.</p>
      <div className="tabs" role="group" aria-label="견적 상태">
        {TABS.map((item) => (
          <button key={item.tab} aria-pressed={item.tab === tab} onClick={() => go({ name: 'list', tab: item.tab })}>
            {item.label} {count(item.tab)}
          </button>
        ))}
      </div>

      {tab === 'standard' && standard > 0 && <StandardCheck state={state} act={act} go={go} />}

      {shown.length === 0 && (
        <div className="panel empty">
          <h2>{{ exception: '판단할 예외 건이 없습니다', waiting: '답변을 기다리는 견적이 없습니다', standard: '점검할 표준 건이 없습니다', done: '아직 완료한 견적이 없습니다' }[tab]}</h2>
          <p>{tab === 'done' ? '승인하거나 반려한 견적이 여기에 모입니다.' : '다른 상태의 견적을 확인해 보세요.'}</p>
        </div>
      )}

      {tab === 'exception' && shown.length > 0 && (
        <div className="panel list">
          <table>
            <thead>
              <tr><th>견적 번호</th><th>요청 품목</th><th>예외 유형</th><th>예외로 본 이유</th><th>분류</th><th>회신 마감</th><th><span className="hidden">검토</span></th></tr>
            </thead>
            <tbody>
              {[...shown].sort((a, b) => urgency(a).localeCompare(urgency(b))).map((row) => {
                const { request, result, source } = row;
                const view: View = { name: 'review', id: request.id };
                return (
                  <tr key={request.id} className="click" onClick={() => go(view)}>
                    <td className="id">{request.id}</td>
                    <td className="item">{request.item} · {amount(request)}</td>
                    <td>{result.kind === 'exception' && <span className={`chip ${TYPE_TONE[result.type]}`}>{result.type}</span>}</td>
                    <td>{result.reason}</td>
                    <td className="sub">{source}</td>
                    <td><Deadline value={request.deadline} /></td>
                    <td className="go">
                      <button className="link" aria-label={`${request.id} ${request.item} 검토하기`} onClick={(e) => { e.stopPropagation(); go(view); }}>
                        검토하기
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'waiting' && shown.length > 0 && (
        <div className="panel list">
          <table>
            <thead>
              <tr><th>견적 번호</th><th>요청 품목</th><th>보낸 질문</th><th>질문한 시각</th><th><span className="hidden">답변</span></th></tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.request.id}>
                  <td className="id">{row.request.id}</td>
                  <td className="item">{row.request.item} · {amount(row.request)}</td>
                  <td>{state.messages[row.request.id]?.filter((m) => m.from === '담당자').at(-1)?.text}</td>
                  <td className="due">{state.waiting[row.request.id]}</td>
                  <td className="go">
                    <button className="link" aria-label={`${row.request.id} ${row.request.item} 답변 입력`} onClick={() => setAnswering(row)}>답변 입력</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'done' && shown.length > 0 && (
        <div className="panel list">
          <table>
            <thead>
              <tr><th>견적 번호</th><th>요청 품목</th><th>결정</th><th>제안한 품목</th><th>이유</th></tr>
            </thead>
            <tbody>
              {shown.map(({ request }) => {
                const decision = state.decisions[request.id];
                return (
                  <tr key={request.id}>
                    <td className="id">{request.id}</td>
                    <td className="item">{request.item} · {amount(request)}</td>
                    <td><span className={`chip ${decision.outcome === 'approved' ? 'ok' : 'bad'}`}>{decision.outcome === 'approved' ? '승인' : '반려'}</span></td>
                    <td>{decision.offered ?? '없음'}</td>
                    <td className="left">{[decision.reason, decision.memo].filter(Boolean).join(': ') || '요청품과 규격이 같음'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'exception' && standard > 0 && (
        <div className="banner">
          <b>표준 건 {standard}건은 아직 승인되지 않았습니다. {left > 0 ? `표본 ${left}건을 점검해 주세요.` : '점검을 마쳐 승인할 수 있습니다.'}</b>
          <button className="link" onClick={() => go({ name: 'list', tab: 'standard' })}>표준 건 점검하기</button>
        </div>
      )}

      {answering && (
        <AnswerDialog
          row={answering}
          state={state}
          close={() => setAnswering(null)}
          save={(text, specs, place) => {
            act({ type: 'answer', id: answering.request.id, text, specs }, `${answering.request.id} 답변을 저장했습니다. ${place === 'standard' ? '표준 점검' : '예외 판단'}으로 옮겼습니다.`);
            setAnswering(null);
          }}
        />
      )}
    </>
  );
}
