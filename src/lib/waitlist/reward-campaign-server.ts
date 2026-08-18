import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  WAITLIST_REWARD_CAMPAIGN_KEY,
  type WaitlistRewardCampaign,
} from "@/lib/waitlist/reward-campaign";

type WaitlistRewardCampaignRow = {
  campaign_key: string;
  campaign_name: string;
  winner_limit: number;
  points_per_qualified_referral: number;
  status: WaitlistRewardCampaign["status"];
  cutoff_at: string | null;
  terms_version: string;
};

export async function getActiveWaitlistRewardCampaign(): Promise<WaitlistRewardCampaign> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("waitlist_reward_campaigns")
    .select(
      "campaign_key, campaign_name, winner_limit, points_per_qualified_referral, status, cutoff_at, terms_version",
    )
    .eq("campaign_key", WAITLIST_REWARD_CAMPAIGN_KEY)
    .in("status", ["live", "frozen", "finalized"])
    .single<WaitlistRewardCampaignRow>();

  if (error || !data) {
    throw new Error(`Waitlist reward campaign lookup failed: ${error?.code ?? "empty"}`);
  }

  return {
    campaignKey: data.campaign_key,
    campaignName: data.campaign_name,
    winnerLimit: Number(data.winner_limit),
    pointsPerQualifiedReferral: Number(data.points_per_qualified_referral),
    status: data.status,
    cutoffAt: data.cutoff_at,
    termsVersion: data.terms_version,
  };
}
