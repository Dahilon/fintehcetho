"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import {
  CheckCircle2,
  Copy,
  Gift,
  Link as LinkIcon,
  Shield,
  Users,
  X,
} from "lucide-react";
import {
  FaEnvelope,
  FaFacebookF,
  FaLinkedinIn,
  FaTelegram,
  FaWhatsapp,
  FaXTwitter,
} from "react-icons/fa6";
import { AsYouType, type CountryCode } from "libphonenumber-js/max";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AnimatedGroup } from "@/components/ui/animated-group";
import type { AnimatedGroupVariants } from "@/components/ui/animated-group";
import { LanguageSelector } from "@/components/language-selector";
import {
  formatRewardAmount,
  type RewardPolicy,
} from "@/lib/reward-policy";
import { cn } from "@/lib/utils";
import {
  normalizeNationalPhoneDigits,
  validateNationalMobilePhone,
} from "@/lib/waitlist/phone-validation";
import {
  WAITLIST_POINTS_PER_QUALIFIED_REFERRAL,
  WAITLIST_REWARD_WINNER_LIMIT,
} from "@/lib/waitlist/reward-campaign";

const turnstileSiteKey =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
  (process.env.NODE_ENV === "production" ? "" : "1x00000000000000000000BB");

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      appearance: "interaction-only";
      size: "flexible";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type CountryOption = {
  iso: CountryCode;
  flag: string;
  label: string;
  dialCode: string;
};

const waitlistAvatars = [
  "/waitlist-avatars/avatar-1.webp",
  "/waitlist-avatars/avatar-2.webp",
  "/waitlist-avatars/avatar-3.webp",
  "/waitlist-avatars/avatar-4.webp",
  "/waitlist-avatars/avatar-5.webp",
];

type WaitlistEntry = {
  memberId: string;
  countryCode: CountryCode;
  phoneNumber: string;
  peopleAhead: number;
  referralCode: string;
  referralUrl: string;
  preferredUsername: string | null;
  rewardCurrency: string | null;
  rewardLocale: string;
  rewardSymbol: string | null;
  signupReward: number;
  referralReward: number;
  currentReward: number;
  qualifiedReferrals: number;
  currentTierKey: string;
  currentTierName: string;
  nextTierKey: string | null;
  nextTierName: string | null;
  referralsToNextTier: number;
  priorityPoints: number;
  leaderboardPoints: number;
  leaderboardRank: number;
  rewardWinnerLimit: number;
  referralPointsPerQualifiedSignup: number;
  provisionalRewardEligible: boolean;
  rewardCampaignStatus: "live" | "frozen" | "finalized";
  rewardCampaignCutoffAt: string | null;
  isInternationalReward: boolean;
};

type WaitlistApiResponse = {
  accepted?: boolean;
  statusPending?: boolean;
  error?: string;
  memberId?: string;
  phoneNumber?: string;
  countryCode?: CountryCode;
  peopleAhead?: number;
  referralCode?: string;
  preferredUsername?: string | null;
  currencyCode?: string | null;
  currencyLocale?: string;
  currencySymbol?: string | null;
  signupReward?: number;
  referralReward?: number;
  currentReward?: number;
  qualifiedReferrals?: number;
  currentTierKey?: string;
  currentTierName?: string;
  nextTierKey?: string | null;
  nextTierName?: string | null;
  referralsToNextTier?: number;
  priorityPoints?: number;
  leaderboardPoints?: number;
  leaderboardRank?: number;
  rewardWinnerLimit?: number;
  referralPointsPerQualifiedSignup?: number;
  provisionalRewardEligible?: boolean;
  rewardCampaignStatus?: "live" | "frozen" | "finalized";
  rewardCampaignCutoffAt?: string | null;
  isInternationalReward?: boolean;
};

type RewardPolicyApiResponse = {
  error?: string;
  rewardPolicy?: RewardPolicy | null;
};

const waitlistIdentityStorageKey = "finte-waitlist-identity";

function parseWaitlistEntry(result: WaitlistApiResponse): WaitlistEntry | null {
  if (
    !result.memberId ||
    !result.phoneNumber ||
    !result.countryCode ||
    result.peopleAhead === undefined ||
    !result.referralCode ||
    result.signupReward === undefined ||
    result.referralReward === undefined ||
    result.currentReward === undefined
    || !result.currentTierKey
    || !result.currentTierName
    || result.referralsToNextTier === undefined
    || result.priorityPoints === undefined
    || result.leaderboardPoints === undefined
    || result.leaderboardRank === undefined
    || result.rewardWinnerLimit === undefined
    || result.referralPointsPerQualifiedSignup === undefined
    || result.provisionalRewardEligible === undefined
    || !result.rewardCampaignStatus
  ) {
    return null;
  }

  return {
    memberId: result.memberId,
    countryCode: result.countryCode,
    phoneNumber: result.phoneNumber,
    peopleAhead: result.peopleAhead,
    referralCode: result.referralCode,
    referralUrl: getReferralUrl(result.referralCode),
    preferredUsername: result.preferredUsername ?? null,
    rewardCurrency: result.currencyCode ?? null,
    rewardLocale: result.currencyLocale ?? "en-US",
    rewardSymbol: result.currencySymbol ?? null,
    signupReward: result.signupReward,
    referralReward: result.referralReward,
    currentReward: result.currentReward,
    qualifiedReferrals: result.qualifiedReferrals ?? 0,
    currentTierKey: result.currentTierKey,
    currentTierName: result.currentTierName,
    nextTierKey: result.nextTierKey ?? null,
    nextTierName: result.nextTierName ?? null,
    referralsToNextTier: result.referralsToNextTier,
    priorityPoints: result.priorityPoints,
    leaderboardPoints: result.leaderboardPoints,
    leaderboardRank: result.leaderboardRank,
    rewardWinnerLimit: result.rewardWinnerLimit,
    referralPointsPerQualifiedSignup:
      result.referralPointsPerQualifiedSignup,
    provisionalRewardEligible: result.provisionalRewardEligible,
    rewardCampaignStatus: result.rewardCampaignStatus,
    rewardCampaignCutoffAt: result.rewardCampaignCutoffAt ?? null,
    isInternationalReward: result.isInternationalReward ?? false,
  };
}

function getStoredWaitlistIdentity() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const storedValue = window.localStorage.getItem(waitlistIdentityStorageKey);
    const identity = storedValue
      ? (JSON.parse(storedValue) as { memberId?: unknown; referralCode?: unknown })
      : null;

    if (
      typeof identity?.memberId === "string" &&
      typeof identity.referralCode === "string"
    ) {
      return {
        memberId: identity.memberId,
        referralCode: identity.referralCode,
      };
    }
  } catch {
    window.localStorage.removeItem(waitlistIdentityStorageKey);
  }

  return null;
}

function storeWaitlistIdentity(
  entry: Pick<WaitlistEntry, "memberId" | "referralCode">,
) {
  window.localStorage.setItem(
    waitlistIdentityStorageKey,
    JSON.stringify({
      memberId: entry.memberId,
      referralCode: entry.referralCode,
    }),
  );
}

async function fetchWaitlistEntry(memberId: string, referralCode: string) {
  const searchParams = new URLSearchParams({ memberId, referralCode });
  const response = await fetch(`/api/waitlist?${searchParams.toString()}`, {
    cache: "no-store",
  });
  const result = (await response.json()) as WaitlistApiResponse;

  return {
    entry: response.ok ? parseWaitlistEntry(result) : null,
    notFound: response.status === 404,
  };
}

