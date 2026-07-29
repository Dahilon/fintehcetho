export type RewardPolicy = {
  countryCode: string;
  policyCode: string;
  countryName: string;
  currencyCode: string;
  currencyLocale: string;
  signupReward: number;
  referralReward: number;
  version: number;
  updatedAt: string;
  isInternational: boolean;
};

export function formatRewardAmount(
  amount: number,
  currencyCode: string,
  currencyLocale = "en-US",
) {
  try {
    return new Intl.NumberFormat(currencyLocale, {
      style: "currency",
      currency: currencyCode,
      currencyDisplay: "narrowSymbol",
      numberingSystem: "latn",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 0,
    }).format(amount)} ${currencyCode}`;
  }
}
