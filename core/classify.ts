import type { Candidate, Classification, QuoteRequest, RuleId } from './types.ts';

/** 요청 규격과 값이 다른 규격의 이름 */
export function differingSpecs(request: QuoteRequest, candidate: Candidate): string[] {
  return Object.keys(request.specs).filter((key) => candidate.specs[key] !== request.specs[key]);
}

export function missingSpecs(request: QuoteRequest): string[] {
  return request.required.filter((key) => !request.specs[key]);
}

/** 앞말의 받침에 맞는 조사를 고른다. */
export const josa = (word: string, withFinal: string, without: string) => word + (hasFinalConsonant(word) ? withFinal : without);

function hasFinalConsonant(word: string): boolean {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code % 28 !== 0;
}

function missingReason(names: string[]): string {
  const last = names[names.length - 1];
  const joined = names
    .map((name, i) => (i < names.length - 1 ? name + (hasFinalConsonant(name) ? '과 ' : '와 ') : name))
    .join('');
  return `${joined}${hasFinalConsonant(last) ? '이' : '가'} 적혀 있지 않음`;
}

export const specRule = (category: string, spec: string): RuleId => `spec:${category}:${spec}`;
export const askRule = (category: string, spec: string): RuleId => `ask:${category}:${spec}`;

/** 규격 하나만 다른 후보와 그 규격의 이름 */
export function singleDifferences(request: QuoteRequest): { candidate: Candidate; spec: string }[] {
  return request.candidates.flatMap((candidate) => {
    const diff = differingSpecs(request, candidate);
    return diff.length === 1 ? [{ candidate, spec: diff[0] }] : [];
  });
}

/**
 * 견적 요청을 표준 건과 예외 건으로 나눈다.
 * 지금은 규칙으로 판단한다. AI 분류로 바꿀 때는 이 함수만 교체한다.
 */
export function classify(request: QuoteRequest, rules: ReadonlySet<RuleId>): Classification {
  // 안전 인증품과 화학물질은 다른 기준보다 먼저 확인하며, 기준 개선으로도 건너뛸 수 없다.
  if (request.controlled) {
    return {
      kind: 'exception',
      type: '안전·화학 확인',
      reason:
        request.controlled === '안전 인증품'
          ? '안전 인증품은 사람이 승인함'
          : '화학물질 정보를 확인해야 함',
    };
  }

  const missing = missingSpecs(request);
  if (missing.length > 0) {
    return { kind: 'exception', type: '규격 누락', reason: missingReason(missing) };
  }

  const late = request.stock < request.qty && request.restockDay > request.neededDay;
  if (!request.discontinued && !late) {
    return request.stock >= request.qty
      ? { kind: 'standard', basis: 'stock', reason: '필수 규격이 모두 있고, 재고로 바로 보낼 수 있습니다.' }
      : { kind: 'standard', basis: 'restock', reason: '필수 규격이 모두 있고, 추가 입고로 필요한 날짜를 맞출 수 있습니다.' };
  }

  const match = singleDifferences(request).find(({ spec }) => rules.has(specRule(request.category, spec)));
  if (match) {
    return {
      kind: 'standard',
      basis: specRule(request.category, match.spec),
      reason: `${match.spec}만 다른 대체품이 있습니다. 기준 개선에서 적용한 기준입니다.`,
    };
  }

  let reason = '요청품 재고가 부족함';
  if (request.discontinued === '모델') reason = '요청 모델이 단종됨';
  else if (request.discontinued === '색상') reason = '요청 색상이 단종됨';
  else if (request.stock === 0) reason = '납기가 요청일보다 늦음';
  return { kind: 'exception', type: '대체품 필요', reason };
}

function questionFor(item: string, names: string[]): string {
  if (names.length === 0) return '';
  const particle = hasFinalConsonant(names[names.length - 1]) ? '을' : '를';
  return `${item}의 ${names.join(', ')}${particle} 알려주실 수 있을까요? 확인되는 대로 견적을 보내드리겠습니다.`;
}

/** 시스템이 질문에서 빠뜨리는 규격. 담당자가 덧붙인 기록이 쌓이면 기준으로 제안한다. */
const NOT_ASKED: Record<string, string[]> = { 육각볼트: ['재질'] };

/** 질문 초안에 넣는 규격 */
export function askedSpecs(request: QuoteRequest, rules: ReadonlySet<RuleId>): string[] {
  return missingSpecs(request).filter((name) =>
    !NOT_ASKED[request.category]?.includes(name) || rules.has(askRule(request.category, name)));
}

export function draftQuestion(request: QuoteRequest, rules: ReadonlySet<RuleId>): string {
  return request.question ?? questionFor(request.item, askedSpecs(request, rules));
}

const SPEC_PATTERNS: Record<string, RegExp> = {
  안지름: /(\d+(?:\.\d+)?)\s*(?:mm|밀리)/i,
  '사용 압력': /(\d+)\s*(?:bar|바)/i,
  길이: /(\d+(?:\.\d+)?)\s*(?:mm|밀리)/i,
  폭: /(\d+)\s*(?:mm|밀리)/i,
  나사: /\b(M\d+)/i,
  재질: /(스테인리스|나일론|탄소강|황동)/,
  색상: /(검정|녹색|빨강|파랑|노랑|흰색)/,
  '크기(mm)': /(\d{3}\s*[×xX*]\s*\d{3}(?:\s*[×xX*]\s*\d{2})?)/,
};

/** 글에서 규격을 읽는다. 지금은 정해진 표현만 찾으며, 읽은 값은 담당자가 확인한다. */
export function readSpecs(text: string, names: string[]): Record<string, string> {
  const found: Record<string, string> = {};
  for (const name of names) {
    const match = SPEC_PATTERNS[name]?.exec(text);
    if (!match) continue;
    const value = match[1].replace(/\s/g, '').replace(/[xX*]/g, '×');
    found[name] = name === '사용 압력' ? `${value}bar` : ['안지름', '길이', '폭'].includes(name) ? `${value}mm` : value;
  }
  return found;
}
