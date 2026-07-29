import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getActiveRewardPolicy } from "@/lib/rewards";
import { getRequestIp, hashPrivateValue } from "@/lib/waitlist/security";
import {
  getWaitlistShareMessage,
  type ShareChannel,
} from "@/lib/waitlist/share-messages";

export const runtime = "nodejs";

type ShareBody = {
  memberId?: string;
  referralCode?: string;
  channel?: string;
  sessionId?: string | null;
};

const supportedChannels = new Set([
  "copy",
  "x",
  "facebook",
  "whatsapp",
  "telegram",
  "linkedin",
  "email",
  "other",
]);

function getSessionId(request: Request, fallback?: string | null) {
  return (fallback ?? request.headers.get("x-waitlist-session"))?.slice(0, 100) ?? null;
}

function getTrackedReferralUrl(request: Request, referralCode: string, channel: string, shareToken: string) {
  const referralUrl = new URL("/", request.url);
  referralUrl.searchParams.set("ref", referralCode.toUpperCase());
  referralUrl.searchParams.set("via", channel);
  referralUrl.searchParams.set("share", shareToken);
  return referralUrl;
}

async function checkShareRateLimit(request: Request, memberId: string) {
  const ip = getRequestIp(request);
  const ipHash = ip ? hashPrivateValue(ip) : null;
  const supabase = getSupabaseAdmin();
  const { data: allowed, error } = await supabase.rpc(
    "check_waitlist_share_rate_limit",
    {
      p_member_id: memberId,
      p_ip_hash: ipHash,
    },
  );

  if (error || !allowed) {
    return { allowed: false, ipHash };
  }

  return { allowed: true, ipHash };
}

export async function GET(request: Request) {
  try {
    const requestUrl = new URL(request.url);
    const memberId = requestUrl.searchParams.get("memberId");
    const referralCode = requestUrl.searchParams.get("referralCode");
    const channel = requestUrl.searchParams.get("channel")?.toLowerCase();

    if (!memberId || !referralCode || !channel || channel === "copy" || !supportedChannels.has(channel)) {
      return Response.json({ error: "Invalid share link." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const rateLimit = await checkShareRateLimit(request, memberId);

    if (!rateLimit.allowed) {
      return Response.json(
        { error: "Too many share attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": "600" } },
      );
    }

    const [{ data: shareToken, error: shareError }, { data: member, error: memberError }] =
      await Promise.all([
        supabase.rpc("record_waitlist_share_v2", {
          p_member_id: memberId,
          p_referral_code: referralCode,
          p_channel: channel,
          p_session_id: getSessionId(request, requestUrl.searchParams.get("sessionId")),
          p_metadata: { action: "share_destination_opened" },
        }),
        supabase
          .from("waitlist_members")
          .select("country_code")
          .eq("id", memberId)
          .eq("referral_code", referralCode.toUpperCase())
          .single(),
      ]);

    if (shareError || memberError || !shareToken || !member) {
      return Response.json({ error: "Could not open that share link." }, { status: 400 });
    }
    const rewardPolicy = await getActiveRewardPolicy(member.country_code);

    if (!rewardPolicy) {
      return Response.json(
        { error: "Rewards are not available for this country." },
        { status: 400 },
      );
    }

    await supabase.rpc("record_waitlist_security_event", {
      p_event_name: "share_destination_opened",
      p_member_id: memberId,
      p_ip_hash: rateLimit.ipHash,
      p_properties: { channel },
    });

    const trackedReferralUrl = getTrackedReferralUrl(
      request,
      referralCode,
      channel,
      shareToken,
    ).toString();
    const shareMessage = getWaitlistShareMessage(
      channel as ShareChannel,
      rewardPolicy,
      trackedReferralUrl,
    );
    const encodedUrl = encodeURIComponent(trackedReferralUrl);
    const encodedText = encodeURIComponent(shareMessage.body);
    const outboundUrls: Record<string, string> = {
      x: `https://twitter.com/intent/tweet?text=${encodedText}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`,
      whatsapp: `https://wa.me/?text=${encodedText}`,
      telegram: `https://t.me/share/url?text=${encodedText}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}&summary=${encodedText}`,
      email: `mailto:?subject=${encodeURIComponent(shareMessage.subject ?? "")}&body=${encodedText}`,
      other: trackedReferralUrl,
    };

    return new Response(null, {
      status: 302,
      headers: {
        Location: outboundUrls[channel] ?? trackedReferralUrl,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return Response.json({ error: "Could not open that share link." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ShareBody;

    if (!body.memberId || !body.referralCode || !body.channel) {
      return Response.json({ error: "Missing share details." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const channel = body.channel.toLowerCase();

    if (!supportedChannels.has(channel)) {
      return Response.json({ error: "Unsupported share channel." }, { status: 400 });
    }

    const rateLimit = await checkShareRateLimit(request, body.memberId);

    if (!rateLimit.allowed) {
      return Response.json(
        { error: "Too many share attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": "600" } },
      );
    }

    const { data: shareToken, error } = await supabase.rpc("record_waitlist_share_v2", {
      p_member_id: body.memberId,
      p_referral_code: body.referralCode,
      p_channel: channel,
      p_session_id: getSessionId(request, body.sessionId),
      p_metadata: {},
    });

    if (error) {
      return Response.json({ error: "Could not record share." }, { status: 400 });
    }

    await supabase.rpc("record_waitlist_security_event", {
      p_event_name: "share_destination_opened",
      p_member_id: body.memberId,
      p_ip_hash: rateLimit.ipHash,
      p_properties: { channel },
    });

    const referralUrl = getTrackedReferralUrl(
      request,
      body.referralCode,
      channel,
      shareToken,
    );

    return Response.json(
      { referralUrl: referralUrl.toString(), shareToken },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Could not record share." }, { status: 500 });
  }
}
