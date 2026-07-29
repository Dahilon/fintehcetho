export type RewardPolicy = {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  signupReward: number;
  referralReward: number;
  version: number;
  updatedAt: string;
};

export function formatRewardAmount(amount: number, currencyCode: string) {
  return `${new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(amount)} ${currencyCode}`;
}
