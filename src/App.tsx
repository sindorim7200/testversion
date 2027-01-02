import { useEffect, useReducer, useRef, useState } from 'react';
import { REQUESTS } from './data';
import { appliedRules, initialState, openExceptions, reducer, type Action, type State } from './state';
import { ReviewList } from './ReviewList';
import { ReviewDetail } from './ReviewDetail';
import { RuleImprovement } from './RuleImprovement';
import type { ExceptionType } from './types';

export type View = { name: 'list' } | { name: 'detail'; id: string } | { name: 'rules' };

export function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [view, setView] = useState<View>({ name: 'list' });
  const [filter, setFilter] = useState<ExceptionType | '전체'>('전체');
  const [toast, setToast] = useState<{ text: string; before: State } | null>(null);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // 브라우저의 뒤로 가기로 목록에 돌아올 수 있게 한다.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => setView((event.state as View | null) ?? { name: 'list' });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // 화면이 바뀌면 새 화면의 시작 지점으로 초점을 옮긴다.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus();
  }, [view]);

  const go = (next: View, keepToast = false) => {
    if (!keepToast) setToast(null);
    window.history.pushState(next, '');
    setView(next);
  };

  const act = (action: Action, text: string) => {
    setToast({ text, before: state });
    dispatch(action);
  };

  const rows = openExceptions(state);
  const request = view.name === 'detail' ? REQUESTS.find((r) => r.id === view.id) : undefined;
  const row = rows.find((r) => r.request.id === request?.id);

  return (
    <>
      <header className="top">
        <strong>예외 견적 검토</strong>
        <nav aria-label="화면">
          <button aria-current={view.name !== 'rules' ? 'page' : undefined} onClick={() => go({ name: 'list' })}>
            검토 목록
          </button>
          <button aria-current={view.name === 'rules' ? 'page' : undefined} onClick={() => go({ name: 'rules' })}>
            기준 개선
          </button>
        </nav>
        <span className="chip warn">가상 데이터</span>
      </header>

      <main ref={main} tabIndex={-1}>
        {view.name === 'rules' ? (
          <RuleImprovement state={state} act={act} />
        ) : row ? (
          <ReviewDetail
            key={row.request.id}
            row={row}
            rules={appliedRules(state)}
            waiting={state.outcomes[row.request.id]?.outcome === 'waiting'}
            act={act}
            back={() => go({ name: 'list' })}
            done={() => go({ name: 'list' }, true)}
          />
        ) : (
          <ReviewList
            rows={rows}
            state={state}
            filter={filter}
            setFilter={setFilter}
            open={(id) => go({ name: 'detail', id })}
          />
        )}
      </main>

      <div className="toast-area" role="status">
        {toast && (
          <div className="toast">
            <span>{toast.text}</span>
            <button
              onClick={() => {
                dispatch({ type: 'restore', state: toast.before });
                setToast(null);
              }}
            >
              실행 취소
            </button>
            <button onClick={() => setToast(null)}>닫기</button>
          </div>
        )}
      </div>
    </>
  );
}
