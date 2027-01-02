import type { QuoteRequest, RuleId } from './types.ts';

// 모두 시연용 가상 데이터다. 기준일은 2027년 1월 4일(월)이다.

const standard = (
  no: number,
  category: string,
  item: string,
  qty: number,
  unit: string,
  specs: Record<string, string>,
  stock: number,
  price: number,
  extra: Partial<QuoteRequest> = {},
): QuoteRequest => ({
  id: `Q-0${no}`,
  category,
  item,
  qty,
  unit,
  specs,
  required: Object.keys(specs),
  stock,
  restockDay: 6,
  neededDay: 8,
  price,
  arrival: stock >= qty ? '내일' : '수요일',
  deadline: '내일 18:00',
  message: `${item} ${qty.toLocaleString()}${unit} 견적 부탁드립니다. 금요일까지 필요합니다.`,
  detail: '',
  candidates: [],
  ...extra,
});

const exceptions: QuoteRequest[] = [
  {
    id: 'Q-0107', category: '베어링', item: '볼베어링 6204 ZZ', qty: 200, unit: '개',
    specs: { '치수(mm)': '20×47×14', 밀봉: '금속 커버', '내부 틈새': '보통' },
    required: ['치수(mm)', '밀봉'],
    stock: 40, restockDay: 13, neededDay: 8, deadline: '오늘 15:00',
    message: '베어링 6204ZZ 200개 견적 부탁드립니다. 이번 주 금요일까지 받아야 합니다.',
    detail: '요청품 재고가 40개뿐입니다. 추가 입고는 다음 주 수요일입니다.',
    price: 1700, arrival: '다음 주 수요일',
    candidates: [
      {
        name: '6204 2RS', confirms: ['고속 회전에 쓰지 않는 설비인지 확인했습니다.', '고무 밀봉형으로 바꿔도 되는지 확인했습니다.'], specs: { '치수(mm)': '20×47×14', 밀봉: '고무 접촉형', '내부 틈새': '보통' },
        arrival: '내일', price: 1850,
        evidence: [
          { text: '치수가 같아 같은 자리에 끼울 수 있습니다.', source: '제조사 규격표', excerpt: '6204 2RS: 안지름 20mm, 바깥지름 47mm, 폭 14mm' },
          { text: '금요일 전에 200개를 모두 받을 수 있습니다.', source: '재고 현황', excerpt: '6204 2RS: 가용 재고 620개, 출고 후 1일 도착' },
          { text: '고속 회전에는 맞지 않을 수 있어 회전수 확인이 필요합니다.', source: '제조사 규격표', excerpt: '접촉형 고무 밀봉은 금속 커버형보다 허용 회전수가 낮음' },
        ],
      },
      {
        name: '6204 ZZ C3', confirms: ['내부 틈새가 커도 되는 설비인지 확인했습니다.', '금요일 오전 중에 도착해야 하는지 확인했습니다.'], specs: { '치수(mm)': '20×47×14', 밀봉: '금속 커버', '내부 틈새': '보통보다 큼' },
        arrival: '금요일', price: 1780,
        evidence: [
          { text: '치수와 밀봉 방식이 요청품과 같습니다.', source: '제조사 규격표', excerpt: '6204 ZZ C3: 20×47×14mm, 양면 금속 커버' },
          { text: '금요일에 200개를 받을 수 있습니다.', source: '재고 현황', excerpt: '6204 ZZ C3: 가용 재고 240개, 금요일 도착' },
          { text: '내부 틈새가 커서 정밀한 회전이 필요한 설비인지 확인해야 합니다.', source: '제조사 규격표', excerpt: 'C3: 보통 틈새보다 큰 내부 틈새' },
        ],
      },
    ],
    excluded: '6205 ZZ는 안지름이 25mm라 맞지 않습니다.',
    question: '베어링을 쓰는 설비의 회전수와 온도를 알려주실 수 있을까요? 고무 밀봉형(2RS)으로 바꿔도 되는지 확인하려고 합니다.',
  },
  {
    id: 'Q-0112', category: '안전장갑', item: '내화학 장갑 L', qty: 300, unit: '켤레',
    specs: { 재질: '니트릴', '두께(mm)': '0.38', 길이: '33cm' }, required: ['재질'], controlled: '안전 인증품',
    stock: 900, restockDay: 6, neededDay: 8, deadline: '오늘 16:30',
    message: '내화학 장갑 L 사이즈 300켤레 견적 주세요. 세척 공정에서 씁니다.',
    detail: '재고는 충분합니다. 안전 인증품이라 사람이 인증과 용도를 확인해야 합니다.',
    price: 2400, arrival: '내일',
    candidates: [
      {
        name: '요청품 그대로', confirms: ['고객이 쓰는 세척액이 인증 범위에 있는지 확인했습니다.'], specs: { 재질: '니트릴', '두께(mm)': '0.38', 길이: '33cm' }, arrival: '내일', price: 2400,
        evidence: [
          { text: '요청한 규격과 모두 같습니다.', source: '상품 정보', excerpt: '니트릴, 0.38mm, 33cm, L' },
          { text: '고객이 쓰는 세척액에 견디는지 확인해야 합니다.', source: '안전 인증서', excerpt: '보호 성능은 시험한 화학물질에 한정됨' },
        ],
      },
      {
        name: '두꺼운 니트릴 장갑 L', confirms: ['고객이 쓰는 세척액이 인증 범위에 있는지 확인했습니다.', '작업자가 두꺼운 장갑을 쓸 수 있는지 확인했습니다.'], specs: { 재질: '니트릴', '두께(mm)': '0.56', 길이: '33cm' }, arrival: '수요일', price: 3100,
        evidence: [
          { text: '더 두꺼워 마찰이 많은 작업에 쓸 수 있습니다.', source: '상품 정보', excerpt: '니트릴, 0.56mm, 33cm, L' },
          { text: '손끝 감각이 둔해질 수 있어 작업자의 확인이 필요합니다.', source: '상품 정보', excerpt: '두꺼운 작업용, 정밀 작업에는 권장하지 않음' },
        ],
      },
    ],
    question: '장갑을 낀 채 다루는 세척액의 이름과 농도를 알려주실 수 있을까요? 인증 범위에 맞는지 확인하려고 합니다.',
  },
  {
    id: 'Q-0115', category: '육각볼트', item: '육각볼트 M8', qty: 5000, unit: '개',
    specs: { 나사: 'M8' }, required: ['나사', '길이', '재질'],
    stock: 50000, restockDay: 6, neededDay: 11, price: 45, arrival: '내일', deadline: '오늘 18:00',
    message: '육각볼트 M8 5,000개 단가 부탁드려요.',
    sampleAnswer: '길이는 25mm이고 재질은 스테인리스입니다.',
    detail: '길이와 재질에 따라 품목과 단가가 달라집니다.', candidates: [],
  },
  {
    id: 'Q-0118', category: '세정제', item: '산업용 세정제 20L', qty: 10, unit: '통',
    specs: { 용량: '20L', 성분: '알칼리성' }, required: ['용량'], controlled: '화학물질',
    stock: 60, restockDay: 6, neededDay: 8, deadline: '내일 10:00',
    message: '산업용 세정제 20L 10통 견적 요청드립니다. 바닥 기름때 제거용입니다.',
    detail: '재고는 충분합니다. 화학물질이라 사용 장소와 보관 조건을 확인해야 합니다.',
    price: 48000, arrival: '수요일',
    candidates: [
      {
        name: '요청품 그대로', confirms: ['바닥이 알루미늄이 아닌지 확인했습니다.', '환기되는 장소인지 확인했습니다.'], specs: { 용량: '20L', 성분: '알칼리성' }, arrival: '수요일', price: 48000,
        evidence: [
          { text: '기름때 제거 용도와 맞습니다.', source: '상품 정보', excerpt: '용도: 금속·콘크리트 표면의 유지류 제거' },
          { text: '알루미늄 표면에는 쓸 수 없어 바닥 재질을 확인해야 합니다.', source: '물질안전보건자료', excerpt: '알루미늄 등 경금속과 접촉을 피할 것' },
        ],
      },
      {
        name: '중성 세정제 20L', confirms: ['기름때를 지울 만큼 세정력이 충분한지 확인했습니다.'], specs: { 용량: '20L', 성분: '중성' }, arrival: '목요일', price: 52000,
        evidence: [
          { text: '금속 표면에도 쓸 수 있습니다.', source: '상품 정보', excerpt: '중성, 금속·도장면 사용 가능' },
          { text: '심한 기름때에는 세정력이 약할 수 있습니다.', source: '상품 정보', excerpt: '가벼운 오염 제거용' },
        ],
      },
    ],
    question: '세정제를 쓰실 바닥의 재질과 환기 여부를 알려주실 수 있을까요?',
  },
  {
    id: 'Q-0121', category: '절연테이프', item: '절연테이프 19mm', qty: 500, unit: '개',
    specs: { 폭: '19mm', 두께: '0.15mm', 내전압: '600V', 색상: '녹색' }, required: ['폭'], discontinued: '색상',
    stock: 0, restockDay: 99, neededDay: 11, deadline: '내일 11:00',
    message: '절연테이프 19mm 녹색 500개 견적 부탁드립니다.',
    detail: '녹색은 단종되었습니다. 같은 제품의 다른 색상은 재고가 있습니다.',
    price: 900, arrival: '단종',
    candidates: [
      {
        name: '같은 제품 검정', confirms: ['색상으로 배선을 구분하는 현장이 아닌지 확인했습니다.'], specs: { 폭: '19mm', 두께: '0.15mm', 내전압: '600V', 색상: '검정' }, arrival: '내일', price: 900,
        evidence: [
          { text: '색상을 빼면 모든 규격이 같습니다.', source: '제조사 규격표', excerpt: '전 색상 공통: 19mm, 0.15mm, 600V' },
          { text: '색상으로 배선을 구분하는 현장인지 확인해야 합니다.', source: '상품 정보', excerpt: '색상별 회로 구분 용도로 사용 가능' },
        ],
      },
      {
        name: '다른 제품 녹색', confirms: ['두께가 0.13mm여도 되는지 확인했습니다.'], specs: { 폭: '19mm', 두께: '0.13mm', 내전압: '600V', 색상: '녹색' }, arrival: '수요일', price: 820,
        evidence: [
          { text: '요청한 색상과 내전압을 맞출 수 있습니다.', source: '제조사 규격표', excerpt: '녹색, 19mm, 0.13mm, 600V' },
          { text: '두께가 얇아 감는 횟수를 늘려야 할 수 있습니다.', source: '제조사 규격표', excerpt: '두께 0.13mm' },
        ],
      },
    ],
    question: '녹색이 단종되어 검정으로 바꿔도 될까요? 색상으로 배선을 구분하시는지도 알려주세요.',
  },
  {
    id: 'Q-0124', category: '유압호스', item: '유압호스', qty: 40, unit: 'm',
    specs: {}, required: ['안지름', '사용 압력'],
    stock: 160, restockDay: 6, neededDay: 12, price: 7800, arrival: '내일', deadline: '내일 14:00',
    sampleAnswer: '기존 호스를 보니 9.5mm, 210bar라고 적혀 있습니다.',
    message: '유압호스 40m 필요합니다. 가격 알려주세요.',
    detail: '안지름과 사용 압력을 모르면 맞는 호스를 고를 수 없습니다.', candidates: [],
  },
  {
    id: 'Q-0126', category: '벨트', item: 'V벨트 A-50', qty: 60, unit: '개',
    specs: { 단면: 'A형', '길이(인치)': '50', 구조: '감싼형' }, required: ['단면', '길이(인치)'],
    stock: 0, restockDay: 12, neededDay: 7, deadline: '내일 17:00',
    message: 'V벨트 A-50 60개를 목요일까지 받을 수 있을까요?',
    detail: '요청품은 다음 주 화요일에 입고됩니다. 고객은 목요일까지 필요합니다.',
    price: 4200, arrival: '다음 주 화요일',
    candidates: [
      {
        name: '홈 있는 V벨트 AX-50', confirms: ['여러 줄을 쓰는 설비라면 모두 함께 바꾸는지 확인했습니다.'], specs: { 단면: 'A형', '길이(인치)': '50', 구조: '홈형' }, arrival: '수요일', price: 5300,
        evidence: [
          { text: '단면과 길이가 같아 같은 풀리에 걸 수 있습니다.', source: '제조사 규격표', excerpt: 'AX-50: A형 풀리용, 50인치' },
          { text: '벨트를 여러 줄 쓰는 설비라면 모두 함께 바꿔야 합니다.', source: '설치 안내서', excerpt: '구조가 다른 벨트를 섞어 걸지 말 것' },
        ],
      },
      {
        name: 'V벨트 A-51', confirms: ['장력을 조절할 수 있는 설비인지 확인했습니다.'], specs: { 단면: 'A형', '길이(인치)': '51', 구조: '감싼형' }, arrival: '내일', price: 4300,
        evidence: [
          { text: '단면과 구조가 요청품과 같습니다.', source: '제조사 규격표', excerpt: 'A-51: A형, 감싼형, 51인치' },
          { text: '1인치 길어 장력을 조절할 수 있는 설비인지 확인해야 합니다.', source: '설치 안내서', excerpt: '장력 조절 범위 안에서만 길이 변경 가능' },
        ],
      },
    ],
    question: '벨트를 한 줄만 쓰는 설비인지, 장력을 조절할 수 있는지 알려주실 수 있을까요?',
  },
  {
    id: 'Q-0128', category: '케이블타이', item: '케이블타이', qty: 2000, unit: '개',
    specs: { 재질: '나일론' }, required: ['재질', '길이'],
    stock: 26000, restockDay: 6, neededDay: 13, price: 12, arrival: '내일', deadline: '1월 6일',
    sampleAnswer: '길이는 200mm로 부탁드립니다.',
    message: '나일론 케이블타이 2,000개 견적 부탁합니다.',
    detail: '길이에 따라 묶을 수 있는 굵기와 단가가 달라집니다.', candidates: [],
  },
  {
    id: 'Q-0130', category: '필터', item: '에어필터', qty: 24, unit: '개',
    specs: { '크기(mm)': '592×592×46', 등급: '중간' }, required: ['크기(mm)'], discontinued: '모델',
    stock: 0, restockDay: 99, neededDay: 14, deadline: '1월 6일',
    message: '지난번과 같은 에어필터로 24개 견적 부탁드립니다.',
    detail: '지난번에 산 모델이 단종되었습니다.', price: 15000, arrival: '단종',
    candidates: [
      {
        name: '후속 모델', confirms: ['압력 손실 자료가 없다는 점을 고객에게 알렸습니다.'], specs: { '크기(mm)': '592×592×46', 등급: '높음' }, arrival: '목요일', price: 17500,
        evidence: [
          { text: '크기가 같습니다.', source: '상품 정보', excerpt: '592×592×46mm' },
          { text: '압력 손실 자료가 없어 기존 설비에 맞는지 판단할 근거가 부족합니다.', source: '상품 정보', excerpt: '압력 손실: 미기재' },
        ],
      },
      {
        name: '다른 제조사 동급품', confirms: ['틀에 두께 48mm가 들어가는지 확인했습니다.'], specs: { '크기(mm)': '592×592×48', 등급: '중간' }, arrival: '금요일', price: 14800,
        evidence: [
          { text: '여과 등급이 요청품과 같습니다.', source: '상품 정보', excerpt: '중간 등급' },
          { text: '두께가 2mm 커서 틀에 들어가는지 확인해야 합니다.', source: '상품 정보', excerpt: '592×592×48mm' },
        ],
      },
    ],
    question: '필터를 끼우는 틀의 두께와 공조기 모델명을 알려주실 수 있을까요?',
  },
];

