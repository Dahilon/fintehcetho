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

  const userSignupReward = formatRewardAmount(
    policy.signupReward,
    policy.currencyCode,
    policy.currencyLocale,
    policy.currencySymbol,
  );
  const friendSignupReward = formatRewardAmount(
    policy.signupReward,
    policy.currencyCode,
    policy.currencyLocale,
    policy.currencySymbol,
  );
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
        body: `I just signed up for this new international wallet. I'm getting a free ${userSignupReward} cash reward locked in my vault to stop my money from losing value. If you sign up using my link below, you get a ${friendSignupReward} bonus too, and I earn ${inviterReferralReward} when your signup qualifies. Grab your spot before the queue closes: ${referralLink}`,
      };
    case "x":
      return {
        body: `Local currency drops are getting out of hand. 📉 I just signed up for an international wallet to freeze my cash value and bypass cross-border limits. Join via my link for a free ${friendSignupReward} launch reward. I earn ${inviterReferralReward} when your signup qualifies: ${referralLink}`,
      };
    case "facebook":
      return {
        body: `I just signed up for a new cross-border international wallet built to stop currency devaluation. They are giving out launch rewards to early members. I just claimed mine, and if you sign up using my referral link, you will secure an estimated ${friendSignupReward} bonus in your vault. I earn an estimated ${inviterReferralReward} when your signup qualifies. Join the waitlist here: ${referralLink}`,
      };
    case "linkedin":
      return {
        body: policy.isInternational
          ? `I just signed up for a new international wallet designed to simplify cross-border payments and protect cash from losing value. Registering via my link secures an estimated ${friendSignupReward} registration credit in your vault, and I earn an estimated ${inviterReferralReward} when the signup qualifies. Secure your access profile here: ${referralLink}`
          : `I just signed up for a new international wallet designed to fix cross-border payment limits and eliminate local currency devaluation for African freelancers. Registering via my link secures an estimated ${friendSignupReward} registration credit in your vault, and I earn an estimated ${inviterReferralReward} when the signup qualifies. Secure your access profile here: ${referralLink}`,
      };
    case "email":
      return {
        subject:
          "Join this international wallet waitlist with me (Free cash reward inside)",
        body: `Hey, I just signed up for the waitlist of a new international wallet built to stop currency devaluation and manage cross-border payments. My entry is already logged, and if you sign up using my link, you will get an estimated ${friendSignupReward} bonus locked in your vault for launch. I earn an estimated ${inviterReferralReward} when your signup qualifies. You can join the waitlist directly on their website using my link here: ${referralLink}`,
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
        body: `I just signed up for a new international wallet built to receive and send money globally, protect cash from losing value, and make cross-border payments easier. Grab your spot before the queue closes: ${referralLink}`,
      };
    case "x":
      return {
        body: `Cross-border payments should be easier. I just joined the waitlist for an international wallet built to receive and send money globally and protect cash from losing value. Check it out: ${referralLink}`,
      };
    case "facebook":
      return {
        body: `I just signed up for a new international wallet built to make cross-border payments easier, receive and send money globally, and protect cash from losing value. Join the waitlist here: ${referralLink}`,
      };
    case "linkedin":
      return {
        body: `I just joined the waitlist for a new international wallet designed to simplify cross-border payments, help people receive and send money globally, and protect cash from losing value. Secure your access here: ${referralLink}`,
      };
    case "email":
      return {
        subject: "Join this international wallet waitlist with me",
        body: `Hey, I just signed up for the waitlist of a new international wallet built to simplify cross-border payments, receive and send money globally, and protect cash from losing value. You can join directly using my link here: ${referralLink}`,
      };
    default:
      return { body: referralLink };
  }
}
