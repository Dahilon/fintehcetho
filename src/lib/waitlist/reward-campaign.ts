export const WAITLIST_REWARD_CAMPAIGN_KEY = "global-top-10000-v1";
export const WAITLIST_REWARD_WINNER_LIMIT = 10_000;
export const WAITLIST_POINTS_PER_QUALIFIED_REFERRAL = 100;

export type WaitlistRewardCampaign = {
  campaignKey: string;
  campaignName: string;
  winnerLimit: number;
  pointsPerQualifiedReferral: number;
  status: "live" | "frozen" | "finalized";
  cutoffAt: string | null;
  termsVersion: string;
};
