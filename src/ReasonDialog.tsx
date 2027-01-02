import { useEffect, useRef, useState } from 'react';
import type { Candidate } from './types';

const REASONS = ['사용 조건이 맞지 않음', '규격을 잘못 읽음', '납기 때문에 변경', '가격 때문에 변경', '고객이 선호함', '기타'];

interface Props {
  mode: 'modified' | 'rejected';
  candidates: Candidate[];
  selected: number;
  close: () => void;
  submit: (result: { choice?: string; reason: string; memo: string }) => void;
}

export function ReasonDialog({ mode, candidates, selected, close, submit }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const others = candidates.filter((_, i) => i !== selected);
  const [choice, setChoice] = useState(others[0]?.name ?? '');
  const [reason, setReason] = useState('');
  const [memo, setMemo] = useState('');
  const [error, setError] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="reason-title" onCancel={(e) => { e.preventDefault(); close(); }}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!reason) {
            setError(true);
            dialog.current?.querySelector<HTMLInputElement>('input[type=radio]')?.focus();
            return;
          }
          submit({ choice: mode === 'modified' ? choice : undefined, reason, memo });
        }}
      >
        <h2 id="reason-title">{mode === 'modified' ? '무엇을 고쳐 승인하나요?' : '왜 반려하나요?'}</h2>
        <p className="sub">남긴 사유는 기준을 개선하는 데 쓰입니다.</p>

        {mode === 'modified' && (
          <label className="field">
            바꾼 후보
            <select value={choice} onChange={(e) => setChoice(e.target.value)}>
              {others.map((candidate) => (
                <option key={candidate.name} value={candidate.name}>
                  후보 {candidates.indexOf(candidate) + 1} · {candidate.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <fieldset aria-describedby={error ? 'reason-error' : undefined}>
          <legend>사유 (필수)</legend>
          <div className="reasons">
            {REASONS.map((text) => (
              <label key={text} className={reason === text ? 'on' : ''}>
                <input type="radio" name="reason" checked={reason === text} onChange={() => { setReason(text); setError(false); }} />
                {text}
              </label>
            ))}
          </div>
          {error && <p id="reason-error" className="error" role="alert">사유를 하나 골라 주세요.</p>}
        </fieldset>

        <label className="field">
          메모 (선택)
          <textarea rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
        </label>

        <div className="dialog-actions">
          <button type="button" onClick={close}>취소</button>
          <button type="submit" className={mode === 'modified' ? 'primary' : 'danger solid'}>
            {mode === 'modified' ? '수정 승인' : '반려'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
