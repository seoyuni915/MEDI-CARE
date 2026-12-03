import type { RewardCatalogItem, RewardCategory } from './types';

export const REWARD_CATEGORIES: RewardCategory[] = [
  '전체',
  '쿠폰',
  '건강식품',
  '운동용품',
  '수면용품',
  '건강기기',
  '상품권',
];

export const FALLBACK_REWARD_CATALOG: RewardCatalogItem[] = [
  {
    item_id: 'coupon_coffee_01',
    name: '메가MGC커피 아메리카노(HOT/ICE)',
    brand: '메가MGC커피',
    category: '쿠폰',
    points: 300,
    emoji: '☕',
    description: '전국 매장에서 바로 사용할 수 있는 따뜻한/시원한 아메리카노 모바일 교환권',
    badge: '인기',
  },
  {
    item_id: 'coupon_conv_02',
    name: '편의점 3,000원 모바일 금액권',
    brand: 'GS25 · CU 선택',
    category: '쿠폰',
    points: 500,
    emoji: '🏪',
    description: '가까운 편의점에서 생수·건강 간식 구매 시 바로 사용 가능',
    badge: '추천',
  },
  {
    item_id: 'health_redginseng_01',
    name: '6년근 홍삼정 에브리타임 스틱 (10포)',
    brand: '정관장 제휴',
    category: '건강식품',
    points: 1200,
    emoji: '🍯',
    description: '면역력 증진과 피로 개선에 도움을 주는 휴대용 홍삼 스틱 교환권',
    badge: '시니어 베스트',
  },
  {
    item_id: 'health_lacto_02',
    name: '장 건강 프로바이오틱스 유산균 (1개월)',
    brand: '종근당건강 제휴',
    category: '건강식품',
    points: 900,
    emoji: '🥛',
    description: '하루 1포로 장 건강과 배변 활동을 챙기는 시니어 맞춤 유산균',
    badge: null,
  },
  {
    item_id: 'exercise_band_01',
    name: '관절 무리 없는 스트레칭 탄력 밴드',
    brand: '실버피트',
    category: '운동용품',
    points: 600,
    emoji: '🤸',
    description: '집에서 안전하게 어깨·무릎 근력을 키우는 저강도 스트레칭 밴드',
    badge: '추천',
  },
  {
    item_id: 'exercise_grip_02',
    name: '손아귀 근력 강화 실리콘 악력링',
    brand: '헬스케어랩',
    category: '운동용품',
    points: 450,
    emoji: '💪',
    description: 'TV 보면서도 가볍게 손·전완근을 단련할 수 있는 부드러운 악력링',
    badge: null,
  },
  {
    item_id: 'sleep_mask_01',
    name: '편백향 온열 수면 안대 (12매)',
    brand: '꿀잠케어',
    category: '수면용품',
    points: 400,
    emoji: '😴',
    description: '눈의 피로를 풀어주고 깊은 숙면을 돕는 40℃ 스팀 온열 안대',
    badge: '인기',
  },
  {
    item_id: 'sleep_pillow_02',
    name: '경추 C커브 메모리폼 숙면 베개 할인권',
    brand: '슬립닥터',
    category: '수면용품',
    points: 1500,
    emoji: '🛏️',
    description: '목 결림을 줄여주는 인체공학 경추 베개 50% 제휴 교환권',
    badge: null,
  },
  {
    item_id: 'device_pillbox_01',
    name: '요일별 아침·점심·저녁 스마트 약통',
    brand: '메디케어 굿즈',
    category: '건강기기',
    points: 700,
    emoji: '💊',
    description: '큰 글씨와 원터치 개폐로 시니어 복약 누락을 막아주는 7일 약통',
    badge: '복약 필수',
  },
  {
    item_id: 'device_bp_02',
    name: '가정용 상완식 혈압계 2만원 할인권',
    brand: '오므론 제휴',
    category: '건강기기',
    points: 2000,
    emoji: '🩺',
    description: '집에서 매일 혈압을 정확하게 측정할 수 있는 혈압계 제휴 할인권',
    badge: null,
  },
  {
    item_id: 'voucher_pharmacy_01',
    name: '동네 약국 건강용품 5,000원 상품권',
    brand: '온누리·제휴약국',
    category: '상품권',
    points: 1000,
    emoji: '🏥',
    description: '제휴 약국에서 파스·비타민·구급용품 구매 시 현금처럼 사용',
    badge: '인기',
  },
  {
    item_id: 'voucher_mart_02',
    name: '신세계·이마트 10,000원 모바일 상품권',
    brand: '신세계상품권',
    category: '상품권',
    points: 2500,
    emoji: '🎁',
    description: '신선한 식재료와 생필품 장보기에 사용할 수 있는 모바일 상품권',
    badge: null,
  },
];

export const CATEGORY_EMOJI: Record<string, string> = {
  전체: '✨',
  쿠폰: '☕',
  건강식품: '🍯',
  운동용품: '🤸',
  수면용품: '😴',
  건강기기: '🩺',
  상품권: '🎁',
};

// 코드 문자열에서 시각적 바코드 바 패턴 생성 (모바일 교환권 모달용)
export function buildBarcodeBars(code: string): number[] {
  const bars: number[] = [];
  for (let i = 0; i < code.length; i += 1) {
    const ch = code.charCodeAt(i);
    bars.push((ch % 3) + 1, ((ch >> 2) % 2) + 1);
  }
  return bars.slice(0, 34);
}

export function formatRewardDateTime(dt?: string | null): string {
  if (!dt) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(dt);
  if (!m) return dt;
  return `${m[1]}.${m[2]}.${m[3]} ${m[4]}:${m[5]}`;
}
