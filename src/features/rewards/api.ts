import type { RewardCoupon } from '../../../types/database';
import { request } from '@/lib/api';
import type { RedeemRewardResponse, RewardSummaryResponse } from './types';

export function fetchRewardSummary(): Promise<RewardSummaryResponse> {
  return request<RewardSummaryResponse>('/api/rewards/summary', { auth: true });
}

export function redeemRewardItem(itemId: string): Promise<RedeemRewardResponse> {
  return request<RedeemRewardResponse>('/api/rewards/redeem', {
    method: 'POST',
    auth: true,
    body: { item_id: itemId },
  });
}

export function markCouponUsed(couponId: number): Promise<RewardCoupon> {
  return request<RewardCoupon>(`/api/rewards/coupons/${couponId}/use`, {
    method: 'PATCH',
    auth: true,
  });
}
