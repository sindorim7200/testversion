import { useRef, useState } from 'react';
import { differingSpecs, draftQuestion } from './classify';
import { ReasonDialog } from './ReasonDialog';
import { TYPE_TONE } from './ReviewList';
import type { Action, ExceptionRow } from './state';
import type { RuleId } from './types';

interface Props {
  row: ExceptionRow;
  rules: ReadonlySet<RuleId>;
  waiting: boolean;
  act: (action: Action, text: string) => void;
  back: () => void;
  /** 판단을 마쳤을 때. 실행 취소 알림을 남긴 채 목록으로 돌아간다. */
  done: () => void;
}

/** 클립보드 권한이 없는 환경에서는 입력란을 선택해 복사한다. */
async function copyFrom(field: HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(field.value);
    return true;
  } catch {
    field.select();
    return document.execCommand('copy');
  }
}

export function ReviewDetail({ row, rules, waiting, act, back, done }: Props) {
  const { request, type, reason } = row;
  const { candidates } = request;
  const [selected, setSelected] = useState(candidates.length > 0 && !candidates[0].weak ? 0 : -1);
  const [source, setSource] = useState<number | null>(null);
  const [question, setQuestion] = useState(() => draftQuestion(request, rules));
  const [copyFailed, setCopyFailed] = useState(false);
  const [dialog, setDialog] = useState<'modified' | 'rejected' | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const choice = candidates[selected];
  const specNames = Object.keys(request.specs);

  const pick = (index: number) => {
    setSelected(index);
    setSource(null);
  };

  const askPanel = (
    <section className="ask">
      <h2><label htmlFor="question">고객에게 확인할 내용</label></h2>
      <p className="sub">미리 써 둔 질문입니다. 고쳐 쓸 수 있습니다.</p>
      <textarea id="question" ref={field} rows={5} value={question} onChange={(e) => setQuestion(e.target.value)} />
      <button
        className="wide"
        disabled={!question.trim()}
        onClick={async () => {
          if (!field.current) return;
          const copied = await copyFrom(field.current);
          setCopyFailed(!copied);
          if (copied) act({ type: 'ask', id: request.id, text: question }, '질문을 복사하고 고객 답변 대기로 바꿨습니다.');
        }}
      >
        질문 복사
      </button>
      <p className="sub" role="status">
        {copyFailed
          ? '복사하지 못했습니다. 선택된 질문을 직접 복사해 주세요.'
          : waiting
            ? '고객 답변을 기다리는 중입니다.'
            : '메일은 자동으로 보내지 않습니다.'}
      </p>
    </section>
  );

  return (
    <div className="detail">
      <button className="link back" onClick={back}>검토 목록으로</button>
      <div className="title">
        <h1>{request.item} · {request.qty.toLocaleString()}{request.unit}</h1>
        <span className={`chip ${TYPE_TONE[type]}`}>{type}</span>
        <span className={request.deadline.startsWith('오늘') ? 'due today' : 'due'}>회신 마감 {request.deadline}</span>
      </div>

      <div className="columns">
        <div className="panel side">
          <section>
            <h2>고객 요청 원문</h2>
            <blockquote>{request.message}</blockquote>
          </section>
          <section>
            <h2>예외로 본 이유</h2>
            <p>{type === '규격 누락' ? `${reason}.` : request.detail}</p>
          </section>
          {candidates.length > 0 && askPanel}
        </div>

        <div className="stack">
          {candidates.length === 0 ? (
            <div className="panel">
              <h2>아직 후보를 고를 수 없습니다</h2>
              <p>{request.detail} 고객 답변을 받으면 후보를 찾을 수 있습니다.</p>
              {askPanel}
            </div>
          ) : (
            <>
              <div className="panel">
                <div className="panel-head">
                  <h2>{type === '안전·화학 확인' ? '승인할 품목 비교' : '대체품 비교'}</h2>
                  <span className="sub">다른 규격만 색으로 표시합니다.</span>
                </div>
                <div className="scroll">
                  <table className="compare">
                    <thead>
                      <tr>
                        <td />
                        <th scope="col"><small>요청품</small>{request.item}</th>
                        {candidates.map((candidate, i) => (
                          <th scope="col" key={candidate.name} className={i === selected ? 'on' : ''}>
                            <button aria-pressed={i === selected} onClick={() => pick(i)}>
                              <small>후보 {i + 1}{i === selected ? ' · 선택됨' : ''}</small>
                              {candidate.name}
                              {candidate.weak && <span className="chip warn">근거 부족</span>}
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {specNames.map((name) => (
                        <tr key={name}>
                          <th scope="row">{name}</th>
                          <td>{request.specs[name]}</td>
                          {candidates.map((candidate, i) => {
                            const different = differingSpecs(request, candidate).includes(name);
                            return (
                              <td key={candidate.name} className={i === selected ? 'on' : ''} onClick={() => pick(i)}>
                                {different
                                  ? <span className="diff">{candidate.specs[name]} <b>다름</b></span>
                                  : candidate.specs[name]}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      <tr>
                        <th scope="row">입고 예정</th>
                        <td>{request.arrival}</td>
                        {candidates.map((c, i) => <td key={c.name} className={i === selected ? 'on' : ''} onClick={() => pick(i)}>{c.arrival}</td>)}
                      </tr>
                      <tr>
                        <th scope="row">{request.unit}당 단가</th>
                        <td>{request.price?.toLocaleString()}원</td>
                        {candidates.map((c, i) => <td key={c.name} className={i === selected ? 'on' : ''} onClick={() => pick(i)}>{c.price.toLocaleString()}원</td>)}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="panel evidence" aria-live="polite">
                {choice ? (
                  <>
                    <h2>후보 {selected + 1}을 {selected === 0 && !choice.weak ? '먼저 제시한 ' : '볼 때 참고할 '}근거</h2>
                    <ul>
                      {choice.evidence.map((item, i) => (
                        <li key={item.text} className={item.caution ? 'caution' : ''}>
                          <span>{item.text}</span>
                          <button className="link" aria-expanded={source === i} onClick={() => setSource(source === i ? null : i)}>
                            {item.source} {source === i ? '닫기' : '보기'}
                          </button>
                          {source === i && <p className="excerpt"><small>{item.source} (가상)</small><mark>{item.excerpt}</mark></p>}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <>
                    <h2>후보를 골라 근거를 확인하세요</h2>
                    <p>판단할 근거가 부족해 후보를 미리 선택하지 않았습니다.</p>
                  </>
                )}
                {request.excluded && <p className="excluded"><b>제외한 품목</b> {request.excluded}</p>}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="actions">
        <span>{choice ? `선택: 후보 ${selected + 1} · ${choice.name}` : candidates.length ? '선택한 후보가 없습니다' : '규격을 확인해야 승인할 수 있습니다'}</span>
        <button className="danger" onClick={() => setDialog('rejected')}>반려</button>
        {candidates.length > 0 && (
          <>
            <button onClick={() => setDialog('modified')}>수정 후 승인</button>
            <button
              className="primary"
              disabled={!choice}
              onClick={() => {
                act({ type: 'decide', id: request.id, outcome: 'approved', choice: choice.name }, `${request.item} 견적을 승인했습니다.`);
                done();
              }}
            >
              {choice ? `후보 ${selected + 1}로 승인` : '후보를 고르세요'}
            </button>
          </>
        )}
      </div>

      {dialog && (
        <ReasonDialog
          mode={dialog}
          candidates={candidates}
          selected={selected}
          close={() => setDialog(null)}
          submit={(result) => {
            act(
              { type: 'decide', id: request.id, outcome: dialog, ...result },
              dialog === 'modified' ? `${request.item} 견적을 수정해 승인했습니다.` : `${request.item} 견적을 반려했습니다.`,
            );
            done();
          }}
        />
      )}
    </div>
  );
}