const standards: QuoteRequest[] = [
  standard(101, '장갑', '코팅 작업장갑 L', 1000, '켤레', { 크기: 'L' }, 8200, 600),
  standard(102, '테이프', '포장용 테이프 48mm', 300, '개', { 폭: '48mm' }, 4100, 1100),
  standard(103, '베어링', '볼베어링 6203 ZZ', 50, '개', { '치수(mm)': '17×40×12', 밀봉: '금속 커버' }, 310, 1400),
  standard(104, '육각볼트', '육각볼트 M10×30 스테인리스', 800, '개', { 나사: 'M10', 길이: '30mm', 재질: '스테인리스' }, 5600, 180),
  standard(105, '공구', '육각렌치 세트', 20, '개', { 구성: '9종' }, 75, 16000),
  standard(106, '청소', '산업용 와이퍼', 120, '상자', { 크기: '중형' }, 640, 21000),
  standard(108, '사무', 'A4 복사지 80g', 100, '상자', { 평량: '80g' }, 2200, 24000),
  standard(109, '전기', 'LED 형광등 20W', 90, '개', { 전력: '20W' }, 60, 7200),
  standard(110, '배관', '볼밸브 15A', 40, '개', { 호칭: '15A', 재질: '황동' }, 220, 6400),
  standard(111, '케이블타이', '케이블타이 200mm', 3000, '개', { 재질: '나일론', 길이: '200mm' }, 26000, 12),
  standard(113, '포장', '스트레치 필름 500mm', 60, '개', { 폭: '500mm' }, 480, 9800),
  standard(114, '벨트', 'V벨트 B-60', 12, '개', { 단면: 'B형', '길이(인치)': '60' }, 44, 5600),
  standard(116, '공구', '절단석 105mm', 500, '개', { 지름: '105mm' }, 3900, 850),
  standard(117, '절연테이프', '절연테이프 19mm 검정', 400, '개', { 폭: '19mm', 색상: '검정' }, 5200, 900),
  standard(119, '배관', '호스 밴드 25mm', 200, '개', { 지름: '25mm' }, 1300, 700),
  standard(120, '전기', '멀티탭 4구 3m', 30, '개', { 길이: '3m' }, 18, 13500),
  standard(122, '유압호스', '유압호스 9.5mm 210bar', 25, 'm', { 안지름: '9.5mm', '사용 압력': '210bar' }, 160, 7800),
  standard(123, '물류', '플라스틱 팔레트 1100', 40, '개', { 크기: '1100×1100mm' }, 130, 31000),
  standard(125, '윤활', '그리스 건', 15, '개', { 용량: '400cc' }, 10, 22000),
  standard(127, '필터', '에어필터 287×592', 36, '개', { '크기(mm)': '287×592×46' }, 24, 11000, {
    message: '에어필터 287×592, 두께 46mm로 36개 견적 부탁드립니다. 도장 부스에 쓸 방염 제품이어야 합니다. 금요일까지 받고 싶습니다.',
    overlooked: { 난연성: '방염' },
    question: '필요한 방염 인증의 종류를 알려주실 수 있을까요?',
    candidates: [
      {
        name: '방염 에어필터 287×592', specs: { '크기(mm)': '287×592×46', 난연성: '방염' }, arrival: '금요일', price: 15500,
        evidence: [{ text: '크기와 방염 조건을 모두 맞춥니다.', source: '상품 정보', excerpt: '287×592×46mm, 방염 처리' }],
        confirms: ['도장 부스에 필요한 방염 인증인지 확인했습니다.'],
      },
      {
        name: '일반 에어필터 287×592', specs: { '크기(mm)': '287×592×46', 난연성: '해당 없음' }, arrival: '수요일', price: 11000,
        evidence: [{ text: '크기는 같지만 방염 제품이 아닙니다.', source: '상품 정보', excerpt: '287×592×46mm, 방염 처리 없음' }],
        confirms: ['방염 제품이 아니어도 되는지 고객에게 확인했습니다.'],
      },
    ],
  }),
  standard(129, '사무', '라벨지 100×50', 80, '개', { 크기: '100×50mm' }, 700, 3800),
];

