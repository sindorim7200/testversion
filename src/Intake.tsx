import { useState } from 'react';
import type { Act, View } from './App';
import { classify, missingSpecs, questionFor, readSpecs } from './classify';
import { CATALOG } from './data';
import { appliedRules, type State } from './state';
import type { QuoteRequest } from './types';
import { dayLabel } from './ui';

const SAMPLE_MAIL = '유압호스 40m 필요합니다. 가격 알려주세요. 소형 굴착기의 유압 라인에 씁니다.';
const FIRST_DAY = '2027-01-04';

const dayNumber = (value: string) => Math.round((Date.parse(value) - Date.parse('2027-01-01')) / 864e5) + 1;

export function Intake({ state, act, go }: { state: State; act: Act; go: (view: View, keepToast?: boolean) => void }) {
  const [mode, setMode] = useState<'direct' | 'mail'>('direct');
  const [mail, setMail] = useState('');
  const [mailError, setMailError] = useState('');
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [date, setDate] = useState('2027-01-12');
  const [message, setMessage] = useState('');
  const [usage, setUsage] = useState('');
  const [specs, setSpecs] = useState<Record<string, string>>({});
  const [unknown, setUnknown] = useState<string[]>([]);
  const [question, setQuestion] = useState<string | null>(null);

  const product = CATALOG.find((p) => p.name === name);
  const filled = Object.fromEntries(Object.entries(specs).map(([k, v]) => [k, v.trim()]).filter(([k, v]) => v && !unknown.includes(k)));
  const blank = product?.required.filter((spec) => !filled[spec] && !unknown.includes(spec)) ?? [];
  const count = Number(qty);
  const validDate = date >= FIRST_DAY;
  const ready = !!product && Number.isInteger(count) && count > 0 && validDate && blank.length === 0;

  const number = Math.max(130, ...state.requests.map((r) => Number(r.id.slice(3)))) + 1;
  const request: QuoteRequest | undefined = product && {
    id: `Q-0${number}`,
    category: product.name,
    item: product.name,
    qty: count,
    unit: product.unit,
    specs: filled,
    required: product.required,
    stock: product.stock,
    restockDay: 6,
    neededDay: validDate ? dayNumber(date) : 0,
    deadline: '내일 12:00',
    message: message.trim() || `${product.name} ${qty}${product.unit} 견적 부탁드립니다.`,
    detail: usage.trim() ? `고객이 적은 용도: ${usage.trim()}` : '',
    price: product.price,
    arrival: count <= product.stock ? '내일' : '수요일',
    candidates: [],
  };
  const missing = request ? missingSpecs(request) : [];
  const draft = question ?? (product ? questionFor(product.name, missing) : '');
  const result = request && ready ? classify(request, appliedRules(state)) : undefined;

  const choose = (next: string) => {
    setName(next);
    setSpecs({});
    setUnknown([]);
    setQuestion(null);
  };

  const readMail = () => {
    const found = CATALOG.find((p) => mail.replace(/\s/g, '').includes(p.name));
    if (!found) {
      setMailError('원문에서 품목을 찾지 못했습니다. 직접 입력에서 품목을 골라 주세요.');
      return;
    }
    const amount = new RegExp(`([\\d,]+)\\s*${found.unit}(?![a-zA-Z])`).exec(mail);
    const read = readSpecs(mail, found.required);
    choose(found.name);
    setQty(amount ? amount[1].replace(/,/g, '') : '');
    setMessage(mail.trim());
    setSpecs(read);
    setUnknown(found.required.filter((spec) => !read[spec]));
    setMailError('');
    setMode('direct');
  };

  const submit = () => {
    if (!request || !result) return;
    const saved = { ...request, question: missing.length > 0 ? draft : undefined };
    act({ type: 'receive', request: saved }, `${saved.id} 견적 요청을 접수했습니다.`);
    go({ name: 'list', tab: result.kind }, true);
  };

  return (
    <>
      <h1>견적 요청 접수</h1>
      <p className="sub">품목을 고르면 견적에 꼭 필요한 규격을 바로 확인합니다.</p>
      <div className="columns intake">
        <section className="panel form">
          <div className="modes" role="group" aria-label="접수 방법">
            <button aria-pressed={mode === 'direct'} onClick={() => setMode('direct')}>직접 입력</button>
            <button aria-pressed={mode === 'mail'} onClick={() => setMode('mail')}>메일 붙여넣기</button>
          </div>

          {mode === 'mail' ? (
            <>
              <label className="field">
                메일 원문
                <textarea rows={7} value={mail} onChange={(e) => { setMail(e.target.value); setMailError(''); }} />
              </label>
              {!mail && <button className="link" onClick={() => setMail(SAMPLE_MAIL)}>예시 메일 넣기</button>}
              {mailError && <p className="error" role="alert">{mailError}</p>}
              <button className="primary" disabled={!mail.trim()} onClick={readMail}>원문에서 읽어 채우기</button>
              <p className="sub">읽은 내용은 접수하기 전에 고칠 수 있습니다.</p>
            </>
          ) : (
            <>
              <div className="grid3">
                <label className="field">
                  품목
                  <select value={name} onChange={(e) => choose(e.target.value)}>
                    <option value="">품목을 고르세요</option>
                    {CATALOG.map((p) => <option key={p.name}>{p.name}</option>)}
                  </select>
                </label>
                <label className="field">
                  수량{product && ` (${product.unit})`}
                  <input type="number" min="1" step="1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
                </label>
                <label className="field">
                  필요한 날짜
                  <input type="date" min={FIRST_DAY} value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
              </div>
              <label className="field">
                요청 내용 (선택)
                <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} />
              </label>
              {product && (
                <div className="section">
                  <h2>{product.name}에 꼭 필요한 규격</h2>
                  <p className="sub">모르는 규격은 ‘모름’을 고르고 접수할 수 있습니다.</p>
                  <div className="pair tight">
                    {product.required.map((spec) => (
                      <div className="spec" key={spec}>
                        <label className="field">
                          {spec}
                          <input
                            placeholder={`예: ${product.examples[spec]}`}
                            disabled={unknown.includes(spec)}
                            value={unknown.includes(spec) ? '' : specs[spec] ?? ''}
                            onChange={(e) => { setSpecs({ ...specs, [spec]: e.target.value }); setQuestion(null); }}
                          />
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            aria-label={`${spec} 모름`}
                            checked={unknown.includes(spec)}
                            onChange={(e) => {
                              setUnknown(e.target.checked ? [...unknown, spec] : unknown.filter((s) => s !== spec));
                              setQuestion(null);
                            }}
                          />
                          모름
                        </label>
                      </div>
                    ))}
                  </div>
                  {unknown.length > 0 && (
                    <label className="field">
                      사용하는 설비나 용도 (선택)
                      <input value={usage} onChange={(e) => setUsage(e.target.value)} />
                    </label>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        <section className="panel">
          <h2>접수 전 확인</h2>
          <dl>
            <div><dt>품목</dt><dd>{name || '아직 고르지 않음'}</dd></div>
            <div><dt>수량</dt><dd>{count > 0 ? `${count.toLocaleString()}${product?.unit ?? ''}` : '아직 적지 않음'}</dd></div>
            <div><dt>필요한 날짜</dt><dd>{validDate ? dayLabel(dayNumber(date)) : '1월 4일 이후로 골라 주세요'}</dd></div>
          </dl>
          {blank.length > 0 && <p className="note warn"><b>규격을 적거나 ‘모름’을 골라 주세요</b>{blank.join(', ')}</p>}
          {blank.length === 0 && missing.length > 0 && (
            <>
              <p className="note warn"><b>규격 {missing.length}개를 확인해야 합니다</b>{missing.join(', ')}</p>
              <label className="field">
                고객에게 보낼 질문
                <textarea rows={4} value={draft} onChange={(e) => setQuestion(e.target.value)} />
              </label>
              <p className="sub">질문은 접수한 뒤 담당자가 확인하고 보냅니다.</p>
            </>
          )}
          {result && missing.length === 0 && (
            <p className={`note ${result.kind === 'standard' ? 'info' : 'warn'}`}>
              <b>{result.kind === 'standard' ? '표준 건으로 분류됩니다' : '예외 건으로 분류됩니다'}</b>{result.reason}
            </p>
          )}
          <button className="primary wide" disabled={!ready} onClick={submit}>
            {missing.length > 0 && blank.length === 0 ? '규격 누락 건으로 접수' : '견적 요청 접수'}
          </button>
        </section>
      </div>
    </>
  );
}
