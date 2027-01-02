import { useEffect, useState } from 'react';
import type { Command, QuoteRow, View as Data } from '../core/service.ts';
import { api } from './api.ts';
import type { Act, Go } from './App.tsx';
import { later } from './dialogs.tsx';
import { dayLabel } from './ui.tsx';

const SAMPLE_MAIL = '유압호스 40m 필요합니다. 가격 알려주세요. 소형 굴착기의 유압 라인에 씁니다.';
const FIRST_DAY = '2027-01-04';

const dayNumber = (value: string) => Math.round((Date.parse(value) - Date.parse('2027-01-01')) / 864e5) + 1;

export function Intake({ data, act, go }: { data: Data; act: Act; go: Go }) {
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

  const product = data.catalog.find((p) => p.name === name);
  const filled = Object.fromEntries(Object.entries(specs).map(([k, v]) => [k, v.trim()]).filter(([k, v]) => v && !unknown.includes(k)));
  const blank = product?.required.filter((spec) => !filled[spec] && !unknown.includes(spec)) ?? [];
  const count = Number(qty);
  const validDate = date >= FIRST_DAY;
  const ready = !!product && Number.isInteger(count) && count > 0 && validDate && blank.length === 0;

  const missing = blank.length === 0 ? unknown : [];
  const input = { product: name, qty: count, neededDay: validDate ? dayNumber(date) : 0, message, usage, specs: filled };
  const command: Command = { type: 'receive', input };

  // 접수하기 전에 분류와 질문 초안을 서버에 물어본다.
  const [preview, setPreview] = useState<QuoteRow | null>(null);
  const [previewError, setPreviewError] = useState('');
  const key = JSON.stringify(input);
  useEffect(() => {
    setPreview(null);
    setPreviewError('');
    if (!ready) return;
    return later((live) => api.preview(command).then(
      (row) => live() && setPreview(row),
      (e: Error) => live() && setPreviewError(e.message),
    ));
  }, [key, ready]);
  const draft = question ?? preview?.draft ?? '';
  const result = preview?.result;

  const choose = (next: string) => {
    setName(next);
    setSpecs({});
    setUnknown([]);
    setQuestion(null);
  };

  const readMail = async () => {
    try {
      const read = await api.read(mail);
      const found = data.catalog.find((p) => p.name === read.product);
      if (!found) {
        setMailError('원문에서 품목을 찾지 못했습니다. 직접 입력에서 품목을 골라 주세요.');
        return;
      }
      choose(found.name);
      setQty(read.qty ? String(read.qty) : '');
      setMessage(mail.trim());
      setSpecs(read.specs);
      setUnknown(found.required.filter((spec) => !read.specs[spec]));
      setMailError('');
      setMode('direct');
    } catch (error) {
      setMailError((error as Error).message);
    }
  };

  const submit = async () => {
    if (!preview) return;
    const edited = missing.length > 0 && question?.trim() ? question : undefined;
    if (await act({ type: 'receive', input: { ...input, question: edited } }, `${name} 견적 요청을 접수했습니다.`)) {
      go({ name: 'list', tab: preview.place }, true);
    }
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
                    {data.catalog.map((p) => <option key={p.name}>{p.name}</option>)}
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
          {missing.length > 0 && (
            <>
              <p className="note warn"><b>규격 {missing.length}개를 확인해야 합니다</b>{missing.join(', ')}</p>
              {preview && (
                <label className="field">
                  고객에게 보낼 질문
                  <textarea rows={4} value={draft} onChange={(e) => setQuestion(e.target.value)} />
                </label>
              )}
              <p className="sub">질문은 접수한 뒤 담당자가 확인하고 보냅니다.</p>
            </>
          )}
          {result && missing.length === 0 && (
            <p className={`note ${result.kind === 'standard' ? 'info' : 'warn'}`}>
              <b>{result.kind === 'standard' ? '표준 건으로 분류됩니다' : '예외 건으로 분류됩니다'}</b>{result.reason}
            </p>
          )}
          {previewError && <p className="error" role="alert">{previewError}</p>}
          <button className="primary wide" disabled={!preview} onClick={submit}>
            {missing.length > 0 ? '규격 누락 건으로 접수' : '견적 요청 접수'}
          </button>
        </section>
      </div>
    </>
  );
}
