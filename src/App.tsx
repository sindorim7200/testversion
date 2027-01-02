import { useEffect, useReducer, useRef, useState } from 'react';
import { Intake } from './Intake';
import { QuoteList } from './QuoteList';
import { Results } from './Results';
import { Review } from './Review';
import { Rules } from './Rules';
import { initialState, reducer, rowFor, type Action, type Row, type State } from './state';

export type Tab = Row['place'];
export type View =
  | { name: 'intake' }
  | { name: 'list'; tab: Tab }
  | { name: 'review'; id: string }
  | { name: 'results' }
  | { name: 'rules' };

/** 상태를 바꾸고, 실행 취소할 수 있는 알림을 띄운다. */
export type Act = (action: Action, text: string) => void;

const START: View = { name: 'list', tab: 'exception' };
const MENU: { label: string; view: View }[] = [
  { label: '요청 접수', view: { name: 'intake' } },
  { label: '견적 목록', view: START },
  { label: '결과 기록', view: { name: 'results' } },
  { label: '기준 개선', view: { name: 'rules' } },
];

export function App() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [view, setView] = useState<View>(START);
  const [toast, setToast] = useState<{ text: string; before: State } | null>(null);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // 브라우저의 뒤로 가기로 이전 화면에 돌아올 수 있게 한다.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => setView((event.state as View | null) ?? START);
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
    main.current?.focus({ preventScroll: true });
  }, [view]);

  /** keepToast: 방금 한 일을 취소할 수 있도록 알림을 남긴 채 이동한다. */
  const go = (next: View, keepToast = false) => {
    if (!keepToast) setToast(null);
    window.history.pushState(next, '');
    setView(next);
  };

  const act: Act = (action, text) => {
    setToast({ text, before: state });
    dispatch(action);
  };

  const original = view.name === 'review' ? state.requests.find((r) => r.id === view.id) : undefined;
  const row = original && rowFor(state, original);
  const menu = view.name === 'review' ? 'list' : view.name;

  return (
    <>
      <header className="top">
        <strong>견적 검토</strong>
        <nav aria-label="화면">
          {MENU.map((item) => (
            <button key={item.label} aria-current={item.view.name === menu ? 'page' : undefined} onClick={() => go(item.view)}>
              {item.label}
            </button>
          ))}
        </nav>
        <span className="chip warn">가상 데이터</span>
      </header>

      <main ref={main} tabIndex={-1}>
        {view.name === 'intake' && <Intake state={state} act={act} go={go} />}
        {view.name === 'results' && <Results state={state} act={act} />}
        {view.name === 'rules' && <Rules state={state} act={act} />}
        {view.name === 'list' && <QuoteList state={state} tab={view.tab} act={act} go={go} />}
        {row && (row.place === 'exception'
          ? <Review key={row.request.id} row={row} state={state} act={act} go={go} />
          : <QuoteList state={state} tab={row.place} act={act} go={go} />)}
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
