export type RewardPolicy = {
  countryCode: string;
  policyCode: string;
  countryName: string;
  currencyCode: string;
  signupReward: number;
  referralReward: number;
  version: number;
  updatedAt: string;
  isInternational: boolean;
};

export function formatRewardAmount(
  amount: number,
  currencyCode: string,
  useCurrencySymbol = false,
) {
  if (useCurrencySymbol) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 0,
    }).format(amount);
  }

  return `${new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(amount)} ${currencyCode}`;
}
