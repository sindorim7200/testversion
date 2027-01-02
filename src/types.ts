export type ExceptionType = '대체품 필요' | '규격 누락' | '안전·화학 확인';

export interface Evidence {
  text: string;
  source: string;
  excerpt: string;
  caution?: boolean;
}

export interface Candidate {
  name: string;
  specs: Record<string, string>;
  arrival: string;
  price: number;
  evidence: Evidence[];
  /** 근거가 부족하면 미리 선택하지 않는다. */
  weak?: boolean;
}

export interface QuoteRequest {
  id: string;
  category: string;
  item: string;
  qty: number;
  unit: string;
  /** 고객이 적어 준 규격 */
  specs: Record<string, string>;
  /** 이 품목의 견적에 꼭 필요한 규격 */
  required: string[];
  controlled?: '안전 인증품' | '화학물질';
  discontinued?: '모델' | '색상';
  stock: number;
  /** 1월 며칠인지로 표시한다. */
  restockDay: number;
  neededDay: number;
  deadline: string;
  message: string;
  detail: string;
  price?: number;
  arrival?: string;
  candidates: Candidate[];
  excluded?: string;
  question?: string;
}

export type RuleId = 'tape-color' | 'bolt-material';
export type RuleStatus = 'proposed' | 'applied' | 'held' | 'kept';

export type Classification =
  | { kind: 'standard' }
  | { kind: 'exception'; type: ExceptionType; reason: string };

export type Outcome = 'waiting' | 'approved' | 'modified' | 'rejected';
