import type { Candidate, Classification, QuoteRequest, RuleId } from './types';

/** 요청 규격과 값이 다른 규격의 이름 */
export function differingSpecs(request: QuoteRequest, candidate: Candidate): string[] {
  return Object.keys(request.specs).filter((key) => candidate.specs[key] !== request.specs[key]);
}

export function missingSpecs(request: QuoteRequest): string[] {
  return request.required.filter((key) => !request.specs[key]);
}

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

function onlyColorDiffers(request: QuoteRequest): boolean {
  return request.candidates.some((candidate) => {
    const diff = differingSpecs(request, candidate);
    return diff.length === 1 && diff[0] === '색상';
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
  if (!request.discontinued && !late) return { kind: 'standard' };

  if (rules.has('tape-color') && request.category === '절연테이프' && onlyColorDiffers(request)) {
    return { kind: 'standard' };
  }

  let reason = '요청품 재고가 부족함';
  if (request.discontinued === '모델') reason = '요청 모델이 단종됨';
  else if (request.discontinued === '색상') reason = '요청 색상이 단종됨';
  else if (request.stock === 0) reason = '납기가 요청일보다 늦음';
  return { kind: 'exception', type: '대체품 필요', reason };
}

export function draftQuestion(request: QuoteRequest, rules: ReadonlySet<RuleId>): string {
  if (request.question) return request.question;
  let names = missingSpecs(request);
  // 기준을 적용하기 전에는 육각볼트의 재질을 질문에서 빠뜨린다. 담당자가 직접 덧붙이던 내용이다.
  if (request.category === '육각볼트' && !rules.has('bolt-material')) {
    names = names.filter((name) => name !== '재질');
  }
  if (names.length === 0) return '';
  const particle = hasFinalConsonant(names[names.length - 1]) ? '을' : '를';
  return `${request.item}의 ${names.join(', ')}${particle} 알려주실 수 있을까요? 확인되는 대로 견적을 보내드리겠습니다.`;
}