async function fetchRewardPolicy(
  countryCode: CountryCode,
  signal?: AbortSignal,
) {
  const searchParams = new URLSearchParams({ country: countryCode });
  const response = await fetch(`/api/rewards?${searchParams.toString()}`, {
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    return null;
  }

  const result = (await response.json()) as RewardPolicyApiResponse;
  return result.rewardPolicy ?? null;
}

function getNationalDigits(phoneInput: AsYouType) {
  const parsedNumber = phoneInput.getNumber();

  if (parsedNumber) {
    return parsedNumber.nationalNumber;
  }

  const callingCode = phoneInput.getCallingCode();
  return callingCode
    ? phoneInput.getChars().replace(`+${callingCode}`, "")
    : "";
}

type ConfettiPiece = {
  left: string;
  width: number;
  height: number;
  delay: number;
  duration: number;
  rotate: number;
  x: number;
  color: string;
};

const confettiPieces: ConfettiPiece[] = Array.from({ length: 24 }, (_, index) => {
  const colors = ["#52525b", "#d4d4d8", "#dc2626", "#71717a", "#fafafa"];

  return {
    left: `${(index * 11.5) % 100}%`,
    width: 6 + (index % 3),
    height: 10 + (index % 4),
    delay: (index % 8) * 0.06,
    duration: 1.8 + (index % 5) * 0.12,
    rotate: (index * 37) % 360,
    x: (index % 2 === 0 ? -1 : 1) * (10 + (index % 4) * 3),
    color: colors[index % colors.length],
  };
});

const africanAudienceNames: Partial<Record<CountryCode, string>> = {
  DZ: "Algerians",
  AO: "Angolans",
  BJ: "Beninese",
  BW: "Batswana",
  BF: "Burkinabe",
  BI: "Burundians",
  CV: "Cabo Verdeans",
  CM: "Cameroonians",
  CF: "Central Africans",
  TD: "Chadians",
  KM: "Comorians",
  CG: "Congolese",
  CD: "Congolese",
  CI: "Ivorians",
  DJ: "Djiboutians",
  EG: "Egyptians",
  GQ: "Equatoguineans",
  ER: "Eritreans",
  SZ: "Emaswati",
  ET: "Ethiopians",
  GA: "Gabonese",
  GM: "Gambians",
  GH: "Ghanaians",
  GN: "Guineans",
  GW: "Bissau-Guineans",
  KE: "Kenyans",
  LS: "Basotho",
  LR: "Liberians",
  LY: "Libyans",
  MG: "Malagasy",
  MW: "Malawians",
  ML: "Malians",
  MR: "Mauritanians",
  MU: "Mauritians",
  YT: "Mahorans",
  MA: "Moroccans",
  MZ: "Mozambicans",
  NA: "Namibians",
  NE: "Nigeriens",
  NG: "Nigerians",
  RE: "Reunionese",
  RW: "Rwandans",
  SH: "Saint Helenians",
  ST: "Santomeans",
  SN: "Senegalese",
  SC: "Seychellois",
  SL: "Sierra Leoneans",
  SO: "Somalis",
  ZA: "South Africans",
  SS: "South Sudanese",
  SD: "Sudanese",
  TZ: "Tanzanians",
  TG: "Togolese",
  TN: "Tunisians",
  UG: "Ugandans",
  EH: "Sahrawis",
  ZM: "Zambians",
  ZW: "Zimbabweans",
};

function getReferralUrl(referralCode: string) {
  const referralPath = `/?ref=${encodeURIComponent(referralCode)}`;

  if (typeof window === "undefined") {
    return referralPath;
  }

  return `${window.location.origin}${referralPath}`;
}

function ConfettiBurst() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-20 h-44 overflow-hidden">
      {confettiPieces.map((piece, index) => (
        <motion.span
          key={`${piece.left}-${index}`}
          className="absolute top-0 rounded-sm"
          style={{
            left: piece.left,
            width: piece.width,
            height: piece.height,
            backgroundColor: piece.color,
          }}
          initial={{ opacity: 0, y: -16, x: 0, rotate: piece.rotate, scale: 0.9 }}
          animate={{
            opacity: [0, 1, 1, 0],
            y: [0, 110, 220],
            x: [0, piece.x, piece.x / 2],
            rotate: piece.rotate + 420,
            scale: [0.9, 1, 0.92],
          }}
          transition={{
            delay: piece.delay,
            duration: piece.duration,
            ease: "easeOut",
          }}
        />
      ))}
    </div>
  );
}

function getBrowserCountry(countryOptions: CountryOption[]) {
  if (typeof window === "undefined") {
    return null;
  }

  const language = window.navigator.languages?.[0] ?? window.navigator.language;

  if (!language) {
    return null;
  }

  try {
    const region = new Intl.Locale(language).region?.toUpperCase();
    const country = countryOptions.find((option) => option.iso === region);

    return country?.iso ?? null;
  } catch {
    return null;
  }
}

async function getLocationCountry(
  signal: AbortSignal,
  countryOptions: CountryOption[],
) {
  try {
    const response = await fetch("/api/location", {
      cache: "no-store",
      signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { countryCode?: string | null };
    const countryCode = data.countryCode?.toUpperCase();
    const country = countryOptions.find((option) => option.iso === countryCode);

    return country?.iso ?? null;
  } catch {
    return null;
  }
}

const transitionVariants = {
  item: {
    hidden: {
      opacity: 0,
      filter: "blur(12px)",
      y: 12,
    },
    visible: {
      opacity: 1,
      filter: "blur(0px)",
      y: 0,
      transition: {
        type: "spring",
        bounce: 0.3,
        duration: 1.5,
      },
    },
  },
} satisfies AnimatedGroupVariants;

function getWaitlistSessionId() {
  if (typeof window === "undefined") {
    return "";
  }

  const storageKey = "finte-waitlist-session";
  const existingSessionId = window.sessionStorage.getItem(storageKey);

  if (existingSessionId) {
    return existingSessionId;
  }

  const sessionId = window.crypto.randomUUID();
  window.sessionStorage.setItem(storageKey, sessionId);
  return sessionId;
}

function getWaitlistDeviceId() {
  if (typeof window === "undefined") {
    return "";
  }

  const storageKey = "finte-waitlist-device";
  const existingDeviceId = window.localStorage.getItem(storageKey);

  if (existingDeviceId) {
    return existingDeviceId;
  }

  const deviceId = window.crypto.randomUUID();
  window.localStorage.setItem(storageKey, deviceId);
  return deviceId;
}

const firstTouchStorageKey = "finte-waitlist-first-touch";

type FirstTouchAttribution = {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  landingPath: string | null;
  initialReferrer: string | null;
};

function captureFirstTouchAttribution() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    if (window.localStorage.getItem(firstTouchStorageKey)) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const attribution: FirstTouchAttribution = {
      source: params.get("utm_source"),
      medium: params.get("utm_medium"),
      campaign: params.get("utm_campaign"),
      content: params.get("utm_content"),
      term: params.get("utm_term"),
      landingPath: `${window.location.pathname}${window.location.search}`,
      initialReferrer: document.referrer || null,
    };

    const hasSignal =
      attribution.source ||
      attribution.medium ||
      attribution.campaign ||
      attribution.content ||
      attribution.term ||
      attribution.initialReferrer;

    if (!hasSignal) {
      return;
    }

    window.localStorage.setItem(
      firstTouchStorageKey,
      JSON.stringify(attribution),
    );
  } catch {
    // Storage unavailable (private mode, blocked cookies) — skip silently.
  }
}

function getFirstTouchAttribution(): FirstTouchAttribution | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const storedValue = window.localStorage.getItem(firstTouchStorageKey);

    if (!storedValue) {
      return null;
    }

    return JSON.parse(storedValue) as FirstTouchAttribution;
  } catch {
    return null;
  }
}

function TurnstileWidget({
  onTokenChange,
}: {
  onTokenChange: (token: string) => void;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const widgetIdRef = React.useRef<string | null>(null);
  const [scriptReady, setScriptReady] = useState(false);

  useEffect(() => {
    if (!scriptReady || !turnstileSiteKey || !containerRef.current || !window.turnstile) {
      return;
    }

    widgetIdRef.current = window.turnstile.render(containerRef.current, {
      sitekey: turnstileSiteKey,
      action: "waitlist_join",
      appearance: "interaction-only",
      size: "flexible",
      callback: onTokenChange,
      "expired-callback": () => onTokenChange(""),
      "error-callback": () => onTokenChange(""),
    });

    return () => {
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
      }
    };
  }, [onTokenChange, scriptReady]);

  if (!turnstileSiteKey) {
    return (
      <p className="px-3 text-left text-xs text-red-700">
        Security protection is not configured yet.
      </p>
    );
  }

  return (
    <>
      <Script
        id="cloudflare-turnstile"
        onReady={() => setScriptReady(true)}
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
      />
      <div className="min-h-0 px-1" ref={containerRef} />
    </>
  );
}

