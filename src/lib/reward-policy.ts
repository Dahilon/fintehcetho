export type RewardPolicy = {
  countryCode: string;
  policyCode: string;
  countryName: string;
  currencyCode: string;
  currencyLocale: string;
  currencySymbol: string | null;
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
  currencySymbol: string | null = null,
) {
  try {
    if (currencySymbol) {
      const formattedAmount = new Intl.NumberFormat(currencyLocale, {
        numberingSystem: "latn",
        maximumFractionDigits: 0,
      }).format(amount);

      return `${currencySymbol}\u00a0${formattedAmount}`;
    }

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
