import { REQUESTS } from './data';
import { appliedRules, exceptionsFor, type ExceptionRow, type State } from './state';
import type { ExceptionType } from './types';

export const TYPE_TONE: Record<ExceptionType, string> = {
  '대체품 필요': 'info',
  '규격 누락': 'warn',
  '안전·화학 확인': 'bad',
};

const TYPES = Object.keys(TYPE_TONE) as ExceptionType[];

interface Props {
  rows: ExceptionRow[];
  state: State;
  filter: ExceptionType | '전체';
  setFilter: (filter: ExceptionType | '전체') => void;
  open: (id: string) => void;
}

export function ReviewList({ rows, state, filter, setFilter, open }: Props) {
  const total = exceptionsFor(appliedRules(state)).length;
  const standard = REQUESTS.length - total;
  const done = total - rows.length;
  const shown = filter === '전체' ? rows : rows.filter((row) => row.type === filter);
  const next = rows.find((row) => !state.outcomes[row.request.id])?.request.id;

  return (
    <>
      <h1>오늘 판단할 예외 견적 {rows.length}건</h1>
      <p className="sub">
        전체 {REQUESTS.length}건 중 {standard}건은 표준 건으로 분류되어 이 목록에서 빠졌습니다.
        {done > 0 && ` 예외 ${done}건은 처리했습니다.`}
      </p>

      <div className="filters">
        <div role="group" aria-label="예외 유형">
          {(['전체', ...TYPES] as const).map((type) => (
            <button key={type} aria-pressed={filter === type} onClick={() => setFilter(type)}>
              {type} {type === '전체' ? rows.length : rows.filter((row) => row.type === type).length}
            </button>
          ))}
        </div>
        <span className="sub">회신 마감이 빠른 순</span>
      </div>

      {shown.length === 0 ? (
        <div className="panel empty">
          <h2>{rows.length === 0 ? '판단할 예외 건이 없습니다' : '이 유형의 예외 건이 없습니다'}</h2>
          <p>{rows.length === 0 ? `표준 건은 ${standard}건입니다.` : '다른 유형을 골라 보세요.'}</p>
        </div>
      ) : (
        <div className="panel list">
          <table>
            <thead>
              <tr>
                <th>견적 번호</th><th>요청 품목</th><th>예외 유형</th><th>예외로 본 이유</th><th>회신 마감</th>
                <th><span className="hidden">검토</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ request, type, reason }) => (
                <tr key={request.id} className={request.id === next ? 'next' : ''} onClick={() => open(request.id)}>
                  <td className="id">{request.id}</td>
                  <td className="item">{request.item} · {request.qty.toLocaleString()}{request.unit}</td>
                  <td className="type"><span className={`chip ${TYPE_TONE[type]}`}>{type}</span></td>
                  <td className="reason">
                    {reason}
                    {state.outcomes[request.id]?.outcome === 'waiting' && <span className="chip">고객 답변 대기</span>}
                  </td>
                  <td className={request.deadline.startsWith('오늘') ? 'due today' : 'due'}>{request.deadline}</td>
                  <td className="go">
                    <button
                      className="link"
                      aria-label={`${request.id} ${request.item} 검토하기`}
                      onClick={(event) => {
                        event.stopPropagation();
                        open(request.id);
                      }}
                    >
                      검토하기
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
