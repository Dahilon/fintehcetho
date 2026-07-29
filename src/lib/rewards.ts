import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { RewardPolicy } from "@/lib/reward-policy";

type RewardPolicyRow = {
  country_code: string;
  country_name: string;
  currency_code: string;
  currency_locale: string;
  currency_symbol: string | null;
  signup_amount: number | string;
  referral_amount: number | string;
  version: number;
  updated_at: string;
  active: boolean;
};

export async function getActiveRewardPolicy(
  countryCode: string,
): Promise<RewardPolicy | null> {
  const requestedCountryCode = countryCode.toUpperCase();
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("reward_policies")
    .select(
      "country_code, country_name, currency_code, currency_locale, currency_symbol, signup_amount, referral_amount, version, updated_at, active",
    )
    .in("country_code", [requestedCountryCode, "ZZ"])
    .returns<RewardPolicyRow[]>();

  if (error) {
    throw new Error(`Reward policy lookup failed: ${error.code}`);
  }

  const exactPolicy = data?.find(
    (policy) => policy.country_code === requestedCountryCode,
  );
  const fallbackPolicy = data?.find((policy) => policy.country_code === "ZZ");
  const policy = exactPolicy ?? fallbackPolicy;

  if (!policy?.active) {
    return null;
  }

  return {
    countryCode: requestedCountryCode,
    policyCode: policy.country_code,
    countryName: policy.country_name,
    currencyCode: policy.currency_code,
    currencyLocale: policy.currency_locale,
    currencySymbol: policy.currency_symbol,
    signupReward: Number(policy.signup_amount),
    referralReward: Number(policy.referral_amount),
    version: policy.version,
    updatedAt: policy.updated_at,
    isInternational: policy.country_code === "ZZ",
  };
}
