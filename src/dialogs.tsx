import { useEffect, useRef, useState } from 'react';
import type { Correction } from '../core/state.ts';
import { MISSED, REJECT, type HistoryItem, type QuoteRow } from '../core/service.ts';
import { api } from './api.ts';
import { amount, Choices, Dialog } from './ui';

export function CorrectionDialog({ row, close, save }: {
  row: QuoteRow;
  close: () => void;
  save: (correction: Correction) => void;
}) {
  const to = row.result.kind === 'standard' ? 'exception' : 'standard';
  const [reason, setReason] = useState<(typeof MISSED)[number] | ''>('');
  const [memo, setMemo] = useState('');
  const [error, setError] = useState('');
  const others = to === 'exception' ? row.peers : 0;

  return (
    <Dialog
      title={to === 'exception' ? '예외 건으로 바꿀까요?' : '표준 건으로 바꿀까요?'}
      sub={`${row.request.id} ${row.request.item} · ${amount(row.request)}`}
      close={close}
      submit={() => (reason ? save({ to, reason, memo }) : setError('놓친 내용을 하나 골라 주세요.'))}
    >
      <Choices legend="시스템이 놓친 내용 (필수)" options={MISSED} value={reason} error={error} onChange={(v) => { setReason(v); setError(''); }} />
      <label className="field">
        메모 (선택)
        <textarea rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </label>
      {others > 0 && (
        <p className="note warn">
          <b>같은 이유로 표준이 된 {others}건도 점검 목록에 넣습니다.</b>
          모두 점검해야 일괄 승인할 수 있습니다.
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={close}>취소</button>
        <button type="submit" className="primary">{to === 'exception' ? '예외 건으로 정정' : '표준 건으로 정정'}</button>
      </div>
    </Dialog>
  );
}

export function RejectDialog({ close, save }: { close: () => void; save: (reason: string, memo: string) => void }) {
  const [reason, setReason] = useState<(typeof REJECT)[number] | ''>('');
  const [memo, setMemo] = useState('');
  const [error, setError] = useState('');
  return (
    <Dialog title="왜 반려하나요?" close={close} submit={() => (reason ? save(reason, memo) : setError('사유를 하나 골라 주세요.'))}>
      <Choices legend="사유 (필수)" options={REJECT} value={reason} error={error} onChange={(v) => { setReason(v); setError(''); }} />
      <label className="field">
        메모 (선택)
        <textarea rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </label>
      <div className="dialog-actions">
        <button type="button" onClick={close}>취소</button>
        <button type="submit" className="danger solid">반려</button>
      </div>
    </Dialog>
  );
}

/** 입력이 잠시 멈추면 실행한다. 그 사이 값이 바뀌면 결과를 버린다. */
export function later(work: (live: () => boolean) => void): () => void {
  let live = true;
  const timer = setTimeout(() => work(() => live), 200);
  return () => { live = false; clearTimeout(timer); };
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

export function QuestionDialog({ initial, close, save }: { initial: string; close: () => void; save: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState('메일은 자동으로 보내지 않습니다. 복사해서 직접 보내 주세요.');
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <Dialog title="고객에게 질문" sub="미리 써 둔 질문입니다. 고쳐 쓸 수 있습니다." close={close} submit={() => text.trim() && save(text.trim())}>
      <label className="field">
        질문
        <textarea ref={field} rows={4} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className="sub" role="status">{status}</p>
      <div className="dialog-actions">
        <button type="button" onClick={close}>취소</button>
        <button
          type="button"
          onClick={async () => {
            if (field.current) setStatus((await copyFrom(field.current)) ? '질문을 복사했습니다.' : '복사하지 못했습니다. 선택된 질문을 직접 복사해 주세요.');
          }}
        >
          질문 복사
        </button>
        <button type="submit" className="primary" disabled={!text.trim()}>답변 대기로 옮기기</button>
      </div>
    </Dialog>
  );
}

const describe = (row: QuoteRow) => (row.result.kind === 'standard' ? '표준 건' : row.result.type);

export function AnswerDialog({ row, close, save }: {
  row: QuoteRow;
  close: () => void;
  save: (text: string, specs: Record<string, string>, place: QuoteRow['place']) => void;
}) {
  const { request, missing: names } = row;
  const [text, setText] = useState('');
  const [specs, setSpecs] = useState<Record<string, string>>({});
  const [after, setAfter] = useState<QuoteRow | null>(null);
  const [error, setError] = useState('');
  const question = row.messages.filter((m) => m.from === '담당자').at(-1)?.text;
  const filled = Object.fromEntries(Object.entries(specs).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));

  // 답변을 고치면 규격을 다시 읽는다.
  useEffect(() => {
    if (!text.trim()) { setSpecs({}); return; }
    return later((live) => api.read(text, names).then((read) => live() && setSpecs(read.specs), () => {}));
  }, [text]);

  // 저장하기 전에 바뀔 분류를 서버에 물어본다.
  const key = JSON.stringify(filled);
  useEffect(() => {
    setAfter(null);
    if (!text.trim()) return;
    return later((live) => api.preview({ type: 'answer', id: request.id, text, specs: filled }).then(
      (next) => { if (live()) { setAfter(next); setError(''); } },
      (e: Error) => live() && setError(e.message),
    ));
  }, [text, key]);

  return (
    <Dialog
      title="고객 답변 입력"
      sub={`${request.id} ${request.item} · ${amount(request)}`}
      close={close}
      submit={() => after && save(text.trim(), filled, after.place)}
    >
      {question && <div className="field">보낸 질문<p className="plain">{question}</p></div>}
      <label className="field">
        받은 답변
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {request.sampleAnswer && !text && (
        <button type="button" className="link" onClick={() => setText(request.sampleAnswer!)}>예시 답변 넣기</button>
      )}
      {names.length > 0 && (
        <>
          <p className="field">답변에서 읽은 규격 <span className="sub">원문과 맞는지 확인해 주세요</span></p>
          <div className="pair tight">
            {names.map((name) => (
              <label key={name} className="field">
                {name}
                <input value={specs[name] ?? ''} onChange={(e) => setSpecs({ ...specs, [name]: e.target.value })} />
              </label>
            ))}
          </div>
        </>
      )}
      <div className="note info" aria-live="polite">
        <small>저장하면 이렇게 바뀝니다</small>
        <b>{after ? `${describe(row)} → ${describe(after)}` : text.trim() ? '확인하는 중' : '답변을 적으면 보여드립니다'}</b>
        {after && <span>{after.result.reason}</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={close}>취소</button>
        <button type="submit" className="primary" disabled={!after}>답변 저장</button>
      </div>
    </Dialog>
  );
}

/** 견적 한 건에 누가 언제 무엇을 했는지 보여준다. */
export function HistoryDialog({ id, close }: { id: string; close: () => void }) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.history(id).then(setItems, (e: Error) => setError(e.message));
  }, [id]);
  return (
    <Dialog title="처리 이력" sub={id} close={close} submit={close}>
      {error && <p className="error" role="alert">{error}</p>}
      {items?.length === 0 && <p className="section">아직 처리한 기록이 없습니다.</p>}
      <ol className="history">
        {items?.map((item) => (
          <li key={item.seq}>
            <small>{item.time} · {item.by} · 기준 버전 {item.version}</small>
            <b className={item.undone ? 'undone' : ''}>{item.title}</b>{item.undone && <span className="chip">취소됨</span>}
            {item.detail && <p>{item.detail}</p>}
            {item.before && <p className="sub">당시 분류: {item.before}</p>}
          </li>
        ))}
      </ol>
      <div className="dialog-actions"><button type="submit">닫기</button></div>
    </Dialog>
  );
}