export function HeroSection({
  countryOptions,
}: {
  countryOptions: CountryOption[];
}) {
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>("US");
  const [username, setUsername] = useState("");
  const [savedUsername, setSavedUsername] = useState("");
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [formMessage, setFormMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [waitlistEntry, setWaitlistEntry] = useState<WaitlistEntry | null>(null);
  const [copiedReferralLink, setCopiedReferralLink] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [userMiddleNameConfirm, setUserMiddleNameConfirm] = useState("");
  const [preSignupTermsOpen, setPreSignupTermsOpen] = useState(false);
  const [selectedRewardPolicy, setSelectedRewardPolicy] =
    useState<RewardPolicy | null>(null);
  const formStartedAt = React.useRef(0);
  const preSignupTermsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const hasManuallySelectedCountry = React.useRef(false);
  const selectedCountryOption =
    countryOptions.find((option) => option.iso === selectedCountry) ?? countryOptions[0];
  const destinationName = africanAudienceNames[selectedCountry]
    ? selectedCountryOption.label
    : "Africa";
  const selectedSignupRewardLabel =
    selectedRewardPolicy?.countryCode === selectedCountry
    ? formatRewardAmount(
        selectedRewardPolicy.signupReward,
        selectedRewardPolicy.currencyCode,
        selectedRewardPolicy.currencyLocale,
        selectedRewardPolicy.currencySymbol,
      )
    : null;
  const selectedReferralRewardLabel =
    selectedRewardPolicy?.countryCode === selectedCountry
    ? formatRewardAmount(
        selectedRewardPolicy.referralReward,
        selectedRewardPolicy.currencyCode,
        selectedRewardPolicy.currencyLocale,
        selectedRewardPolicy.currencySymbol,
      )
    : null;
  const activeWaitlistMemberId = waitlistEntry?.memberId;
  const activeWaitlistReferralCode = waitlistEntry?.referralCode;

  useEffect(() => {
    formStartedAt.current = Date.now();
    captureFirstTouchAttribution();
    const controller = new AbortController();
    const frame = window.requestAnimationFrame(async () => {
      const browserCountry = getBrowserCountry(countryOptions);

      if (browserCountry && !hasManuallySelectedCountry.current) {
        setSelectedCountry(browserCountry);
      }

      const locationCountry = await getLocationCountry(
        controller.signal,
        countryOptions,
      );

      if (locationCountry && !hasManuallySelectedCountry.current) {
        setSelectedCountry(locationCountry);
      }
    });

    return () => {
      controller.abort();
      window.cancelAnimationFrame(frame);
    };
  }, [countryOptions]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const refreshRewardPolicy = async () => {
      try {
        const rewardPolicy = await fetchRewardPolicy(
          selectedCountry,
          controller.signal,
        );

        if (!cancelled) {
          setSelectedRewardPolicy(rewardPolicy);
        }
      } catch {
        if (!cancelled) {
          setSelectedRewardPolicy(null);
        }
      }
    };

    void refreshRewardPolicy();
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void refreshRewardPolicy();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      controller.abort();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [selectedCountry]);

  useEffect(() => {
    const storedIdentity = getStoredWaitlistIdentity();

    if (!storedIdentity) {
      return;
    }

    let cancelled = false;

    void fetchWaitlistEntry(storedIdentity.memberId, storedIdentity.referralCode)
      .then(({ entry, notFound }) => {
        if (cancelled) {
          return;
        }

        if (entry) {
          setWaitlistEntry(entry);
          setSelectedCountry(entry.countryCode);
          setUsername(entry.preferredUsername ?? "");
          setSavedUsername(entry.preferredUsername ?? "");
        } else if (notFound) {
          window.localStorage.removeItem(waitlistIdentityStorageKey);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeWaitlistMemberId || !activeWaitlistReferralCode) {
      return;
    }

    const memberId = activeWaitlistMemberId;
    const referralCode = activeWaitlistReferralCode;
    let cancelled = false;

    const refreshStatus = async () => {
      if (document.hidden) {
        return;
      }

      try {
        const { entry, notFound } = await fetchWaitlistEntry(memberId, referralCode);

        if (cancelled) {
          return;
        }

        if (entry) {
          setWaitlistEntry(entry);
        } else if (notFound) {
          window.localStorage.removeItem(waitlistIdentityStorageKey);
          setWaitlistEntry(null);
        }
      } catch {
        // Keep the last known status during temporary network failures.
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void refreshStatus();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [activeWaitlistMemberId, activeWaitlistReferralCode]);

  async function handleWaitlistSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    let submittedCountry = selectedCountry;
    let submittedNumber = number;

    if (number.startsWith("+")) {
      const internationalNumber = new AsYouType();
      internationalNumber.input(number);
      const detectedCountry = internationalNumber.getCountry();

      if (detectedCountry) {
        submittedCountry = detectedCountry;
        submittedNumber = getNationalDigits(internationalNumber);
      }
    }

    const submittedCountryOption =
      countryOptions.find((option) => option.iso === submittedCountry) ??
      selectedCountryOption;
    const phoneValidation = validateNationalMobilePhone(
      submittedNumber,
      submittedCountry,
    );

    if (!phoneValidation.valid) {
      setFormMessage(
        phoneValidation.reason === "non_mobile_number"
          ? `Enter a valid ${submittedCountryOption.label} mobile number.`
          : `Enter a valid ${submittedCountryOption.label} number using digits only.`,
      );
      return;
    }

    const searchParams = new URLSearchParams(window.location.search);
    const firstTouch = getFirstTouchAttribution();

    setIsSubmitting(true);
    setFormMessage("");

    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phoneNumber: phoneValidation.phoneNumber.number,
          email: email.trim() || null,
          countryCode: submittedCountry,
          referralCode: searchParams.get("ref"),
          languageCode: window.navigator.language,
          timezoneName: Intl.DateTimeFormat().resolvedOptions().timeZone,
          sessionId: getWaitlistSessionId(),
          deviceId: getWaitlistDeviceId(),
          shareToken: searchParams.get("share"),
          referralChannel: searchParams.get("via"),
          turnstileToken,
          formStartedAt: formStartedAt.current,
          userMiddleNameConfirm,
          acquisition: {
            source: searchParams.get("utm_source") ?? firstTouch?.source ?? null,
            medium: searchParams.get("utm_medium") ?? firstTouch?.medium ?? null,
            campaign:
              searchParams.get("utm_campaign") ?? firstTouch?.campaign ?? null,
            content:
              searchParams.get("utm_content") ?? firstTouch?.content ?? null,
            term: searchParams.get("utm_term") ?? firstTouch?.term ?? null,
            landingPath:
              firstTouch?.landingPath ??
              `${window.location.pathname}${window.location.search}`,
            initialReferrer: document.referrer || firstTouch?.initialReferrer || null,
          },
        }),
      });
      const result = (await response.json()) as WaitlistApiResponse;
      let entry = response.ok ? parseWaitlistEntry(result) : null;

      if (
        !entry &&
        result.accepted &&
        result.memberId &&
        result.referralCode
      ) {
        storeWaitlistIdentity({
          memberId: result.memberId,
          referralCode: result.referralCode,
        });
        const refreshedStatus = await fetchWaitlistEntry(
          result.memberId,
          result.referralCode,
        );

        entry = refreshedStatus.entry;

        if (!entry) {
          setFormMessage(
            "You’re on the waitlist. Your spot is saved—refresh in a moment to view it.",
          );
          return;
        }
      }

      if (!entry) {
        setFormMessage(
          result.accepted
            ? "Thanks — your request was received."
            : result.error ??
                "We could not save your waitlist spot. Please try again.",
        );
        return;
      }

      setWaitlistEntry(entry);
      storeWaitlistIdentity(entry);
      setUsername(entry.preferredUsername ?? "");
      setSavedUsername(entry.preferredUsername ?? "");
      setCopiedReferralLink(false);
    } catch {
      setFormMessage("The waitlist is temporarily unavailable. Please try again.");
    } finally {
      setIsSubmitting(false);
      setTurnstileToken("");
      setTurnstileResetKey((currentKey) => currentKey + 1);
      formStartedAt.current = Date.now();
    }
  }

  function handlePreferredUsernameChange(nextUsername: string) {
    setUsername(nextUsername);

    if (savedUsername && nextUsername.trim() !== savedUsername) {
      setSavedUsername("");
    }
  }

  async function handleSavePreferredUsername(nextUsername: string) {
    const trimmedUsername = nextUsername.trim().toLowerCase();

    if (!waitlistEntry || !/^[a-z0-9_]{3,24}$/.test(trimmedUsername)) {
      return {
        ok: false as const,
        error: "Use 3–24 letters, numbers, or underscores.",
      };
    }

    try {
      const response = await fetch("/api/waitlist", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          memberId: waitlistEntry.memberId,
          referralCode: waitlistEntry.referralCode,
          username: trimmedUsername,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        username?: string;
      };

      if (!response.ok || !result.username) {
        return {
          ok: false as const,
          error: result.error ?? "Could not claim that username.",
        };
      }

      setUsername(result.username);
      setSavedUsername(result.username);
      setWaitlistEntry((currentEntry) =>
        currentEntry
          ? { ...currentEntry, preferredUsername: result.username ?? null }
          : currentEntry,
      );
      return { ok: true as const };
    } catch {
      return {
        ok: false as const,
        error: "Could not claim that username. Try again.",
      };
    }
  }

  async function createTrackedReferralLink(channel: string) {
    if (!waitlistEntry) {
      return null;
    }

    const response = await fetch("/api/waitlist/share", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        memberId: waitlistEntry.memberId,
        referralCode: waitlistEntry.referralCode,
        channel,
        sessionId: getWaitlistSessionId(),
      }),
      keepalive: true,
    });

    if (!response.ok) {
      return null;
    }

    const result = (await response.json()) as { referralUrl?: string };
    return result.referralUrl ?? null;
  }

  async function handleCopyReferralLink() {
    if (!waitlistEntry || !navigator.clipboard) {
      return;
    }

    try {
      const trackedReferralUrl = await createTrackedReferralLink("copy");
      await navigator.clipboard.writeText(trackedReferralUrl ?? waitlistEntry.referralUrl);
      setCopiedReferralLink(true);
      window.setTimeout(() => setCopiedReferralLink(false), 1800);
    } catch {
      setCopiedReferralLink(false);
    }
  }

  return (
    <>
      <HeroHeader />
      <main className="relative isolate w-full max-w-full overflow-x-hidden bg-background">
        <video
          aria-hidden="true"
          autoPlay
          muted
          playsInline
          controls={false}
          disablePictureInPicture
          disableRemotePlayback
          preload="metadata"
          className="pointer-events-none fixed inset-0 -z-20 size-full object-cover"
        >
          <source src="/africa-globe.mp4" type="video/mp4" />
        </video>
        <div aria-hidden="true" className="fixed inset-0 -z-10 bg-background/65 backdrop-blur-[1px]" />
        <div
          aria-hidden
          className="fixed inset-0 -z-10 [background:radial-gradient(125%_125%_at_50%_100%,transparent_0%,var(--background)_90%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[2] isolate hidden opacity-50 contain-strict lg:block"
        >
          <div className="absolute left-0 top-0 h-[80rem] w-[35rem] -translate-y-[350px] -rotate-45 rounded-full bg-[radial-gradient(68.54%_68.72%_at_55.02%_31.46%,hsla(0,0%,85%,.08)_0,hsla(0,0%,55%,.02)_50%,hsla(0,0%,45%,0)_80%)]" />
          <div className="absolute left-0 top-0 h-[80rem] w-56 -rotate-45 rounded-full bg-[radial-gradient(50%_50%_at_50%_50%,hsla(0,0%,85%,.06)_0,hsla(0,0%,45%,.02)_80%,transparent_100%)] [translate:5%_-50%]" />
          <div className="absolute left-0 top-0 h-[80rem] w-56 -translate-y-[350px] -rotate-45 bg-[radial-gradient(50%_50%_at_50%_50%,hsla(0,0%,85%,.04)_0,hsla(0,0%,45%,.02)_80%,transparent_100%)]" />
        </div>
        <section className="w-full max-w-full overflow-x-hidden">
          <div className="relative pt-24 md:pt-36">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
              <div className="mx-auto w-full min-w-0 text-center lg:mt-0">
                <AnimatedGroup variants={transitionVariants}>
                  <Link
                    href="#waitlist"
                    className="mx-auto flex w-fit items-center gap-4 transition duration-300 hover:opacity-80"
                  >
                    <span className="flex -space-x-2" aria-hidden="true">
                      {waitlistAvatars.map((avatarSrc, index) => (
                        <img
                          src={avatarSrc}
                          key={avatarSrc}
                          alt=""
                          width="40"
                          height="40"
                          className="size-8 rounded-full border-2 border-background object-cover shadow-sm grayscale"
                          style={{ zIndex: waitlistAvatars.length - index }}
                        />
                      ))}
                    </span>
                    <span className="text-sm font-medium text-foreground">
                      {WAITLIST_REWARD_WINNER_LIMIT.toLocaleString("en-US")} reward spots worldwide
                    </span>
                  </Link>

                  <h1 className="mx-auto mt-8 max-w-5xl text-balance font-display text-7xl font-normal leading-[0.92] tracking-normal md:text-8xl lg:mt-16 xl:text-[7rem]">
                    Get Paid Globally. Use It Locally.
                  </h1>
                  <p className="mx-auto mt-8 max-w-2xl text-balance text-lg text-muted-foreground">
                    Receive and hold USD, or move it to banks and wallets in{" "}
                    <span key={destinationName} className="animate-audience-word-in">
                      {destinationName}.
                    </span>
                  </p>
                  <p className="mx-auto mt-4 max-w-2xl text-balance text-lg font-semibold text-foreground">
                    {selectedSignupRewardLabel ? (
                      <span
                        key={`${selectedCountry}-${selectedSignupRewardLabel}`}
                        className="inline-block animate-audience-word-in"
                      >
                        Join the waitlist and reserve an estimated {selectedSignupRewardLabel} launch bonus.
                      </span>
                    ) : (
                      "Join the waitlist."
                    )}
                  </p>
                  <p className="mx-auto mt-3 max-w-2xl text-balance text-sm text-muted-foreground sm:text-base">
                    Only the final top {WAITLIST_REWARD_WINNER_LIMIT.toLocaleString("en-US")} by
                    referral points can redeem rewards. Each successful unique signup through your
                    link earns {WAITLIST_POINTS_PER_QUALIFIED_REFERRAL} points
                    {selectedReferralRewardLabel ? (
                      <>
                        {" "}and adds an estimated +
                        <span
                          key={`${selectedCountry}-${selectedReferralRewardLabel}-referral`}
                          className="font-semibold text-foreground animate-audience-word-in"
                        >
                          {selectedReferralRewardLabel}
                        </span>
                      </>
                    ) : null}
                    .
                  </p>
                </AnimatedGroup>

                <AnimatedGroup
                  variants={{
                    container: {
                      visible: {
                        transition: {
                          staggerChildren: 0.05,
                          delayChildren: 0.75,
                        },
                      },
                    },
                    ...transitionVariants,
                  }}
                  className="mt-12 flex flex-col items-center"
                >
                  <form
                    id="waitlist"
                    onSubmit={handleWaitlistSubmit}
                    className="relative mx-auto flex w-full min-w-0 max-w-2xl flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/5 p-2.5 shadow-lg shadow-foreground/5"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-[10000px] h-px w-px overflow-hidden opacity-0"
                    >
                      <label htmlFor="user-middle-name-confirm">Middle name</label>
                      <input
                        autoComplete="off"
                        id="user-middle-name-confirm"
                        name="user_middle_name_confirm"
                        onChange={(event) => setUserMiddleNameConfirm(event.target.value)}
                        tabIndex={-1}
                        type="text"
                        value={userMiddleNameConfirm}
                      />
                    </div>
                    <div className="grid w-full min-w-0 gap-2 sm:grid-cols-[minmax(9.5rem,0.8fr)_minmax(0,1fr)_auto]">
                      <label className="sr-only" htmlFor="waitlist-country">
                        Country
                      </label>
                      <select
                        id="waitlist-country"
                        name="country"
                        value={selectedCountry}
                        onChange={(event) => {
                          const countryCode = event.target.value as CountryCode;

                          hasManuallySelectedCountry.current = true;
                          setSelectedCountry(countryCode);
                          setNumber((currentNumber) =>
                            normalizeNationalPhoneDigits(currentNumber)
                              .replace(/\D/g, "")
                              .slice(0, 15),
                          );
                          setCopiedReferralLink(false);
                          setFormMessage("");
                        }}
                        className="min-h-11 w-full min-w-0 max-w-full rounded-xl border border-border bg-background px-3 text-base text-foreground outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/30 sm:text-sm"
                      >
                        {countryOptions.map((country) => (
                          <option key={country.iso} value={country.iso}>
                            {country.flag} {country.dialCode} {country.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex min-h-11 w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-border bg-background transition focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
                        <span className="flex shrink-0 items-center border-r border-border px-3 font-mono text-sm text-muted-foreground">
                          # {selectedCountryOption.dialCode}
                        </span>
                        <label className="sr-only" htmlFor="waitlist-number">
                          Number
                        </label>
                        <input
                          id="waitlist-number"
                          name="number"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          aria-describedby="waitlist-number-hint"
                          maxLength={16}
                          value={number}
                          onChange={(event) => {
                            const nextValue = event.target.value;

                            hasManuallySelectedCountry.current = true;

                            if (!/^(?:[0-9]*|\+[0-9]*)$/.test(nextValue)) {
                              setFormMessage("Use digits only for your phone number.");
                              return;
                            }

                            if (nextValue.startsWith("+")) {
                              const internationalNumber = new AsYouType();
                              internationalNumber.input(nextValue);
                              const detectedCountry =
                                internationalNumber.getCountry();

                              if (
                                detectedCountry &&
                                countryOptions.some(
                                  (option) => option.iso === detectedCountry,
                                )
                              ) {
                                hasManuallySelectedCountry.current = true;
                                setSelectedCountry(detectedCountry);
                                setNumber(getNationalDigits(internationalNumber));
                              } else {
                                setNumber(nextValue);
                              }
                            } else {
                              setNumber(nextValue);
                            }
                            setCopiedReferralLink(false);
                            setFormMessage("");
                          }}
                          placeholder="phone number"
                          className="w-0 min-w-0 flex-1 bg-transparent px-3 font-mono text-base text-foreground outline-none placeholder:text-muted-foreground/70 sm:px-4 sm:text-sm"
                        />
                      </div>
                      <Button
                        type="submit"
                        size="lg"
                        className="rounded-xl px-5 text-base"
                        disabled={isSubmitting || !turnstileToken}
                      >
                        <span className="text-nowrap">
                          {isSubmitting ? "Joining..." : "Join the waitlist!"}
                        </span>
                      </Button>
                    </div>
                    <div className="w-full">
                      <label className="sr-only" htmlFor="waitlist-email">
                        Email address (optional)
                      </label>
                      <input
                        id="waitlist-email"
                        name="email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        maxLength={254}
                        value={email}
                        onChange={(event) => {
                          setEmail(event.target.value);
                          setFormMessage("");
                        }}
                        placeholder="email address (optional, but recommended)"
                        className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/30 sm:px-4 sm:text-sm"
                      />
                      <p className="px-3 pt-1.5 text-left text-xs text-muted-foreground">
                        Add email for early-access and launch updates. Your phone number
                        remains required.
                      </p>
                    </div>
                    <TurnstileWidget
                      key={turnstileResetKey}
                      onTokenChange={setTurnstileToken}
                    />
                    <p className="px-3 text-left text-xs text-muted-foreground">
                      By joining, you agree to the{" "}
                      <button
                        className="font-medium text-foreground underline underline-offset-4 focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        onClick={() => setPreSignupTermsOpen(true)}
                        ref={preSignupTermsTriggerRef}
                        type="button"
                      >
                        Top {WAITLIST_REWARD_WINNER_LIMIT.toLocaleString("en-US")} Reward Terms
                      </button>
                      .
                    </p>
                    <p id="waitlist-number-hint" className="sr-only">
                      The country code is already added before the phone number field.
                    </p>
                    {formMessage ? (
                      <p className="px-3 pb-1 text-left text-xs text-muted-foreground" aria-live="polite">
                        {formMessage}
                      </p>
                    ) : null}
                  </form>
                  {waitlistEntry ? (
                    <WaitlistSuccessCard
                      copiedReferralLink={copiedReferralLink}
                      entry={waitlistEntry}
                      preferredName={username}
                      savedPreferredName={savedUsername}
                      onPreferredNameChange={handlePreferredUsernameChange}
                      onSavePreferredName={handleSavePreferredUsername}
                      onCopyReferralLink={handleCopyReferralLink}
                    />
                  ) : (
                    <div className="mt-3 w-full max-w-2xl rounded-xl border border-border bg-background/75 px-3 py-2 text-center">
                      <p className="text-balance text-base font-semibold text-foreground sm:text-lg">
                        Top {WAITLIST_REWARD_WINNER_LIMIT.toLocaleString("en-US")} by referral points
                        can redeem their estimated rewards 💸
                      </p>
                    </div>
                  )}
                </AnimatedGroup>
              </div>
            </div>
          </div>
        </section>
        <Features destinationName={destinationName} />
      </main>
      {preSignupTermsOpen ? (
        <WaitlistRewardTermsModal
          internationalRewards={
            selectedRewardPolicy?.isInternational &&
            selectedSignupRewardLabel &&
            selectedReferralRewardLabel
              ? {
                  signupReward: selectedSignupRewardLabel,
                  referralReward: selectedReferralRewardLabel,
                }
              : null
          }
          pointsPerQualifiedReferral={WAITLIST_POINTS_PER_QUALIFIED_REFERRAL}
          rewardWinnerLimit={WAITLIST_REWARD_WINNER_LIMIT}
          cutoffAt={null}
          onClose={() => setPreSignupTermsOpen(false)}
          returnFocusRef={preSignupTermsTriggerRef}
        />
      ) : null}
    </>
  );
}

type WaitlistSuccessCardProps = {
  entry: WaitlistEntry;
  copiedReferralLink: boolean;
  preferredName: string;
  savedPreferredName: string;
  onPreferredNameChange: (value: string) => void;
  onSavePreferredName: (
    value: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCopyReferralLink: () => void;
};

function WaitlistSuccessCard({
  copiedReferralLink,
  entry,
  preferredName,
  savedPreferredName,
  onPreferredNameChange,
  onSavePreferredName,
  onCopyReferralLink,
}: WaitlistSuccessCardProps) {
  const [termsOpen, setTermsOpen] = useState(false);
  const [isSavingUsername, setIsSavingUsername] = useState(false);
  const [usernameMessage, setUsernameMessage] = useState("");
  const termsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const closeTerms = React.useCallback(() => {
    setTermsOpen(false);
  }, []);
  const launchReward = entry.rewardCurrency
    ? formatRewardAmount(
        entry.signupReward,
        entry.rewardCurrency,
        entry.rewardLocale,
        entry.rewardSymbol,
      )
    : "Cash reward";
  const referralReward = entry.rewardCurrency
    ? formatRewardAmount(
        entry.referralReward,
        entry.rewardCurrency,
        entry.rewardLocale,
        entry.rewardSymbol,
      )
    : "Referral reward";
  const currentReward = entry.rewardCurrency
    ? formatRewardAmount(
        entry.currentReward,
        entry.rewardCurrency,
        entry.rewardLocale,
        entry.rewardSymbol,
      )
    : "Cash reward";
  const referralIncentive = entry.rewardCurrency
    ? `Each successful unique signup earns ${entry.referralPointsPerQualifiedSignup} points and adds an estimated +${referralReward}.`
    : `Each successful unique signup earns ${entry.referralPointsPerQualifiedSignup} points.`;
  const rankingIsFinal = entry.rewardCampaignStatus === "finalized";
  const nextTierReferralGoal =
    entry.qualifiedReferrals + entry.referralsToNextTier;
  const tierProgress = entry.nextTierName
    ? Math.min(
        100,
        Math.round(
          (entry.qualifiedReferrals / Math.max(nextTierReferralGoal, 1)) * 100,
        ),
      )
    : 100;
  const getShareEndpoint = (channel: string) => {
    const searchParams = new URLSearchParams({
      memberId: entry.memberId,
      referralCode: entry.referralCode,
      channel,
    });

    return `/api/waitlist/share?${searchParams.toString()}`;
  };
  const socialShareLinks = [
    {
      label: "X",
      href: getShareEndpoint("x"),
      Icon: FaXTwitter,
      iconClassName: "text-zinc-900",
    },
    {
      label: "Facebook",
      href: getShareEndpoint("facebook"),
      Icon: FaFacebookF,
      iconClassName: "text-[#1877F2]",
    },
    {
      label: "WhatsApp",
      href: getShareEndpoint("whatsapp"),
      Icon: FaWhatsapp,
      iconClassName: "text-[#25D366]",
    },
    {
      label: "Telegram",
      href: getShareEndpoint("telegram"),
      Icon: FaTelegram,
      iconClassName: "text-[#229ED9]",
    },
    {
      label: "LinkedIn",
      href: getShareEndpoint("linkedin"),
      Icon: FaLinkedinIn,
      iconClassName: "text-[#0A66C2]",
    },
    {
      label: "Email",
      href: getShareEndpoint("email"),
      Icon: FaEnvelope,
      iconClassName: "text-zinc-500",
    },
  ] satisfies {
    label: string;
    href: string;
    Icon: React.ElementType;
    iconClassName: string;
  }[];

  return (
    <section
      aria-live="polite"
      className="relative mt-4 w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-950 shadow-2xl shadow-zinc-950/10"
    >
      <ConfettiBurst key={entry.referralCode} />
      <div className="border-b border-zinc-200 bg-[linear-gradient(135deg,#f8fafc_0%,#ffffff_48%,#f1f5f9_100%)] px-5 py-6 sm:px-6">
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50/85 px-3 py-1 text-xs font-semibold text-blue-700 shadow-sm">
            <CheckCircle2 className="size-3.5 text-blue-600" strokeWidth={2} />
            Top {entry.rewardWinnerLimit.toLocaleString("en-US")} rewards
          </span>
        </div>
        <h2 className="mt-4 text-balance text-3xl font-semibold text-zinc-950 sm:text-4xl">
          You&rsquo;re on the waitlist.
        </h2>
        <p className="mt-3 text-lg text-zinc-600 sm:text-xl">
          {rankingIsFinal ? "Final" : "Provisional"} reward rank{" "}
          <span className="font-semibold text-blue-700">
            #{entry.leaderboardRank.toLocaleString("en-US")}
          </span>
        </p>
        <p className="mt-1 text-sm font-semibold text-zinc-700">
          {entry.provisionalRewardEligible
            ? `You are currently inside the top ${entry.rewardWinnerLimit.toLocaleString("en-US")} reward range.`
            : `Invite successful signups to climb into the top ${entry.rewardWinnerLimit.toLocaleString("en-US")}.`}
        </p>
        <p className="mt-3 text-base font-semibold text-zinc-700 sm:text-lg">
          {referralIncentive}{" "}
          <a className="font-semibold text-blue-700 underline-offset-4 hover:underline" href="#share-invite">
            Share now
          </a>
        </p>
        <div className="mt-4 overflow-hidden rounded-xl border border-zinc-200 bg-white text-left shadow-sm">
          <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50 px-4 py-2">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">Claim your unique username</p>
            <p className="text-xs text-zinc-500">Optional for now</p>
          </div>
          <div className="flex items-center gap-2 px-4 py-3">
            <span className="font-mono text-sm text-zinc-400">@</span>
            <input
              aria-label="Claim your unique username"
              className="min-w-0 flex-1 bg-transparent font-mono text-sm text-zinc-900 outline-none placeholder:text-zinc-400"
              name="preferred-name"
              onChange={(event) => {
                onPreferredNameChange(event.target.value);
                setUsernameMessage("");
              }}
              autoCapitalize="none"
              autoComplete="off"
              maxLength={24}
              placeholder="your unique username"
              spellCheck={false}
              type="text"
              value={preferredName}
            />
            <Button
              type="button"
              size="sm"
              className="h-8 shrink-0 rounded-full px-3 text-[11px] font-semibold uppercase tracking-[0.12em]"
              onClick={async () => {
                setIsSavingUsername(true);
                setUsernameMessage("");

                const result = await onSavePreferredName(preferredName);

                setUsernameMessage(
                  result.ok ? "Username claimed." : result.error,
                );
                setIsSavingUsername(false);
              }}
              disabled={
                isSavingUsername ||
                !/^[a-zA-Z0-9_]{3,24}$/.test(preferredName.trim())
              }
            >
              {isSavingUsername
                ? "Saving"
                : savedPreferredName &&
                    savedPreferredName === preferredName.trim().toLowerCase()
                  ? "Saved"
                  : "Claim"}
            </Button>
          </div>
          {usernameMessage ? (
            <p
              aria-live="polite"
              className="border-t border-zinc-100 px-4 py-2 text-xs text-zinc-500"
            >
              {usernameMessage}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-3 p-4 sm:p-5">
        <div className="grid gap-1.5 sm:grid-cols-3 sm:gap-2">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-left sm:p-3">
            <div className="flex h-full items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-full border border-zinc-200 bg-zinc-100 text-zinc-500">
                <Gift className="size-4" strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.14em] text-zinc-500 sm:text-xs">Estimated launch bonus</p>
                <p className="mt-1 text-xl font-semibold leading-tight text-zinc-950 sm:text-2xl">{launchReward}</p>
                <p className="mt-0.5 text-xs text-zinc-600 sm:text-sm">when we launch</p>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-left sm:p-3">
            <div className="flex h-full items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-full border border-zinc-200 bg-zinc-100 text-zinc-500">
                <Users className="size-4" strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.14em] text-zinc-500 sm:text-xs">Estimated referral bonus</p>
                <p className="mt-1 text-xl font-semibold leading-tight text-zinc-950 sm:text-2xl">
                  {entry.rewardCurrency ? "+" : null}
                  {referralReward}
                </p>
                <p className="mt-0.5 text-xs text-zinc-600 sm:text-sm">per successful unique signup</p>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-left sm:p-3">
            <div className="flex h-full items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-full border border-zinc-200 bg-zinc-100 text-zinc-500">
                <LinkIcon className="size-4" strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.14em] text-zinc-500 sm:text-xs">Estimated waitlist bonus</p>
                <p className="mt-1 text-xl font-semibold leading-tight text-zinc-950 sm:text-2xl">{currentReward}</p>
                <p className="mt-0.5 text-xs text-zinc-600 sm:text-sm">
                  {entry.rewardCurrency ? "+" : null}
                  {referralReward} per successful unique signup
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/70 px-3 py-2 text-left">
          <div className="flex items-center gap-2">
            <LinkIcon className="size-4 shrink-0 text-zinc-500" strokeWidth={1.8} />
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-700">
              {entry.referralUrl}
            </span>
          </div>
        </div>

        <div id="share-invite" className="scroll-mt-24 space-y-2 text-left">
          <p className="text-sm font-semibold text-zinc-950">Share your invite link</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {socialShareLinks.map(({ href, Icon, iconClassName, label }) => (
              <Button
                asChild
                className="h-11 rounded-xl border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50"
                key={label}
                variant="outline"
              >
                <a
                  href={href}
                  rel="noreferrer"
                  target="_blank"
                >
                  <Icon className={cn("size-4 shrink-0", iconClassName)} />
                  {label}
                </a>
              </Button>
            ))}
            <Button
              className="h-11 rounded-xl border-zinc-300 bg-zinc-100 text-zinc-950 hover:bg-zinc-200 sm:col-span-3"
              onClick={onCopyReferralLink}
              type="button"
              variant="outline"
            >
              <Copy className="size-4 text-zinc-600" strokeWidth={1.8} />
              {copiedReferralLink ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-3 text-left shadow-sm sm:p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">
                {entry.currentTierName} tier
              </p>
              <p className="mt-1 text-sm font-semibold text-zinc-900">
                {entry.nextTierName
                  ? `${entry.referralsToNextTier} successful ${entry.referralsToNextTier === 1 ? "friend" : "friends"} to ${entry.nextTierName}`
                  : "Top tier unlocked"}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-lg font-bold text-blue-700">
                {entry.leaderboardPoints.toLocaleString("en-US")} points
              </p>
              <p className="text-xs font-semibold text-zinc-500">
                #{entry.leaderboardRank.toLocaleString("en-US")} provisional rank
              </p>
            </div>
          </div>
          <div
            aria-label={`${tierProgress}% progress to the next tier`}
            className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-100"
            role="progressbar"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={tierProgress}
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-[width] duration-700"
              style={{ width: `${tierProgress}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            Earn {entry.referralPointsPerQualifiedSignup} points for every successful unique signup.
          </p>
        </div>

        <p className="text-balance text-xs text-zinc-500">
          All amounts are estimated until launch verification. Rewards become available after
          account activation, verification, first deposit, and a qualifying launch transaction.
          Only the final top {entry.rewardWinnerLimit.toLocaleString("en-US")} eligible members can
          redeem them.
        </p>
        <div className="pt-1 text-center">
          <button
            className="text-xs text-gray-400 underline transition-colors hover:text-gray-600 focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            onClick={() => {
              setTermsOpen(true);
            }}
            ref={termsTriggerRef}
            type="button"
          >
            Waitlist Reward Terms &amp; Conditions
          </button>
        </div>
      </div>
      {termsOpen ? (
        <WaitlistRewardTermsModal
          internationalRewards={
            entry.isInternationalReward
              ? {
                  signupReward: launchReward,
                  referralReward,
                }
              : null
          }
          pointsPerQualifiedReferral={entry.referralPointsPerQualifiedSignup}
          rewardWinnerLimit={entry.rewardWinnerLimit}
          cutoffAt={entry.rewardCampaignCutoffAt}
          onClose={closeTerms}
          returnFocusRef={termsTriggerRef}
        />
      ) : null}
    </section>
  );
}

type WaitlistRewardTermsModalProps = {
  internationalRewards: {
    signupReward: string;
    referralReward: string;
  } | null;
  pointsPerQualifiedReferral: number;
  rewardWinnerLimit: number;
  cutoffAt: string | null;
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLButtonElement | null>;
};

function WaitlistRewardTermsModal({
  internationalRewards,
  pointsPerQualifiedReferral,
  rewardWinnerLimit,
  cutoffAt,
  onClose,
  returnFocusRef,
}: WaitlistRewardTermsModalProps) {
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const cutoffLabel = cutoffAt
    ? new Intl.DateTimeFormat("en-US", {
        dateStyle: "long",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(new Date(cutoffAt))
    : null;

  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const returnFocusElement = returnFocusRef.current;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusableElements = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );

      if (!focusableElements?.length) {
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      returnFocusElement?.focus();
    };
  }, [onClose, returnFocusRef]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) {
          onClose();
        }
      }}
    >
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-200 bg-white text-left shadow-2xl"
        ref={dialogRef}
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-5 py-4 sm:px-6">
          <h2
            className="pr-2 text-lg font-semibold leading-6 text-zinc-950"
            id={titleId}
          >
            Waitlist Reward Distribution &amp; Redemption Terms
          </h2>
          <button
            aria-label="Close reward terms"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-zinc-200 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            onClick={onClose}
            ref={closeButtonRef}
            type="button"
          >
            <X aria-hidden="true" className="size-4" strokeWidth={2} />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-5 py-5 text-sm leading-6 text-zinc-600 sm:px-6">
          <ul className="list-disc space-y-4 pl-5">
            <li>
              <strong className="font-semibold text-zinc-900">
                Conditional Grant:
              </strong>{" "}
              All signup and referral rewards accumulated during the waitlist phase are recorded
              as &apos;Estimated Bonus Balances&apos; and hold no cash or legal value until
              final campaign eligibility and official account activation are completed.
            </li>
            <li>
              <strong className="font-semibold text-zinc-900">
                Global Top {rewardWinnerLimit.toLocaleString("en-US")} Limit:
              </strong>{" "}
              Joining the waitlist does not guarantee a reward. Only the final top{" "}
              {rewardWinnerLimit.toLocaleString("en-US")} eligible members worldwide, ranked by
              qualified-referral points when the campaign is finalized, may redeem their
              Estimated Bonus Balances.
            </li>
            <li>
              <strong className="font-semibold text-zinc-900">
                Points and Ranking:
              </strong>{" "}
              Each successful, unique waitlist signup completed through a member&rsquo;s referral
              link adds {pointsPerQualifiedReferral} provisional leaderboard points and one
              estimated country-specific referral bonus to the inviter. Sharing, opening, or
              clicking a link without a completed signup earns nothing. Rankings shown before
              finalization are provisional and can rise or fall as referrals qualify, are
              rejected, or are reversed.
            </li>
            <li>
              <strong className="font-semibold text-zinc-900">
                Campaign Cutoff and Ties:
              </strong>{" "}
              {cutoffLabel
                ? `The current waitlist cutoff is ${cutoffLabel} UTC.`
                : "The official cutoff will be published on the website before the waitlist rankings close."}{" "}
              At finalization, members with more qualified-referral points rank higher. Equal
              point totals are ordered by the earlier original waitlist signup. If a member is
              disqualified, the next eligible ranked member moves into the reward range.
            </li>
            <li>
              <strong className="font-semibold text-zinc-900">
                Mandatory Activation Actions:
              </strong>{" "}
              To transition an Estimated Balance to a Spendable Balance, the account holder must:
              <ol className="mt-2 list-decimal space-y-2 pl-5">
                <li>
                  Download the official application on a compatible mobile device using their
                  registered phone number.
                </li>
                <li>Complete successful identity verification (KYC).</li>
                <li>
                  Execute a minimum account funding deposit of their local currency equivalent of
                  $2.00 USD.
                </li>
                <li>
                  Complete one successful in-app peer-to-peer (P2P) transfer to another user.
                </li>
              </ol>
            </li>
            <li>
              <strong className="font-semibold text-zinc-900">
                Expiration Window:
              </strong>{" "}
              All unclaimed waitlist bonuses will permanently expire and return to the company
              treasury if the account activation sequence is not successfully completed within
              thirty (30) calendar days of the application&rsquo;s official launch in the
              user&apos;s primary country code region.
            </li>
            <li>
              <strong className="font-semibold text-zinc-900">
                Referral Qualification:
              </strong>{" "}
              Sharing or clicking a referral link alone does not qualify for a bonus. The invited
              person must complete a new waitlist signup through the member&rsquo;s unique link using a
              distinct eligible mobile number and remain eligible under the anti-fraud rules. The
              referral reward remains estimated until the invited person completes identity
              verification, the minimum qualifying deposit, and one successful in-app P2P transfer
              within the applicable activation window.
            </li>
            <li>
              <strong className="font-semibold text-zinc-900">
                Anti-Fraud Clause:
              </strong>{" "}
              The company reserves the absolute right to permanently freeze, erase, or void any
              waitlist balances suspected of originating from automated bots, virtual/VoIP
              numbers, or manipulative referral circles.
            </li>
          </ul>
          {internationalRewards ? (
            <section
              aria-labelledby={`${titleId}-international`}
              className="mt-6 border-t border-zinc-200 pt-5"
            >
              <h3
                className="text-base font-semibold text-zinc-950"
                id={`${titleId}-international`}
              >
                International Reward Terms
              </h3>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">
                For members outside the African country reward program
              </p>
              <ul className="mt-4 list-disc space-y-3 pl-5">
                <li>
                  <strong className="font-semibold text-zinc-900">
                    Estimated International Bonuses:
                  </strong>{" "}
                  International members who finish in the final reward range receive an estimated{" "}
                  {internationalRewards.signupReward} signup bonus and an estimated{" "}
                  {internationalRewards.referralReward} for each successful, unique
                  referral.
                </li>
                <li>
                  <strong className="font-semibold text-zinc-900">
                    Deposit and Transfer Required:
                  </strong>{" "}
                  Signup alone does not make either bonus redeemable. After launch, the
                  member must complete identity verification, fund the account with at
                  least the local-currency equivalent of $2.00 USD, and complete one
                  successful in-app transfer.
                </li>
                <li>
                  <strong className="font-semibold text-zinc-900">
                    Availability:
                  </strong>{" "}
                  International rewards are subject to product availability, local law,
                  supported countries, and the anti-fraud and expiration rules above.
                </li>
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Features({ destinationName }: { destinationName: string }) {
  return (
    <section className="relative overflow-hidden bg-transparent pb-20 pt-12 md:pb-32 md:pt-20">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-80 bg-gradient-to-b from-transparent to-background"
      />
      <div className="relative z-10 mx-auto max-w-3xl px-6 lg:max-w-5xl">
        <div className="relative z-10 grid grid-cols-6 gap-3">
          <Card className="relative col-span-full flex overflow-hidden lg:col-span-2">
            <CardContent className="relative m-auto size-fit pt-6 text-center">
              <div className="relative flex h-24 w-56 items-center text-muted-foreground">
                <svg
                  className="absolute inset-0 size-full"
                  viewBox="0 0 254 104"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M112.891 97.7022C140.366 97.0802 171.004 94.6715 201.087 87.5116C210.43 85.2881 219.615 82.6412 228.284 78.2473C232.198 76.3179 235.905 73.9942 239.348 71.3124C241.85 69.2557 243.954 66.7571 245.555 63.9408C249.34 57.3235 248.281 50.5341 242.498 45.6109C239.033 42.7237 235.228 40.2703 231.169 38.3054C219.443 32.7209 207.141 28.4382 194.482 25.534C184.013 23.1927 173.358 21.7755 162.64 21.2989C161.376 21.3512 160.113 21.181 158.908 20.796C158.034 20.399 156.857 19.1682 156.962 18.4535C157.115 17.8927 157.381 17.3689 157.743 16.9139C158.104 16.4588 158.555 16.0821 159.067 15.8066C160.14 15.4683 161.274 15.3733 162.389 15.5286C179.805 15.3566 196.626 18.8373 212.998 24.462C220.978 27.2494 228.798 30.4747 236.423 34.1232C240.476 36.1159 244.202 38.7131 247.474 41.8258C254.342 48.2578 255.745 56.9397 251.841 65.4892C249.793 69.8582 246.736 73.6777 242.921 76.6327C236.224 82.0192 228.522 85.4602 220.502 88.2924C205.017 93.7847 188.964 96.9081 172.738 99.2109C153.442 101.949 133.993 103.478 114.506 103.79C91.1468 104.161 67.9334 102.97 45.1169 97.5831C36.0094 95.5616 27.2626 92.1655 19.1771 87.5116C13.839 84.5746 9.1557 80.5802 5.41318 75.7725C-0.54238 67.7259 -1.13794 59.1763 3.25594 50.2827C5.82447 45.3918 9.29572 41.0315 13.4863 37.4319C24.2989 27.5721 37.0438 20.9681 50.5431 15.7272C68.1451 8.8849 86.4883 5.1395 105.175 2.83669C129.045 0.0992292 153.151 0.134761 177.013 2.94256C197.672 5.23215 218.04 9.01724 237.588 16.3889C240.089 17.3418 242.498 18.5197 244.933 19.6446C246.627 20.4387 247.725 21.6695 246.997 23.615C246.455 25.1105 244.814 25.5605 242.63 24.5811C230.322 18.9961 217.233 16.1904 204.117 13.4376C188.761 10.3438 173.2 8.36665 157.558 7.52174C129.914 5.70776 102.154 8.06792 75.2124 14.5228C60.6177 17.8788 46.5758 23.2977 33.5102 30.6161C26.6595 34.3329 20.4123 39.0673 14.9818 44.658C12.9433 46.8071 11.1336 49.1622 9.58207 51.6855C4.87056 59.5336 5.61172 67.2494 11.9246 73.7608C15.2064 77.0494 18.8775 79.925 22.8564 82.3236C31.6176 87.7101 41.3848 90.5291 51.3902 92.5804C70.6068 96.5773 90.0219 97.7419 112.891 97.7022Z"
                    fill="currentColor"
                  />
                </svg>
                <span className="mx-auto block w-fit text-5xl font-semibold text-foreground">$</span>
              </div>
              <h2 className="mt-6 text-3xl font-semibold">Your Global USD Account</h2>
              <p className="mt-2 max-w-52 text-sm text-muted-foreground">
                Receive USD from employers, clients, family, and supported platforms.
              </p>
            </CardContent>
          </Card>

          <Card className="relative col-span-full overflow-hidden sm:col-span-3 lg:col-span-2">
            <CardContent className="pt-6 text-center">
              <div className="relative mx-auto flex aspect-square size-32 rounded-full border border-border before:absolute before:-inset-2 before:rounded-full before:border before:border-border/60">
                <svg
                  className="m-auto size-24 text-foreground"
                  viewBox="0 0 96 96"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                >
                  <path d="M12 49H84" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M30 43.5C30 33.6 38.1 25.5 48 25.5C57.9 25.5 66 33.6 66 43.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M35.5 43.5C35.5 36.6 41.1 31 48 31C54.9 31 60.5 36.6 60.5 43.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M41 43.5C41 39.6 44.1 36.5 48 36.5C51.9 36.5 55 39.6 55 43.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M48 42V54.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M42.5 50.5C42.5 50.5 42.8 60.3 36.5 67" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M53.5 50.5C53.5 50.5 53.2 61.5 58.8 68.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M48 60C48 60 47.2 68.2 42 74" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M60.5 54C60.5 54 61.6 60.2 66.5 64.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M35.5 53.5C35.5 53.5 34.9 58.5 30 63.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                </svg>
              </div>
              <div className="relative z-10 mt-6 space-y-2">
                <h2 className="text-lg font-medium">Keep It in USD</h2>
                <p className="text-sm text-muted-foreground">
                  Hold your earnings in USD and choose when to convert them.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="relative col-span-full overflow-hidden sm:col-span-3 lg:col-span-2">
            <CardContent className="pt-6">
              <div className="pt-6 lg:px-6">
                <svg className="w-full text-muted-foreground" viewBox="0 0 386 123" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect width="386" height="123" rx="10" fill="currentColor" opacity="0.08" />
                  <path
                    d="M3 121.077C3 121.077 15.3041 93.6691 36.0195 87.756C56.7349 81.8429 66.6632 80.9723 66.6632 80.9723C66.6632 80.9723 80.0327 80.9723 91.4656 80.9723C102.898 80.9723 100.415 64.2824 108.556 64.2824C116.696 64.2824 117.693 92.1332 125.226 92.1332C132.759 92.1332 142.07 78.5115 153.591 80.9723C165.113 83.433 186.092 92.1332 193 92.1332C199.908 92.1332 205.274 64.2824 213.017 64.2824C220.76 64.2824 237.832 93.8946 243.39 92.1332C248.948 90.3718 257.923 60.5 265.284 60.5C271.145 60.5 283.204 87.7182 285.772 87.756C293.823 87.8746 299.2 73.0802 304.411 73.0802C311.283 73.0802 321.425 65.9506 333.552 64.2824C345.68 62.6141 346.91 82.4553 362.27 80.9723C377.629 79.4892 383 106.605 383 106.605"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="relative z-10 mt-14 space-y-2 text-center">
                <h2
                  key={destinationName}
                  className="text-lg font-medium animate-audience-word-in"
                >
                  Move Money to {destinationName}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Transfer to supported banks and mobile wallets in {destinationName}.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="relative col-span-full overflow-hidden lg:col-span-3">
            <CardContent className="grid gap-8 pt-6 sm:grid-cols-2 lg:grid-cols-1">
              <div className="relative z-10 flex flex-col justify-between space-y-12 lg:space-y-6">
                <div className="relative flex aspect-square size-12 rounded-full border border-border before:absolute before:-inset-2 before:rounded-full before:border before:border-border/60">
                  <Shield className="m-auto size-5" strokeWidth={1} />
                </div>
                <div className="space-y-2">
                  <h2 className="text-lg font-medium">One Global Card</h2>
                  <p className="text-sm text-muted-foreground">
                    Spend your available balance online and internationally.
                  </p>
                </div>
              </div>
              <div className="rounded-tl-2xl relative -mb-6 -mr-6 mt-6 h-fit border-l border-t border-border p-6 py-6 sm:ml-6">
                <div className="absolute left-3 top-2 flex gap-1">
                  <span className="block size-2 rounded-full border border-border" />
                  <span className="block size-2 rounded-full border border-border" />
                  <span className="block size-2 rounded-full border border-border" />
                </div>
                <div className="mt-6 space-y-3 text-sm">
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-background text-xs shadow-sm ring-1 ring-border">
                        🇺🇸
                      </span>
                      United States
                    </span>
                    <span className="font-medium">USD</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-background text-xs shadow-sm ring-1 ring-border">
                        🇬🇧
                      </span>
                      United Kingdom
                    </span>
                    <span className="font-medium">GBP</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-background text-xs shadow-sm ring-1 ring-border">
                        🇪🇺
                      </span>
                      Europe
                    </span>
                    <span className="font-medium">EUR</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="relative col-span-full overflow-hidden lg:col-span-3">
            <CardContent className="grid h-full gap-8 pt-6 sm:grid-cols-2 lg:grid-cols-1">
              <div className="relative z-10 flex flex-col justify-between space-y-12 lg:space-y-6">
                <div className="relative flex aspect-square size-12 rounded-full border border-border before:absolute before:-inset-2 before:rounded-full before:border before:border-border/60">
                  <Users className="m-auto size-6" strokeWidth={1} />
                </div>
                <div className="space-y-2">
                  <h2 className="text-lg font-medium">Transparent Rates</h2>
                  <p className="text-sm text-muted-foreground">
                    See the rate, fee, and recipient amount before confirming.
                  </p>
                </div>
              </div>
              <div className="rounded-tl-2xl relative -mb-6 -mr-6 mt-6 h-fit border-l border-t border-border p-6 py-6 sm:ml-6">
                <div className="absolute left-3 top-2 flex gap-1">
                  <span className="block size-2 rounded-full border border-border" />
                  <span className="block size-2 rounded-full border border-border" />
                  <span className="block size-2 rounded-full border border-border" />
                </div>
                <div className="mt-6 space-y-3 text-sm">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>You received</span>
                    <span className="font-medium text-foreground">$500.00</span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Total fee</span>
                    <span className="font-medium text-foreground">Shown upfront</span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Exchange rate</span>
                    <span className="font-medium text-foreground">Live quote</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3 py-2">
                    <span>Recipient gets</span>
                    <span className="font-medium">Exact ETB amount</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="relative col-span-full overflow-hidden">
            <CardContent className="grid gap-8 pt-6 sm:grid-cols-2">
              <div className="relative z-10 flex flex-col justify-between space-y-12 lg:space-y-6">
                <div className="relative flex aspect-square size-12 rounded-full border border-border before:absolute before:-inset-2 before:rounded-full before:border before:border-border/60">
                  <CheckCircle2 className="m-auto size-6" strokeWidth={1} />
                </div>
                <div className="space-y-2">
                  <h2 className="text-lg font-medium">Delivered or Automatically Reversed</h2>
                  <p className="max-w-md text-sm text-muted-foreground">
                    Every payout is designed to end confirmed by the recipient&rsquo;s bank or
                    wallet, or automatically returned&mdash;never stuck between systems.
                  </p>
                </div>
              </div>
              <div className="rounded-tl-2xl relative -mb-6 -mr-6 mt-6 h-fit border-l border-t border-border p-6 py-6 sm:ml-6">
                <div className="absolute left-3 top-2 flex gap-1">
                  <span className="block size-2 rounded-full border border-border" />
                  <span className="block size-2 rounded-full border border-border" />
                  <span className="block size-2 rounded-full border border-border" />
                </div>
                <div className="mt-6 space-y-3 text-sm">
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-background text-[10px] font-semibold shadow-sm ring-1 ring-border">
                        ✓
                      </span>
                      Funds Received
                    </span>
                    <span className="font-medium">Confirmed</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-background text-[10px] font-semibold shadow-sm ring-1 ring-border">
                        ✓
                      </span>
                      ETB Reserved
                    </span>
                    <span className="font-medium">Ready</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-border bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="grid size-5 place-items-center rounded-full bg-background text-[10px] font-semibold shadow-sm ring-1 ring-border">
                        ✓
                      </span>
                      Payout Confirmed
                    </span>
                    <span className="font-medium">Delivered</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

const HeroHeader = () => {
  const [isScrolled, setIsScrolled] = React.useState(false);

  React.useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 50);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header>
      <nav className="fixed z-20 w-full px-2">
        <div
          className={cn(
            "mx-auto mt-2 max-w-6xl px-6 transition-all duration-300 lg:px-12",
            isScrolled &&
              "max-w-4xl rounded-2xl border bg-background/50 backdrop-blur-lg lg:px-5",
          )}
        >
          <div className="relative flex flex-wrap items-center justify-between gap-6 py-3 lg:gap-0 lg:py-4">
            <div className="flex items-center">
              <Link
                href="/"
                aria-label="Peso home"
                className="flex items-center gap-2.5"
              >
                <img
                  src="/fintech-logo.webp"
                  alt=""
                  aria-hidden="true"
                  width="98"
                  height="96"
                  className="h-9 w-auto"
                />
                <span className="text-xl font-semibold tracking-tight text-foreground">
                  Peso
                </span>
              </Link>
            </div>
            <Link
              href="/about"
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-base font-medium text-muted-foreground duration-150 hover:text-accent-foreground"
            >
              About
            </Link>
            <LanguageSelector />
          </div>
        </div>
      </nav>
    </header>
  );
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const Logo = ({ className }: { className?: string }) => {
  return (
    <svg
      viewBox="0 0 78 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("h-5 w-auto", className)}
    >
      <path
        d="M3 0H5V18H3V0ZM13 0H15V18H13V0ZM18 3V5H0V3H18ZM0 15V13H18V15H0Z"
        fill="url(#logo-gradient)"
      />
      <path
        d="M27.06 7.054V12.239C27.06 12.5903 27.1393 12.8453 27.298 13.004C27.468 13.1513 27.7513 13.225 28.148 13.225H29.338V14.84H27.808C26.9353 14.84 26.2667 14.636 25.802 14.228C25.3373 13.82 25.105 13.157 25.105 12.239V7.054H24V5.473H25.105V3.144H27.06V5.473H29.338V7.054H27.06ZM30.4782 10.114C30.4782 9.17333 30.6709 8.34033 31.0562 7.615C31.4529 6.88967 31.9855 6.32867 32.6542 5.932C33.3342 5.524 34.0822 5.32 34.8982 5.32C35.6349 5.32 36.2752 5.46733 36.8192 5.762C37.3745 6.04533 37.8165 6.40233 38.1452 6.833V5.473H40.1002V14.84H38.1452V13.446C37.8165 13.888 37.3689 14.2563 36.8022 14.551C36.2355 14.8457 35.5895 14.993 34.8642 14.993C34.0595 14.993 33.3229 14.789 32.6542 14.381C31.9855 13.9617 31.4529 13.3837 31.0562 12.647C30.6709 11.899 30.4782 11.0547 30.4782 10.114ZM38.1452 10.148C38.1452 9.502 38.0092 8.941 37.7372 8.465C37.4765 7.989 37.1309 7.62633 36.7002 7.377C36.2695 7.12767 35.8049 7.003 35.3062 7.003C34.8075 7.003 34.3429 7.12767 33.9122 7.377C33.4815 7.615 33.1302 7.972 32.8582 8.448C32.5975 8.91267 32.4672 9.468 32.4672 10.114C32.4672 10.76 32.5975 11.3267 32.8582 11.814C33.1302 12.3013 33.4815 12.6753 33.9122 12.936C34.3542 13.1853 34.8189 13.31 35.3062 13.31C35.8049 13.31 36.2695 13.1853 36.7002 12.936C37.1309 12.6867 37.4765 12.324 37.7372 11.848C38.0092 11.3607 38.1452 10.794 38.1452 10.148ZM43.6317 4.232C43.2803 4.232 42.9857 4.113 42.7477 3.875C42.5097 3.637 42.3907 3.34233 42.3907 2.991C42.3907 2.63967 42.5097 2.345 42.7477 2.107C42.9857 1.869 43.2803 1.75 43.6317 1.75C43.9717 1.75 44.2607 1.869 44.4987 2.107C44.7367 2.345 44.8557 2.63967 44.8557 2.991C44.8557 3.34233 44.7367 3.637 44.4987 3.875C44.2607 4.113 43.9717 4.232 43.6317 4.232ZM44.5837 5.473V14.84H42.6457V5.473H44.5837ZM49.0661 2.26V14.84H47.1281V2.26H49.0661ZM50.9645 10.114C50.9645 9.17333 51.1572 8.34033 51.5425 7.615C51.9392 6.88967 52.4719 6.32867 53.1405 5.932C53.8205 5.524 54.5685 5.32 55.3845 5.32C56.1212 5.32 56.7615 5.46733 57.3055 5.762C57.8609 6.04533 58.3029 6.40233 58.6315 6.833V5.473H60.5865V14.84H58.6315V13.446C58.3029 13.888 57.8552 14.2563 57.2885 14.551C56.7219 14.8457 56.0759 14.993 55.3505 14.993C54.5459 14.993 53.8092 14.789 53.1405 14.381C52.4719 13.9617 51.9392 13.3837 51.5425 12.647C51.1572 11.899 50.9645 11.0547 50.9645 10.114ZM58.6315 10.148C58.6315 9.502 58.4955 8.941 58.2235 8.465C57.9629 7.989 57.6172 7.62633 57.1865 7.377C56.7559 7.12767 56.2912 7.003 55.7925 7.003C55.2939 7.003 54.8292 7.12767 54.3985 7.377C53.9679 7.615 53.6165 7.972 53.3445 8.448C53.0839 8.91267 52.9535 9.468 52.9535 10.114C52.9535 10.76 53.0839 11.3267 53.3445 11.814C53.6165 12.3013 53.9679 12.6753 54.3985 12.936C54.8405 13.1853 55.3052 13.31 55.7925 13.31C56.2912 13.31 56.7559 13.1853 57.1865 12.936C57.6172 12.6867 57.9629 12.324 58.2235 11.848C58.4955 11.3607 58.6315 10.794 58.6315 10.148ZM65.07 6.833C65.3533 6.357 65.7273 5.98867 66.192 5.728C66.668 5.456 67.229 5.32 67.875 5.32V7.326H67.382C66.6227 7.326 66.0447 7.51867 65.648 7.904C65.2627 8.28933 65.07 8.958 65.07 9.91V14.84H63.132V5.473H65.07V6.833ZM73.3624 10.165L77.6804 14.84H75.0624L71.5944 10.811V14.84H69.6564V2.26H71.5944V9.57L74.9944 5.473H77.6804L73.3624 10.165Z"
        fill="currentColor"
      />
      <defs>
        <linearGradient id="logo-gradient" x1="10" y1="0" x2="10" y2="20" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9B99FE" />
          <stop offset="1" stopColor="#2BC8B7" />
        </linearGradient>
      </defs>
    </svg>
  );
};
