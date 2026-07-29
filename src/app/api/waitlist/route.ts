import {
  getCountries,
  type CountryCode,
} from "libphonenumber-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  getRequestIp,
  getIpNetworkIdentity,
  hashPrivateValue,
  looksObviouslyFakePhone,
  verifyTurnstileToken,
} from "@/lib/waitlist/security";
import { validateCanonicalMobilePhone } from "@/lib/waitlist/phone-validation";
import { getActiveRewardPolicy } from "@/lib/rewards";
import type { RewardPolicy } from "@/lib/reward-policy";

export const runtime = "nodejs";

type JoinWaitlistBody = {
  phoneNumber?: string;
  countryCode?: string;
  referralCode?: string | null;
  languageCode?: string | null;
  timezoneName?: string | null;
  sessionId?: string | null;
  deviceId?: string | null;
  shareToken?: string | null;
  referralChannel?: string | null;
  turnstileToken?: string | null;
  formStartedAt?: number;
  companyWebsite?: string | null;
  userMiddleNameConfirm?: string | null;
  acquisition?: {
    source?: string | null;
    medium?: string | null;
    campaign?: string | null;
    content?: string | null;
    term?: string | null;
    landingPath?: string | null;
    initialReferrer?: string | null;
  };
};

type ClaimUsernameBody = {
  memberId?: string;
  referralCode?: string;
  username?: string;
};

function waitlistStatusResponse(
  entry: Record<string, unknown>,
  rewardPolicy: RewardPolicy | null,
) {
  const qualifiedReferrals = Number(entry.qualified_referrals);
  const signupReward = rewardPolicy
    ? rewardPolicy.signupReward
    : Number(entry.signup_reward);
  const referralReward = rewardPolicy
    ? rewardPolicy.referralReward
    : Number(entry.referral_reward);
  const currentReward = rewardPolicy
    ? signupReward + referralReward * qualifiedReferrals
    : Number(entry.current_reward);

  return {
    memberId: entry.member_id,
    phoneNumber: entry.phone_e164,
    countryCode: entry.country_code,
    peopleAhead: Number(entry.people_ahead),
    referralCode: entry.referral_code,
    currencyCode: rewardPolicy?.currencyCode ?? entry.currency_code,
    signupReward,
    referralReward,
    currentReward,
    qualifiedReferrals,
    shareCount: Number(entry.share_count),
    currentTierKey: entry.current_tier_key,
    currentTierName: entry.current_tier_name,
    nextTierKey: entry.next_tier_key,
    nextTierName: entry.next_tier_name,
    referralsToNextTier: Number(entry.referrals_to_next_tier),
    priorityPoints: Number(entry.priority_points),
    leaderboardPoints: Number(entry.leaderboard_points),
    leaderboardRank: Number(entry.leaderboard_rank),
    rewardPolicyVersion: rewardPolicy?.version ?? null,
    rewardPolicyUpdatedAt: rewardPolicy?.updatedAt ?? null,
    rewardPolicyCode: rewardPolicy?.policyCode ?? null,
    isInternationalReward: rewardPolicy?.isInternational ?? false,
  };
}

function cleanOptionalText(value: unknown, maximumLength = 160) {
  if (typeof value !== "string") {
    return null;
  }

  const cleanedValue = value.trim();
  return cleanedValue ? cleanedValue.slice(0, maximumLength) : null;
}

function cleanCountryCode(value: string | null) {
  const countryCode = value?.toUpperCase();
  return countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : null;
}

