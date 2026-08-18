import {
  formatRewardAmount,
  type RewardPolicy,
} from "../reward-policy";
import type { WaitlistRewardCampaign } from "./reward-campaign";

export type ShareChannel =
  | "x"
  | "facebook"
  | "whatsapp"
  | "telegram"
  | "linkedin"
  | "email"
  | "other";

type ShareMessage = {
  subject?: string;
  body: string;
};

export function getWaitlistShareMessage(
  channel: ShareChannel,
  policy: RewardPolicy | null,
  campaign: WaitlistRewardCampaign,
  referralLink: string,
): ShareMessage {
  if (!policy) {
    return getGeneralWaitlistShareMessage(channel, campaign, referralLink);
  }

  const inviterReferralReward = formatRewardAmount(
    policy.referralReward,
    policy.currencyCode,
    policy.currencyLocale,
    policy.currencySymbol,
  );

  switch (channel) {
    case "whatsapp":
    case "telegram":
      return {
        body: `I joined the Peso waitlist 🌍💸\n\nPeso is building a global account to receive and hold USD, then move money to local banks and wallets. Only the final top ${campaign.winnerLimit.toLocaleString("en-US")} by referral points can redeem estimated rewards.\n\nA successful unique signup through my link gives me ${campaign.pointsPerQualifiedReferral} points and adds an estimated ${inviterReferralReward} to my bonus. You can reserve your own country’s estimated launch bonus and start earning points too: ${referralLink}`,
      };
    case "x":
      return {
        body: `Get paid globally. Use it locally. I joined the Peso waitlist—only the final top ${campaign.winnerLimit.toLocaleString("en-US")} by referral points can redeem estimated rewards. Join and start climbing: ${referralLink}`,
      };
    case "facebook":
      return {
        body: `I joined the Peso waitlist. Peso is building a global account to receive and hold USD, then move money to local banks and wallets. Only the final top ${campaign.winnerLimit.toLocaleString("en-US")} by referral points can redeem estimated rewards. A successful unique signup through my link gives me ${campaign.pointsPerQualifiedReferral} points and adds an estimated ${inviterReferralReward} to my bonus. Join and reserve your country’s estimated launch bonus: ${referralLink}`,
      };
    case "linkedin":
      return {
        body: `I joined the Peso waitlist. Peso is building a global account for receiving and holding USD, with access through local banks and wallets. The final top ${campaign.winnerLimit.toLocaleString("en-US")} eligible members by referral points can redeem estimated rewards. Each successful unique signup through my link gives me ${campaign.pointsPerQualifiedReferral} points and adds an estimated ${inviterReferralReward}. Join here: ${referralLink}`,
      };
    case "email":
      return {
        subject: "Join me on the Peso waitlist and start climbing",
        body: `Hey,\n\nI joined the Peso waitlist. Peso is building a global account to receive and hold USD, then move money to local banks and wallets.\n\nOnly the final top ${campaign.winnerLimit.toLocaleString("en-US")} eligible members by referral points can redeem estimated rewards. A successful unique signup through my link gives me ${campaign.pointsPerQualifiedReferral} points and adds an estimated ${inviterReferralReward} to my bonus. You can reserve your own country’s estimated launch bonus and start earning points too.\n\nJoin here: ${referralLink}`,
      };
    default:
      return { body: referralLink };
  }
}

function getGeneralWaitlistShareMessage(
  channel: ShareChannel,
  campaign: WaitlistRewardCampaign,
  referralLink: string,
): ShareMessage {
  switch (channel) {
    case "whatsapp":
    case "telegram":
      return {
        body: `I joined the Peso waitlist 🌍\n\nGet paid globally and use it locally. Only the final top ${campaign.winnerLimit.toLocaleString("en-US")} by referral points can redeem estimated rewards, and each successful unique signup earns ${campaign.pointsPerQualifiedReferral} points. Join and start climbing: ${referralLink}`,
      };
    case "x":
      return {
        body: `Get paid globally. Use it locally. I joined the Peso waitlist—only the final top ${campaign.winnerLimit.toLocaleString("en-US")} by referral points can redeem estimated rewards. Join: ${referralLink}`,
      };
    case "facebook":
      return {
        body: `I joined the Peso waitlist. Only the final top ${campaign.winnerLimit.toLocaleString("en-US")} eligible members by referral points can redeem estimated rewards. Every successful unique signup earns ${campaign.pointsPerQualifiedReferral} points. Join and start climbing: ${referralLink}`,
      };
    case "linkedin":
      return {
        body: `I joined the Peso waitlist. Peso is building a global account for receiving and holding USD, with access through local banks and wallets. The final top ${campaign.winnerLimit.toLocaleString("en-US")} eligible members by referral points can redeem estimated rewards. Join here: ${referralLink}`,
      };
    case "email":
      return {
        subject: "Join me on the Peso waitlist and start climbing",
        body: `Hey,\n\nI joined the Peso waitlist. Peso is building a global account to receive and hold USD, then move money to local banks and wallets. Only the final top ${campaign.winnerLimit.toLocaleString("en-US")} eligible members by referral points can redeem estimated rewards. Every successful unique signup earns ${campaign.pointsPerQualifiedReferral} points.\n\nJoin here: ${referralLink}`,
      };
    default:
      return { body: referralLink };
  }
}
