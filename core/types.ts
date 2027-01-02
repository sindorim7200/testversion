export type ExceptionType = '대체품 필요' | '규격 누락' | '안전·화학 확인' | '직원 정정';

export interface Evidence {
  text: string;
  source: string;
  excerpt: string;
}

export interface Candidate {
  name: string;
  specs: Record<string, string>;
  arrival: string;
  price: number;
  evidence: Evidence[];
  /** 승인하기 전에 담당자가 확인해야 하는 내용 */
  confirms: string[];
}

export interface Message {
  from: '담당자' | '고객';
  text: string;
}

export interface QuoteRequest {
  id: string;
  category: string;
  item: string;
  qty: number;
  unit: string;
  /** 시스템이 요청에서 읽은 규격 */
  specs: Record<string, string>;
  /** 이 품목의 견적에 꼭 필요한 규격 */
  required: string[];
  controlled?: '안전 인증품' | '화학물질';
  discontinued?: '모델' | '색상';
  stock: number;
  /** 2027년 1월 1일을 1로 센 날짜 */
  restockDay: number;
  neededDay: number;
  deadline: string;
  message: string;
  detail: string;
  price: number;
  arrival: string;
  candidates: Candidate[];
  excluded?: string;
  question?: string;
  /** 시스템이 원문에서 놓친 조건. 직원이 예외로 정정하면 비교표에 나타난다. */
  overlooked?: Record<string, string>;
  /** 시연할 때 넣어 볼 수 있는 고객 답변 */
  sampleAnswer?: string;
}

/**
 * 기준의 이름표.
 * - spec:품목:규격 은 그 규격만 다르면 표준 건으로 처리한다.
 * - ask:품목:규격 은 그 규격이 빠지면 함께 질문한다.
 */
export type RuleId = `spec:${string}:${string}` | `ask:${string}:${string}`;
export type RuleStatus = 'proposed' | 'applied' | 'held' | 'kept';
/** 표준 건으로 본 이유. 같은 이유로 분류된 건을 함께 점검할 때 쓴다. */
export type Basis = 'stock' | 'restock' | 'manual' | RuleId;

export type Classification =
  | { kind: 'standard'; basis: Basis; reason: string }
  | { kind: 'exception'; type: ExceptionType; reason: string };
