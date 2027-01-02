import { useState } from 'react';
import type { Act, View } from './App';
import { differingSpecs, draftQuestion } from './classify';
import { CorrectionDialog, QuestionDialog, RejectDialog } from './dialogs';
import { appliedRules, candidatesOf, type Row, type State } from './state';
import { amount, Deadline, TYPE_TONE } from './ui';

const WHY = ['사용 조건에 맞음', '납기를 맞출 수 있음', '가격이 맞음', '기타'] as const;

interface Props {
  row: Row;
  state: State;
  act: Act;
  go: (view: View, keepToast?: boolean) => void;
}

export function Review({ row, state, act, go }: Props) {
  const { request, result, source } = row;
  const candidates = candidatesOf(row);
  const [selected, setSelected] = useState(-1);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [why, setWhy] = useState<string>('');
  const [showSource, setShowSource] = useState(false);
  const [dialog, setDialog] = useState<'ask' | 'reject' | 'correct' | null>(null);

  const choice = candidates[selected];
  const messages = state.messages[request.id] ?? [];
  const list: View = { name: 'list', tab: 'exception' };
  const needsWhy = !!choice && differingSpecs(request, choice).length > 0;
  const unconfirmed = choice ? choice.confirms.length - confirmed.length : 0;
  const blocked = !choice ? '후보를 고르세요'
    : unconfirmed > 0 ? `확인할 내용이 ${unconfirmed}개 남음`
      : needsWhy && !why ? '고른 이유를 남겨 주세요' : '';

  // 시스템이 본 이유에는 자세한 설명이 따로 있다. 직원이 정정한 건은 남긴 이유를 그대로 보여준다.
  const explanation = source === '직원 정정' ? result.reason
    : candidates.length === 0 ? `${result.reason}. ${request.detail}` : request.detail || result.reason;

  const pick = (index: number) => {
    if (index === selected) return;
    setSelected(index);
    setConfirmed([]);
    setWhy('');
    setShowSource(false);
  };
  const cell = (index: number) => (index === selected ? 'on' : '');

  return (
    <div className="with-actions">
      <button className="link" onClick={() => go(list)}>견적 목록으로</button>
      <div className="title">
        <h1>{request.item} · {amount(request)}</h1>
        {result.kind === 'exception' && <span className={`chip ${TYPE_TONE[result.type]}`}>{result.type}</span>}
        <span className="sub">{source}</span>
        {source === '시스템 분류' && !request.controlled && candidates.length > 0 && (
          <button className="link" onClick={() => setDialog('correct')}>분류 정정</button>
        )}
        <span className="end">회신 마감 <Deadline value={request.deadline} /></span>
      </div>

      <div className="columns">
        <aside className="panel side">
          <section><h2>고객 요청 원문</h2><blockquote>{request.message}</blockquote></section>
          <section>
            <h2>예외로 본 이유</h2>
            <p>{explanation}</p>
          </section>
          <section>
            <h2>질문과 답변</h2>
            {messages.length === 0 && <p className="sub">아직 주고받은 내용이 없습니다.</p>}
            {messages.map((m, i) => <p key={i} className={`message ${m.from === '고객' ? 'customer' : ''}`}><small>{m.from}</small>{m.text}</p>)}
          </section>
        </aside>

        <div className="stack">
          {candidates.length === 0 ? (
            <section className="panel">
              <h2>아직 후보를 고를 수 없습니다</h2>
              <p>빠진 규격을 고객에게 물어보고 답변을 입력하면 다시 분류합니다.</p>
              <button className="primary after" onClick={() => setDialog('ask')}>고객에게 질문</button>
            </section>
          ) : (
            <>
              <section className="panel">
                <div className="between">
                  <h2>{candidates[0].name === '요청품 그대로' ? '승인할 품목 비교' : '대체품 비교'}</h2>
                  <span className="sub">규격 차이가 적은 순이며 추천 순서가 아닙니다.</span>
                </div>
                <div className="scroll">
                  <table className="compare">
                    <thead>
                      <tr>
                        <td />
                        <th scope="col"><small>요청품</small>{request.item}</th>
                        {candidates.map((c, i) => (
                          <th scope="col" key={c.name} className={cell(i)}>
                            <label>
                              <input type="radio" name="candidate" checked={i === selected} onChange={() => pick(i)} />
                              <span><small>후보 {i + 1}{i === selected && ' · 선택됨'}</small>{c.name}</span>
                            </label>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(request.specs).map(([name, value]) => (
                        <tr key={name}>
                          <th scope="row">{name}</th>
                          <td>{value}</td>
                          {candidates.map((c, i) => (
                            <td key={c.name} className={cell(i)}>
                              {c.specs[name] === value ? value : <span className="diff">{c.specs[name] ?? '자료 없음'} <b>다름</b></span>}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr><th scope="row">입고 예정</th><td>{request.arrival}</td>{candidates.map((c, i) => <td key={c.name} className={cell(i)}>{c.arrival}</td>)}</tr>
                      <tr><th scope="row">{request.unit}당 단가</th><td>{request.price.toLocaleString()}원</td>{candidates.map((c, i) => <td key={c.name} className={cell(i)}>{c.price.toLocaleString()}원</td>)}</tr>
                    </tbody>
                  </table>
                </div>
                {request.excluded && <p className="excluded"><b>제외한 품목</b>{request.excluded}</p>}
              </section>

              <section className="panel" aria-live="polite">
                {!choice ? (
                  <>
                    <h2>후보를 고르면 근거를 볼 수 있습니다</h2>
                    <p>시스템은 후보를 미리 선택하지 않습니다. 규격 차이를 보고 직접 골라 주세요.</p>
                  </>
                ) : (
                  <>
                    <div className="between">
                      <h2>후보 {selected + 1}의 근거</h2>
                      <button className="link" aria-expanded={showSource} onClick={() => setShowSource(!showSource)}>{showSource ? '출처 닫기' : '출처 보기'}</button>
                    </div>
                    <ul className="evidence">
                      {choice.evidence.map((e) => (
                        <li key={e.text}>{e.text}{showSource && <p className="excerpt"><small>{e.source} (가상)</small><mark>{e.excerpt}</mark></p>}</li>
                      ))}
                    </ul>
                    <div className="section" role="group" aria-labelledby="confirm-title">
                      <b id="confirm-title">승인하려면 모두 확인해 주세요</b>
                      {choice.confirms.map((text) => (
                        <label key={text} className="check">
                          <input type="checkbox" checked={confirmed.includes(text)} onChange={(e) => setConfirmed(e.target.checked ? [...confirmed, text] : confirmed.filter((t) => t !== text))} />
                          {text}
                        </label>
                      ))}
                    </div>
                    {needsWhy && (
                      <div className="why" role="group" aria-label="고른 이유">
                        <b>고른 이유</b>
                        {WHY.map((text) => <button key={text} aria-pressed={why === text} onClick={() => setWhy(text)}>{text}</button>)}
                      </div>
                    )}
                  </>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      <div className="actions">
        <span>{choice ? `선택: 후보 ${selected + 1} · ${choice.name}` : candidates.length ? '선택한 후보가 없습니다' : '규격을 확인해야 승인할 수 있습니다'}</span>
        <button className="danger" onClick={() => setDialog('reject')}>반려</button>
        {candidates.length > 0 && (
          <>
            <button onClick={() => setDialog('ask')}>고객에게 질문</button>
            <button
              className="primary"
              disabled={!!blocked}
              onClick={() => {
                act({ type: 'decide', id: request.id, decision: { outcome: 'approved', offered: choice.name, reason: why || undefined } }, `${request.item} 견적을 승인했습니다.`);
                go(list, true);
              }}
            >
              {blocked || `후보 ${selected + 1}로 승인`}
            </button>
          </>
        )}
      </div>

      {dialog === 'ask' && (
        <QuestionDialog
          initial={draftQuestion(request, appliedRules(state))}
          close={() => setDialog(null)}
          save={(text) => {
            act({ type: 'ask', id: request.id, text }, `${request.id}을 고객 답변 대기로 옮겼습니다.`);
            go(list, true);
          }}
        />
      )}
      {dialog === 'reject' && (
        <RejectDialog
          close={() => setDialog(null)}
          save={(reason, memo) => {
            act({ type: 'decide', id: request.id, decision: { outcome: 'rejected', reason, memo } }, `${request.item} 견적을 반려했습니다.`);
            go(list, true);
          }}
        />
      )}
      {dialog === 'correct' && (
        <CorrectionDialog
          row={row}
          state={state}
          close={() => setDialog(null)}
          save={(correction) => {
            act({ type: 'correct', id: request.id, correction }, `${request.id}을 표준 건으로 정정했습니다. 표준 점검으로 옮겼습니다.`);
            go(list, true);
          }}
        />
      )}
    </div>
  );
}
