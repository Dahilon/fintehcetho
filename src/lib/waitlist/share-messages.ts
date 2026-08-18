import {
  formatRewardAmount,
  type RewardPolicy,
} from "../reward-policy";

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
  referralLink: string,
): ShareMessage {
  if (!policy) {
    return getGeneralWaitlistShareMessage(channel, referralLink);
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
        body: `I just joined the Peso waitlist 🌍💸\n\nPeso is building a global wallet for Africans to get paid across borders and hold more stable currencies. Join with my link to reserve your spot and lock in your country's estimated launch bonus after qualifying activation.\n\nI can earn an estimated ${inviterReferralReward} if your signup qualifies. Join here: ${referralLink}`,
      };
    case "x":
      return {
        body: `I joined the Peso waitlist 🌍—a global wallet being built for Africans to get paid across borders and hold more stable currencies. Join with my link to reserve your country's estimated launch bonus after qualifying activation: ${referralLink}`,
      };
    case "facebook":
      return {
        body: `I just joined the Peso waitlist. Peso is building a global wallet for Africans to receive money across borders and hold more stable currencies. Join with my link to reserve your spot and lock in your country's estimated launch bonus after qualifying activation. I can earn an estimated ${inviterReferralReward} if your signup qualifies: ${referralLink}`,
      };
    case "linkedin":
      return {
        body: policy.isInternational
          ? `I joined the Peso waitlist. Peso is building a global wallet designed to make cross-border payments and holding more stable currencies easier. Join with my link to reserve your spot and qualify for your country's estimated launch bonus after activation. I can earn an estimated ${inviterReferralReward} if your signup qualifies: ${referralLink}`
          : `I joined the Peso waitlist. Peso is building a global wallet for Africans to receive money across borders and hold more stable currencies. Join with my link to reserve your spot and qualify for your country's estimated launch bonus after activation. I can earn an estimated ${inviterReferralReward} if your signup qualifies: ${referralLink}`,
      };
    case "email":
      return {
        subject: "Join me on the Peso waitlist—reserve your country's launch bonus",
        body: `Hey,\n\nI just joined the Peso waitlist. Peso is building a global wallet for Africans to receive money across borders and hold more stable currencies.\n\nJoin with my link to reserve your spot and lock in your country's estimated launch bonus after qualifying activation. I can earn an estimated ${inviterReferralReward} if your signup qualifies.\n\nJoin here: ${referralLink}`,
      };
    default:
      return { body: referralLink };
  }
}

function getGeneralWaitlistShareMessage(
  channel: ShareChannel,
  referralLink: string,
): ShareMessage {
  switch (channel) {
    case "whatsapp":
    case "telegram":
      return {
        body: `I just joined the Peso waitlist 🌍\n\nPeso is building a global wallet for Africans to get paid across borders and hold more stable currencies. Reserve your spot here: ${referralLink}`,
      };
    case "x":
      return {
        body: `I joined the Peso waitlist 🌍—a global wallet being built for Africans to get paid across borders and hold more stable currencies. Reserve your spot: ${referralLink}`,
      };
    case "facebook":
      return {
        body: `I just joined the Peso waitlist. Peso is building a global wallet for Africans to receive money across borders and hold more stable currencies. Reserve your spot here: ${referralLink}`,
      };
    case "linkedin":
      return {
        body: `I joined the Peso waitlist. Peso is building a global wallet designed to make cross-border payments and holding more stable currencies easier. Reserve your spot here: ${referralLink}`,
      };
    case "email":
      return {
        subject: "Join me on the Peso waitlist",
        body: `Hey,\n\nI just joined the Peso waitlist. Peso is building a global wallet for Africans to receive money across borders and hold more stable currencies.\n\nReserve your spot here: ${referralLink}`,
      };
    default:
      return { body: referralLink };
  }
}