function cleanUuid(value: unknown) {
  if (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    return value;
  }

  return null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as JoinWaitlistBody;
    const requestedCountry = body.countryCode?.toUpperCase() as CountryCode | undefined;

    if (!requestedCountry || !getCountries().includes(requestedCountry)) {
      return Response.json({ error: "Select a valid country." }, { status: 400 });
    }

    const phoneValidation = validateCanonicalMobilePhone(
      body.phoneNumber ?? "",
      requestedCountry,
    );

    if (!phoneValidation.valid) {
      return Response.json(
        {
          error:
            phoneValidation.reason === "non_mobile_number"
              ? "Enter a valid mobile number. Fixed-line, VoIP, and temporary number ranges are not accepted."
              : "Enter a valid phone number using digits only.",
        },
        { status: 400 },
      );
    }

    const parsedNumber = phoneValidation.phoneNumber;
    const normalizedCountry = parsedNumber.country ?? requestedCountry;
    const acquisition = body.acquisition ?? {};
    const forwardedIp = getRequestIp(request);
    const ipNetworkIdentity = getIpNetworkIdentity(forwardedIp);
    const userAgent = request.headers.get("user-agent");
    const phoneHash = hashPrivateValue(parsedNumber.number);
    const ipHash = forwardedIp ? hashPrivateValue(forwardedIp) : null;
    const ipNetworkHash = ipNetworkIdentity
      ? hashPrivateValue(ipNetworkIdentity)
      : null;
    const userAgentHash = userAgent ? hashPrivateValue(userAgent) : null;
    const sessionId = cleanOptionalText(body.sessionId, 100);
    const sessionHash = sessionId ? hashPrivateValue(sessionId) : null;
    const deviceId = cleanUuid(body.deviceId);
    const deviceHash = deviceId ? hashPrivateValue(deviceId) : null;
    const supabase = getSupabaseAdmin();
    const securityEventBase = {
      p_member_id: null,
      p_phone_hash: phoneHash,
      p_ip_hash: ipHash,
      p_user_agent_hash: userAgentHash,
      p_session_hash: sessionHash,
      p_device_hash: deviceHash,
      p_ip_network_hash: ipNetworkHash,
      p_properties: {},
    };
    const { data: rateLimitData, error: rateLimitError } = await supabase.rpc(
      "check_waitlist_signup_rate_limit",
      {
        p_phone_hash: phoneHash,
        p_ip_hash: ipHash,
        p_user_agent_hash: userAgentHash,
        p_session_hash: sessionHash,
        p_device_hash: deviceHash,
        p_ip_network_hash: ipNetworkHash,
      },
    );
    const rateLimit = Array.isArray(rateLimitData) ? rateLimitData[0] : rateLimitData;

    if (rateLimitError) {
      throw new Error(`Rate-limit check failed: ${rateLimitError.code}`);
    }

    if (!rateLimit?.allowed) {
      const retryAfter = Number(rateLimit?.retry_after_seconds) || 600;
      return Response.json(
        { error: "Too many attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    }

    if (body.companyWebsite || body.userMiddleNameConfirm) {
      await supabase.rpc("record_waitlist_security_event", {
        p_event_name: "honeypot_triggered",
        p_reason: "hidden_field_completed",
        ...securityEventBase,
      });
      return Response.json({ accepted: true }, { status: 202 });
    }

    const formAge =
      typeof body.formStartedAt === "number" ? Date.now() - body.formStartedAt : 0;

    if (formAge < 1_200 || formAge > 86_400_000) {
      await supabase.rpc("record_waitlist_security_event", {
        p_event_name: "form_too_fast",
        p_reason: formAge < 1_200 ? "submitted_too_fast" : "invalid_form_age",
        ...securityEventBase,
      });
      return Response.json(
        { error: "Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": "2" } },
      );
    }

    if (looksObviouslyFakePhone(parsedNumber.nationalNumber)) {
      await supabase.rpc("record_waitlist_security_event", {
        p_event_name: "suspicious_phone",
        p_reason: "obvious_number_pattern",
        ...securityEventBase,
      });
      return Response.json({ error: "Enter a real phone number." }, { status: 400 });
    }

    if (!body.turnstileToken) {
      await supabase.rpc("record_waitlist_security_event", {
        p_event_name: "turnstile_failed",
        p_reason: "missing_token",
        ...securityEventBase,
      });
      return Response.json(
        { error: "Complete the security check and try again." },
        { status: 400 },
      );
    }

    const turnstile = await verifyTurnstileToken(body.turnstileToken, forwardedIp);

    await supabase.rpc("record_waitlist_security_event", {
      p_event_name: turnstile.success ? "turnstile_passed" : "turnstile_failed",
      p_reason: turnstile.reason,
      ...securityEventBase,
    });

    if (!turnstile.success) {
      return Response.json(
        { error: "The security check expired. Please try again." },
        { status: 400 },
      );
    }

    const networkCountry = cleanCountryCode(
      request.headers.get("x-vercel-ip-country") ??
        request.headers.get("cf-ipcountry") ??
        request.headers.get("x-country-code"),
    );
    const { data, error } = await supabase.rpc("join_waitlist_tracked", {
      p_phone_e164: parsedNumber.number,
      p_phone_hash: phoneHash,
      p_country_code: normalizedCountry,
      p_referral_code_used: cleanOptionalText(body.referralCode, 20),
      p_language_code: cleanOptionalText(body.languageCode, 20),
      p_acquisition_source: cleanOptionalText(acquisition.source),
      p_acquisition_medium: cleanOptionalText(acquisition.medium),
      p_acquisition_campaign: cleanOptionalText(acquisition.campaign),
      p_acquisition_content: cleanOptionalText(acquisition.content),
      p_acquisition_term: cleanOptionalText(acquisition.term),
      p_landing_path: cleanOptionalText(acquisition.landingPath, 500),
      p_consent_version: "waitlist-v1",
      p_metadata: {
        ip_hash: ipHash,
        ip_network_hash: ipNetworkHash,
        user_agent_hash: userAgentHash,
        device_hash: deviceHash,
      },
      p_selected_country_code: requestedCountry,
      p_network_country_code: networkCountry,
      p_timezone_name: cleanOptionalText(body.timezoneName, 80),
      p_initial_referrer: cleanOptionalText(acquisition.initialReferrer, 500),
      p_session_id: sessionId,
      p_ip_hash: ipHash,
      p_user_agent_hash: userAgentHash,
      p_share_token: cleanUuid(body.shareToken),
      p_referral_channel: cleanOptionalText(body.referralChannel, 20),
    });

    if (error) {
      console.error("Waitlist signup failed", error.code);
      return Response.json(
        { error: "We could not save your waitlist spot. Please try again." },
        { status: 500 },
      );
    }

    const entry = Array.isArray(data) ? data[0] : data;

    if (!entry) {
      return Response.json(
        { error: "We could not save your waitlist spot. Please try again." },
        { status: 500 },
      );
    }

    await supabase.rpc("record_waitlist_security_event", {
      p_event_name: "signup_completed",
      p_member_id: entry.member_id,
      p_reason: entry.is_new ? "new_member" : "existing_member",
      p_phone_hash: phoneHash,
      p_ip_hash: ipHash,
      p_user_agent_hash: userAgentHash,
      p_session_hash: sessionHash,
      p_properties: { country_code: entry.country_code },
    });
    const { data: statusData, error: statusError } = await supabase.rpc(
      "get_waitlist_status_v2",
      {
        p_member_id: entry.member_id,
        p_referral_code: entry.referral_code,
      },
    );
    const statusEntry = Array.isArray(statusData) ? statusData[0] : statusData;

    if (statusError || !statusEntry) {
      throw new Error(`Waitlist status failed: ${statusError?.code ?? "empty"}`);
    }
    const rewardPolicy = await getActiveRewardPolicy(
      String(statusEntry.country_code),
    );

    return Response.json(
      {
        ...waitlistStatusResponse(statusEntry, rewardPolicy),
        isNew: entry.is_new,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("Waitlist route error", error instanceof Error ? error.message : "Unknown error");
    return Response.json(
      { error: "The waitlist is temporarily unavailable. Please try again." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  try {
    const requestUrl = new URL(request.url);
    const memberId = cleanUuid(requestUrl.searchParams.get("memberId"));
    const referralCode = cleanOptionalText(requestUrl.searchParams.get("referralCode"), 20);

    if (!memberId || !referralCode) {
      return Response.json({ error: "Missing waitlist details." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("get_waitlist_status_v2", {
      p_member_id: memberId,
      p_referral_code: referralCode,
    });
    const entry = Array.isArray(data) ? data[0] : data;

    if (error || !entry) {
      return Response.json({ error: "Waitlist entry not found." }, { status: 404 });
    }
    const rewardPolicy = await getActiveRewardPolicy(String(entry.country_code));

    return Response.json(waitlistStatusResponse(entry, rewardPolicy), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Could not load your waitlist status." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as ClaimUsernameBody;

    if (!body.memberId || !body.referralCode || !body.username) {
      return Response.json({ error: "Missing username claim details." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("claim_waitlist_username", {
      p_member_id: body.memberId,
      p_referral_code: body.referralCode,
      p_username: body.username,
    });

    if (error) {
      const conflict = error.code === "23505";
      return Response.json(
        { error: conflict ? "That username is already claimed." : error.message },
        { status: conflict ? 409 : 400 },
      );
    }

    return Response.json({ username: data });
  } catch {
    return Response.json({ error: "Could not save that username." }, { status: 500 });
  }
}
