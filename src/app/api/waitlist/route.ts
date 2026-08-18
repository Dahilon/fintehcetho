import {
  getCountries,
  type CountryCode,
} from "libphonenumber-js";
import { readBoundedJson } from "@/lib/http/read-json";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  getRequestIp,
  getIpNetworkIdentity,
  hashPrivateValue,
  looksObviouslyFakePhone,
  verifyTurnstileToken,
} from "@/lib/waitlist/security";
import { validateCanonicalMobilePhone } from "@/lib/waitlist/phone-validation";
import { getActiveWaitlistRewardCampaign } from "@/lib/waitlist/reward-campaign-server";
import { getActiveRewardPolicy } from "@/lib/rewards";
import type { RewardPolicy } from "@/lib/reward-policy";
import type { WaitlistRewardCampaign } from "@/lib/waitlist/reward-campaign";

export const runtime = "nodejs";

type JoinWaitlistBody = {
  phoneNumber: string;
  email?: string | null;
  countryCode: string;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown) {
  return value === undefined || value === null || typeof value === "string";
}

function isJoinWaitlistBody(value: unknown): value is JoinWaitlistBody {
  if (
    !isRecord(value) ||
    typeof value.phoneNumber !== "string" ||
    typeof value.countryCode !== "string"
  ) {
    return false;
  }

  const optionalStringFields = [
    "email",
    "referralCode",
    "languageCode",
    "timezoneName",
    "sessionId",
    "deviceId",
    "shareToken",
    "referralChannel",
    "turnstileToken",
  ];

  if (
    optionalStringFields.some((field) => !isOptionalString(value[field])) ||
    (value.formStartedAt !== undefined &&
      (typeof value.formStartedAt !== "number" ||
        !Number.isFinite(value.formStartedAt)))
  ) {
    return false;
  }

  if (value.acquisition !== undefined && value.acquisition !== null) {
    if (!isRecord(value.acquisition)) {
      return false;
    }

    if (
      Object.values(value.acquisition).some(
        (fieldValue) => !isOptionalString(fieldValue),
      )
    ) {
      return false;
    }
  }

  return true;
}

async function readJoinWaitlistBody(request: Request) {
  const result = await readBoundedJson(request);

  if (!result.ok) {
    return { error: result.error, status: result.status } as const;
  }

  if (!isJoinWaitlistBody(result.value)) {
    return { error: "Enter valid waitlist details.", status: 400 } as const;
  }

  return { body: result.value } as const;
}

function hasHoneypotValue(value: unknown) {
  if (value === undefined || value === null) {
    return false;
  }

  return typeof value === "string" ? value.trim().length > 0 : true;
}

