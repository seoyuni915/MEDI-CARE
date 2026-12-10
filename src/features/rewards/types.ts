import type { RewardCoupon, RewardLog } from '../../../types/database';

export type RewardCategory =
  | '전체'
  | '쿠폰'
  | '건강식품'
  | '운동용품'
  | '수면용품'
  | '건강기기'
  | '상품권';

export interface RewardCatalogItem {
  item_id: string;
  name: string;
  brand: string;
  category: Exclude<RewardCategory, '전체'>;
  points: number;
  emoji: string;
  description: string;
  badge?: string | null;
}

export interface RewardSummaryResponse {
  points: number;
  today_earned?: number;
  total_earned: number;
  total_spent: number;
  logs: RewardLog[];
  coupons: RewardCoupon[];
  catalog: RewardCatalogItem[];
}

export interface RedeemRewardResponse {
  points: number;
  coupon: RewardCoupon;
  log: RewardLog;
}
