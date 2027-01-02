import { useCallback, useEffect, useRef, useState } from 'react';
import { ACTORS, type Command, type QuoteRow, type View as Data } from '../core/service.ts';
import { api, chooseActor, currentActor, DEMO } from './api.ts';
import { Effects } from './Effects.tsx';
import { Intake } from './Intake.tsx';
import { QuoteList } from './QuoteList.tsx';
import { Results } from './Results.tsx';
import { Review } from './Review.tsx';
import { Rules } from './Rules.tsx';

export type Tab = QuoteRow['place'];
export type View =
  | { name: 'intake' }
  | { name: 'list'; tab: Tab }
  | { name: 'review'; id: string }
  | { name: 'results' }
  | { name: 'rules' }
  | { name: 'effects' };

/** 서버에 저장하고 알림을 띄운다. 저장했으면 true를 돌려준다. */
export type Act = (command: Command, text: string, seconds?: number) => Promise<boolean>;
export type Go = (view: View, keepToast?: boolean) => void;

interface Toast {
  text: string;
  undo?: number;
  failed?: boolean;
}

const START: View = { name: 'list', tab: 'exception' };
const MENU: { label: string; view: View }[] = [
  { label: '요청 접수', view: { name: 'intake' } },
  { label: '견적 목록', view: START },
  { label: '결과 기록', view: { name: 'results' } },
  { label: '기준 개선', view: { name: 'rules' } },
  { label: '효과 측정', view: { name: 'effects' } },
];
const CHECK_EVERY = 4000;

export function App() {
  const [data, setData] = useState<Data | null>(null);
  const [failure, setFailure] = useState('');
  const [actor, setActor] = useState(currentActor);
  const [view, setView] = useState<View>(START);
  const [toast, setToast] = useState<Toast | null>(null);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const revision = useRef<number | undefined>(undefined);
  const busy = useRef(false);
  /** 방금 이 화면에서 처리한 견적. 내가 한 일을 남이 한 일로 알리지 않으려고 기억한다. */
  const own = useRef('');

  const refresh = useCallback(async () => {
    try {
      const next = await api.view(revision.current);
      if (next && next.revision >= (revision.current ?? 0)) {
        revision.current = next.revision;
        setData(next);
      }
      setFailure('');
    } catch (error) {
      setFailure((error as Error).message);
    }
  }, []);

  // 다른 사람이 처리한 내용도 보이도록 주기적으로 다시 확인한다.
  useEffect(() => {
    void refresh();
    if (DEMO) return;
    const timer = setInterval(() => {
      if (!document.hidden && !busy.current) void refresh();
    }, CHECK_EVERY);
    return () => clearInterval(timer);
  }, [refresh]);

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
  const go: Go = (next, keepToast = false) => {
    if (!keepToast) setToast(null);
    window.history.pushState(next, '');
    setView(next);
  };

  /** 한 번에 하나씩 보내고, 실패하면 이유를 알린 뒤 최신 내용을 다시 받는다. */
  const send = async (work: () => Promise<Toast>): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    try {
      const done = await work();
      await refresh();
      setToast(done);
      return true;
    } catch (error) {
      await refresh();
      setToast({ text: (error as Error).message, failed: true });
      return false;
    } finally {
      busy.current = false;
    }
  };

  const act: Act = (command, text, seconds) => send(async () => {
    own.current = 'id' in command ? command.id : '';
    const { seq } = await api.act(command, revision.current ?? 0, seconds);
    // 기준은 버전에서 되돌린다.
    return { text, undo: command.type === 'rule' || command.type === 'revertRules' ? undefined : seq };
  });

  // 보고 있던 견적을 다른 사람이 처리하면 목록으로 돌아가고 이유를 알린다.
  const row = view.name === 'review' ? data?.rows.find((r) => r.request.id === view.id) : undefined;
  const moved = row && row.place !== 'exception' ? row.request.id : undefined;
  useEffect(() => {
    if (moved && moved !== own.current) setToast({ text: `${moved}의 상태가 바뀌었습니다. 처리 이력에서 확인해 주세요.` });
  }, [moved]);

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
        <span className="chip warn">{DEMO ? '가상 데이터 · 저장 안 됨' : '가상 데이터'}</span>
        <label className="actor">
          <span className="hidden">사용자</span>
          <select value={actor} onChange={(e) => { chooseActor(e.target.value); setActor(e.target.value); setToast(null); }}>
            {ACTORS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
      </header>

      {failure && data && <p className="offline" role="alert">{failure} 저장된 마지막 내용을 보고 있습니다.</p>}

      <main ref={main} tabIndex={-1}>
        {!data && (
          <div className="panel empty">
            <h1>{failure ? '견적을 불러오지 못했습니다' : '견적을 불러오는 중입니다'}</h1>
            {failure && <><p>{failure}</p><button className="after" onClick={() => void refresh()}>다시 시도</button></>}
          </div>
        )}
        {data && view.name === 'intake' && <Intake data={data} act={act} go={go} />}
        {data && view.name === 'results' && <Results data={data} act={act} />}
        {data && view.name === 'rules' && <Rules data={data} act={act} manager={ACTORS.some((a) => a.id === actor && a.manager)} />}
        {data && view.name === 'effects' && <Effects revision={data.revision} act={act} />}
        {data && view.name === 'list' && <QuoteList data={data} tab={view.tab} act={act} go={go} />}
        {data && row && (row.place === 'exception'
          ? <Review key={row.request.id} row={row} act={act} go={go} />
          : <QuoteList data={data} tab={row.place} act={act} go={go} />)}
      </main>

      <div className="toast-area" role="status">
        {toast && (
          <div className={`toast ${toast.failed ? 'failed' : ''}`}>
            <span>{toast.text}</span>
            {toast.undo !== undefined && (
              <button onClick={() => void send(async () => { await api.undo(toast.undo!); return { text: '실행을 취소했습니다.' }; })}>실행 취소</button>
            )}
            <button onClick={() => setToast(null)}>닫기</button>
          </div>
        )}
      </div>
    </>
  );
}