export const REQUESTS: QuoteRequest[] = [...exceptions, ...standards];

/** 접수 화면에서 고를 수 있는 품목 */
export interface Product {
  name: string;
  unit: string;
  required: string[];
  examples: Record<string, string>;
  stock: number;
  price: number;
}

export const CATALOG: Product[] = [
  { name: '유압호스', unit: 'm', required: ['안지름', '사용 압력'], examples: { 안지름: '9.5mm', '사용 압력': '210bar' }, stock: 160, price: 7800 },
  { name: '육각볼트', unit: '개', required: ['나사', '길이', '재질'], examples: { 나사: 'M8', 길이: '25mm', 재질: '스테인리스' }, stock: 50000, price: 45 },
  { name: '케이블타이', unit: '개', required: ['길이', '재질'], examples: { 길이: '200mm', 재질: '나일론' }, stock: 26000, price: 12 },
  { name: '에어필터', unit: '개', required: ['크기(mm)'], examples: { '크기(mm)': '592×592×46' }, stock: 80, price: 15000 },
];

/** 이미 회신하고 고객의 결정을 기다리는 견적 */
export interface SentQuote {
  id: string;
  item: string;
  offered: string;
  substitute: boolean;
  waited: string;
  note: string;
  /** 이 견적의 결과가 근거가 되는 기준 */
  rule?: RuleId;
}

export const SENT: SentQuote[] = [
  { id: 'Q-0088', item: '절연테이프 19mm · 300개', offered: '같은 제품 검정', substitute: true, waited: '5일째', note: '녹색을 요청했고, 같은 제품 검정을 제안했습니다.', rule: 'spec:절연테이프:색상' },
  { id: 'Q-0091', item: '볼베어링 6205 ZZ · 80개', offered: '6205 2RS', substitute: true, waited: '4일째', note: '금속 커버형을 요청했고, 고무 밀봉형을 제안했습니다.' },
  { id: 'Q-0095', item: '안전화 270 · 40켤레', offered: '요청품', substitute: false, waited: '3일째', note: '요청품 그대로 제안했습니다.' },
  { id: 'Q-0098', item: '볼밸브 20A · 25개', offered: '요청품', substitute: false, waited: '3일째', note: '요청품 그대로 제안했습니다.' },
];