function waitlistStatusResponse(
  entry: Record<string, unknown>,
  rewardPolicy: RewardPolicy | null,
  rewardCampaign: WaitlistRewardCampaign,
) {
  const qualifiedReferrals = Number(entry.qualified_referrals);
  const leaderboardRank = Number(entry.leaderboard_rank);
  const signupReward = rewardPolicy
    ? rewardPolicy.signupReward
    : Number(entry.signup_reward);
  const referralReward = rewardPolicy
    ? rewardPolicy.referralReward
    : Number(entry.referral_reward);
  const currentReward = Number(entry.current_reward);

  return {
    memberId: entry.member_id,
    phoneNumber: entry.phone_e164,
    countryCode: entry.country_code,
    peopleAhead: Number(entry.people_ahead),
    referralCode: entry.referral_code,
    preferredUsername: entry.preferred_username,
    currencyCode: rewardPolicy?.currencyCode ?? entry.currency_code,
    currencyLocale: rewardPolicy?.currencyLocale ?? "en-US",
    currencySymbol: rewardPolicy?.currencySymbol ?? null,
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
    leaderboardRank,
    rewardCampaignKey: rewardCampaign.campaignKey,
    rewardWinnerLimit: rewardCampaign.winnerLimit,
    referralPointsPerQualifiedSignup:
      rewardCampaign.pointsPerQualifiedReferral,
    provisionalRewardEligible:
      leaderboardRank > 0 && leaderboardRank <= rewardCampaign.winnerLimit,
    rewardCampaignStatus: rewardCampaign.status,
    rewardCampaignCutoffAt: rewardCampaign.cutoffAt,
    rewardTermsVersion: rewardCampaign.termsVersion,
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

function cleanOptionalEmail(value: unknown) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const normalizedEmail = value.trim().toLowerCase();

  if (
    normalizedEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    return undefined;
  }

  return normalizedEmail;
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

function cleanReferralCode(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const referralCode = value.trim().toUpperCase();
  return /^FT-[A-Z0-9]{6,12}$/.test(referralCode) ? referralCode : null;
}

export async function POST(request: Request) {
  try {
    const parsedBody = await readJoinWaitlistBody(request);

    if ("error" in parsedBody) {
      return Response.json(
        { error: parsedBody.error },
        { status: parsedBody.status },
      );
    }

    const body = parsedBody.body;
    const email = cleanOptionalEmail(body.email);

    if (email === undefined) {
      return Response.json(
        { error: "Enter a valid email address or leave it blank." },
        { status: 400 },
      );
    }

    const acquisition = body.acquisition ?? {};
    const forwardedIp = getRequestIp(request);
    const ipNetworkIdentity = getIpNetworkIdentity(forwardedIp);
    const userAgent = request.headers.get("user-agent");
    const submittedPhoneHash = hashPrivateValue(
      `submitted:${body.phoneNumber.trim().slice(0, 128)}`,
    );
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
    const getSecurityEventBase = (eventPhoneHash: string) => ({
      p_member_id: null,
      p_phone_hash: eventPhoneHash,
      p_ip_hash: ipHash,
      p_user_agent_hash: userAgentHash,
      p_session_hash: sessionHash,
      p_device_hash: deviceHash,
      p_ip_network_hash: ipNetworkHash,
      p_properties: {},
    });
    const checkRateLimit = async (rateLimitPhoneHash: string) => {
      const { data, error } = await supabase.rpc(
        "check_waitlist_signup_rate_limit",
        {
          p_phone_hash: rateLimitPhoneHash,
          p_ip_hash: ipHash,
          p_user_agent_hash: userAgentHash,
          p_session_hash: sessionHash,
          p_device_hash: deviceHash,
          p_ip_network_hash: ipNetworkHash,
        },
      );

      if (error) {
        throw new Error(`Rate-limit check failed: ${error.code}`);
      }

      return Array.isArray(data) ? data[0] : data;
    };
    const rateLimitResponse = (rateLimit: Record<string, unknown> | null) => {
      const retryAfter = Number(rateLimit?.retry_after_seconds) || 600;

      return Response.json(
        { error: "Too many attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    };

    if (
      hasHoneypotValue(body.companyWebsite) ||
      hasHoneypotValue(body.userMiddleNameConfirm)
    ) {
      const honeypotRateLimit = await checkRateLimit(submittedPhoneHash);

      if (honeypotRateLimit?.allowed) {
        await supabase.rpc("record_waitlist_security_event", {
          p_event_name: "honeypot_triggered",
          p_reason: "hidden_field_completed",
          ...getSecurityEventBase(submittedPhoneHash),
        });
      }

      return Response.json({ accepted: true }, { status: 202 });
    }

    const requestedCountry = body.countryCode.toUpperCase() as CountryCode;

    if (!getCountries().includes(requestedCountry)) {
      const rateLimit = await checkRateLimit(submittedPhoneHash);

      if (!rateLimit?.allowed) {
        return rateLimitResponse(rateLimit);
      }

      await supabase.rpc("record_waitlist_security_event", {
        p_event_name: "phone_validation_failed",
        p_reason: "invalid_country",
        ...getSecurityEventBase(submittedPhoneHash),
      });
      return Response.json({ error: "Select a valid country." }, { status: 400 });
    }

    const phoneValidation = validateCanonicalMobilePhone(
      body.phoneNumber,
      requestedCountry,
    );

    if (!phoneValidation.valid) {
      const rateLimit = await checkRateLimit(submittedPhoneHash);

      if (!rateLimit?.allowed) {
        return rateLimitResponse(rateLimit);
      }

      await supabase.rpc("record_waitlist_security_event", {
        p_event_name: "phone_validation_failed",
        p_reason: phoneValidation.reason,
        ...getSecurityEventBase(submittedPhoneHash),
      });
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
    const phoneHash = hashPrivateValue(parsedNumber.number);
    const securityEventBase = getSecurityEventBase(phoneHash);
    const rateLimit = await checkRateLimit(phoneHash);

    if (!rateLimit?.allowed) {
      return rateLimitResponse(rateLimit);
    }

    const formAge =
      typeof body.formStartedAt === "number" ? Date.now() - body.formStartedAt : 0;

    if (formAge < 1_200 || formAge > 86_400_000) {
      await supabase.rpc("record_waitlist_security_event", {
        p_event_name: "form_too_fast",
        p_reason: formAge < 1_200 ? "submitted_too_fast" : "invalid_form_age",
        ...securityEventBase,
      });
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
    const rewardCampaign = await getActiveWaitlistRewardCampaign();
    const { data, error } = await supabase.rpc("join_waitlist_serialized", {
      p_phone_e164: parsedNumber.number,
      p_phone_hash: phoneHash,
      p_country_code: normalizedCountry,
      p_referral_code_used: cleanReferralCode(body.referralCode),
      p_language_code: cleanOptionalText(body.languageCode, 20),
      p_acquisition_source: cleanOptionalText(acquisition.source),
      p_acquisition_medium: cleanOptionalText(acquisition.medium),
      p_acquisition_campaign: cleanOptionalText(acquisition.campaign),
      p_acquisition_content: cleanOptionalText(acquisition.content),
      p_acquisition_term: cleanOptionalText(acquisition.term),
      p_landing_path: cleanOptionalText(acquisition.landingPath, 500),
      p_consent_version: rewardCampaign.termsVersion,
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
      if (error.message?.includes("WAITLIST_ENTRY_UNAVAILABLE")) {
        return Response.json(
          { error: "This waitlist entry is unavailable." },
          { status: 403 },
        );
      }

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

    if (email) {
      const { data: memberData, error: memberReadError } = await supabase
        .from("waitlist_members")
        .select("metadata")
        .eq("id", entry.member_id)
        .single();

      if (memberReadError) {
        console.error("Waitlist email metadata read failed", memberReadError.code);
        return Response.json(
          {
            error:
              "Your spot was saved, but we could not save your email. Please try again.",
          },
          { status: 500 },
        );
      }

      const existingMetadata = isRecord(memberData?.metadata)
        ? memberData.metadata
        : {};
      const { error: emailError } = await supabase
        .from("waitlist_members")
        .update({
          metadata: {
            ...existingMetadata,
            contact_email: email,
          },
        })
        .eq("id", entry.member_id);

      if (emailError) {
        console.error("Waitlist email save failed", emailError.code);
        return Response.json(
          {
            error:
              "Your spot was saved, but we could not save your email. Please try again.",
          },
          { status: 500 },
        );
      }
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
    const loadStatus = () =>
      supabase.rpc("get_waitlist_status_v2", {
        p_member_id: entry.member_id,
        p_referral_code: entry.referral_code,
      });
    let statusResult = await loadStatus();
    let statusEntry = Array.isArray(statusResult.data)
      ? statusResult.data[0]
      : statusResult.data;

    if (statusResult.error || !statusEntry) {
      statusResult = await loadStatus();
      statusEntry = Array.isArray(statusResult.data)
        ? statusResult.data[0]
        : statusResult.data;
    }

    if (statusResult.error || !statusEntry) {
      return Response.json(
        {
          accepted: true,
          statusPending: true,
          memberId: entry.member_id,
          referralCode: entry.referral_code,
          countryCode: entry.country_code,
        },
        {
          status: 202,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
    const rewardPolicy = await getActiveRewardPolicy(
      String(statusEntry.country_code),
    );

    return Response.json(
      {
        ...waitlistStatusResponse(statusEntry, rewardPolicy, rewardCampaign),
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
    const referralCode = cleanReferralCode(
      requestUrl.searchParams.get("referralCode"),
    );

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
    const [rewardPolicy, rewardCampaign] = await Promise.all([
      getActiveRewardPolicy(String(entry.country_code)),
      getActiveWaitlistRewardCampaign(),
    ]);

    return Response.json(waitlistStatusResponse(entry, rewardPolicy, rewardCampaign), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Could not load your waitlist status." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const parsedBody = await readBoundedJson(request, 2_048);

    if (!parsedBody.ok) {
      return Response.json(
        { error: parsedBody.error },
        { status: parsedBody.status },
      );
    }

    if (!isRecord(parsedBody.value)) {
      return Response.json(
        { error: "Enter valid username claim details." },
        { status: 400 },
      );
    }

    const body = parsedBody.value as ClaimUsernameBody;
    const memberId = cleanUuid(body.memberId);
    const referralCode = cleanReferralCode(body.referralCode);
    const username =
      typeof body.username === "string" ? body.username.trim().toLowerCase() : "";

    if (
      !memberId ||
      !referralCode ||
      !/^[a-z0-9_]{3,24}$/.test(username)
    ) {
      return Response.json(
        { error: "Use 3–24 letters, numbers, or underscores." },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("claim_waitlist_username", {
      p_member_id: memberId,
      p_referral_code: referralCode,
      p_username: username,
    });

    if (error) {
      const conflict = error.code === "23505";
      return Response.json(
        {
          error: conflict
            ? "That username is already claimed."
            : "Could not claim that username.",
        },
        { status: conflict ? 409 : 400 },
      );
    }

    return Response.json(
      { username: data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Could not save that username." }, { status: 500 });
  }
}
