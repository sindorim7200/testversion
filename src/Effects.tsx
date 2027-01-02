import { useEffect, useState } from 'react';
import type { Measure, Metrics } from '../core/service.ts';
import { api } from './api.ts';
import type { Act } from './App.tsx';

const ENOUGH = 5;
const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '기록 없음');
const time = ({ minutes }: Measure) => (minutes === undefined ? '기록 없음' : minutes < 1 ? '1분 미만' : `${minutes}분`);

export function Effects({ revision, act }: { revision: number; act: Act }) {
  const [data, setData] = useState<Metrics | null>(null);
  const [error, setError] = useState('');
  const [minutes, setMinutes] = useState('');
  const [memo, setMemo] = useState('');

  useEffect(() => {
    api.metrics().then((next) => { setData(next); setError(''); }, (e: Error) => setError(e.message));
  }, [revision]);

  if (!data) return <h1>{error || '기록을 계산하는 중입니다'}</h1>;
  const { review, baseline } = data;
  const comparable = review.count >= ENOUGH && baseline.count >= ENOUGH;
  const gap = Math.round(((baseline.minutes ?? 0) - (review.minutes ?? 0)) * 10) / 10;

  return (
    <>
      <h1>효과 측정</h1>
      <p className="sub">이 화면에서 처리한 기록만 셉니다. 실행 취소한 기록은 뺍니다.</p>
      <div className="figures">
        <section className="panel">
          <h2>예외 건 검토 시간</h2>
          <p className="figure">{time(review)}</p>
          <p className="sub">승인하거나 반려한 {review.count}건의 중앙값입니다. 화면을 벗어난 시간은 뺍니다.</p>
        </section>
        <section className="panel">
          <h2>표준 건 점검 시간</h2>
          <p className="figure">{time(data.check)}</p>
          <p className="sub">직접 점검한 {data.check.count}건의 중앙값입니다.</p>
        </section>
        <section className="panel">
          <h2>분류 정정 비율</h2>
          <p className="figure">{percent(data.corrected, data.seen)}</p>
          <p className="sub">사람이 직접 본 {data.seen}건 중 {data.corrected}건을 정정했습니다.</p>
        </section>
        <section className="panel">
          <h2>대체품 채택률</h2>
          <p className="figure">{percent(data.accepted, data.answered)}</p>
          <p className="sub">
            채택 여부를 아는 {data.answered}건 중 {data.accepted}건을 고객이 받아들였습니다.{data.unknown > 0 && ` 확인 못 한 ${data.unknown}건은 뺐습니다.`}
          </p>
        </section>
      </div>

      <div className="columns effects">
        <section className="panel">
          <h2>기존 방식과 비교</h2>
          <div className="pair">
            <div className="box"><small>기존 방식 · {baseline.count}건</small><p className="figure">{time(baseline)}</p></div>
            <div className="box new"><small>이 화면의 예외 검토 · {review.count}건</small><p className="figure">{time(review)}</p></div>
          </div>
          <p>
            {comparable
              ? gap === 0 ? '두 방식의 중앙값이 같습니다.' : `이 화면의 중앙값이 ${Math.abs(gap)}분 ${gap > 0 ? '짧습니다' : '깁니다'}.`
              : `두 방식을 각각 ${ENOUGH}건 이상 기록하면 비교합니다.`}
          </p>
          <p className="sub">견적의 난이도가 비슷해야 공정한 비교가 됩니다.</p>
          {data.baselines.length > 0 && (
            <ul className="history">
              {data.baselines.slice(0, 5).map((b, i) => <li key={i}><small>{b.time} · {b.by}</small><b>{b.minutes}분</b>{b.memo && <p>{b.memo}</p>}</li>)}
            </ul>
          )}
        </section>
        <form
          className="panel"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await act({ type: 'baseline', minutes: Number(minutes), memo }, '기존 방식의 시간을 기록했습니다.')) {
              setMinutes('');
              setMemo('');
            }
          }}
        >
          <h2>기존 방식으로 처리한 시간 기록</h2>
          <p className="sub">예외 건 하나를 기존 방식으로 검토하는 데 걸린 시간을 직접 재서 적어 주세요.</p>
          <label className="field">
            걸린 시간(분)
            <input type="number" min="0.1" max="1440" step="0.1" required value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
          <label className="field">
            어떤 견적이었나요? (선택)
            <input value={memo} onChange={(e) => setMemo(e.target.value)} />
          </label>
          <div className="dialog-actions"><button type="submit" className="primary" disabled={!(Number(minutes) > 0)}>시간 기록</button></div>
        </form>
      </div>
    </>
  );
}
