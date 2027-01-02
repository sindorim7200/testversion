import { useEffect, useRef, type ReactNode } from 'react';
import type { ExceptionType } from '../core/types.ts';

export const TYPE_TONE: Record<ExceptionType, string> = {
  '대체품 필요': 'info',
  '규격 누락': 'warn',
  '안전·화학 확인': 'bad',
  '직원 정정': '',
};

export const amount = (request: { qty: number; unit: string }) => `${request.qty.toLocaleString()}${request.unit}`;

/** 2027년 1월 1일을 1로 센 날짜를 사람이 읽는 날짜로 바꾼다. */
export function dayLabel(day: number): string {
  const date = new Date(2027, 0, day);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

export function Deadline({ value }: { value: string }) {
  return <span className={value.startsWith('오늘') ? 'due today' : 'due'}>{value}</span>;
}

interface ChoicesProps<T extends string> {
  legend: string;
  options: readonly T[];
  value: T | '';
  onChange: (value: T) => void;
  columns?: 2 | 3;
  error?: string;
  disabled?: readonly T[];
}

export function Choices<T extends string>({ legend, options, value, onChange, columns = 2, error, disabled = [] }: ChoicesProps<T>) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className={`choices of${columns}`}>
        {options.map((option) => (
          <label key={option} className={value === option ? 'on' : ''}>
            <input type="radio" name={legend} checked={value === option} disabled={disabled.includes(option)} onChange={() => onChange(option)} />
            {option}
          </label>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}

export function Dialog({ title, sub, close, submit, children }: {
  title: string;
  sub?: string;
  close: () => void;
  submit: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); close(); }}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <h2 id="dialog-title">{title}</h2>
        {sub && <p className="sub">{sub}</p>}
        {children}
      </form>
    </dialog>
  );
}

/** 견적을 보고 있던 시간(초). 다른 탭을 보는 동안은 세지 않는다. */
export function useReviewTime(id: string): () => number {
  const time = useRef({ total: 0, since: 0 });
  useEffect(() => {
    const now = time.current;
    now.total = 0;
    now.since = document.hidden ? 0 : Date.now();
    const onChange = () => {
      if (document.hidden) {
        if (now.since) now.total += Date.now() - now.since;
        now.since = 0;
      } else {
        now.since = Date.now();
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [id]);
  return () => {
    const { total, since } = time.current;
    return (total + (since ? Date.now() - since : 0)) / 1000;
  };
}
