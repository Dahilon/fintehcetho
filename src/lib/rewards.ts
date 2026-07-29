import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { RewardPolicy } from "@/lib/reward-policy";

type RewardPolicyRow = {
  country_code: string;
  country_name: string;
  currency_code: string;
  signup_amount: number | string;
  referral_amount: number | string;
  version: number;
  updated_at: string;
};

export async function getActiveRewardPolicy(
  countryCode: string,
): Promise<RewardPolicy | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("reward_policies")
    .select(
      "country_code, country_name, currency_code, signup_amount, referral_amount, version, updated_at",
    )
    .eq("country_code", countryCode.toUpperCase())
    .eq("active", true)
    .maybeSingle<RewardPolicyRow>();

  if (error) {
    throw new Error(`Reward policy lookup failed: ${error.code}`);
  }

  if (!data) {
    return null;
  }

  return {
    countryCode: data.country_code,
    countryName: data.country_name,
    currencyCode: data.currency_code,
    signupReward: Number(data.signup_amount),
    referralReward: Number(data.referral_amount),
    version: data.version,
    updatedAt: data.updated_at,
  };
}
