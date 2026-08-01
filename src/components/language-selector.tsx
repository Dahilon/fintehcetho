"use client";

import React from "react";
import { cn } from "@/lib/utils";

const pageLanguage = "en";
const storageKey = "site-language";
const googleTranslateElementId = "google_translate_element";
const googleTranslateScriptId = "google-translate-script";

const languages = [
  { code: "en", flag: "🇺🇸", label: "English" },
  { code: "af", flag: "🇿🇦", label: "Afrikaans" },
  { code: "sq", flag: "🇦🇱", label: "Albanian" },
  { code: "am", flag: "🇪🇹", label: "Amharic" },
  { code: "ar", flag: "🇸🇦", label: "Arabic" },
  { code: "hy", flag: "🇦🇲", label: "Armenian" },
  { code: "az", flag: "🇦🇿", label: "Azerbaijani" },
  { code: "eu", flag: "🇪🇸", label: "Basque" },
  { code: "be", flag: "🇧🇾", label: "Belarusian" },
  { code: "bn", flag: "🇧🇩", label: "Bengali" },
  { code: "bs", flag: "🇧🇦", label: "Bosnian" },
  { code: "bg", flag: "🇧🇬", label: "Bulgarian" },
  { code: "ca", flag: "🇪🇸", label: "Catalan" },
  { code: "ceb", flag: "🇵🇭", label: "Cebuano" },
  { code: "ny", flag: "🇲🇼", label: "Chichewa" },
  { code: "zh-CN", flag: "🇨🇳", label: "Chinese Simplified" },
  { code: "zh-TW", flag: "🇹🇼", label: "Chinese Traditional" },
  { code: "co", flag: "🇫🇷", label: "Corsican" },
  { code: "hr", flag: "🇭🇷", label: "Croatian" },
  { code: "cs", flag: "🇨🇿", label: "Czech" },
  { code: "da", flag: "🇩🇰", label: "Danish" },
  { code: "nl", flag: "🇳🇱", label: "Dutch" },
  { code: "eo", flag: "🌐", label: "Esperanto" },
  { code: "et", flag: "🇪🇪", label: "Estonian" },
  { code: "tl", flag: "🇵🇭", label: "Filipino" },
  { code: "fi", flag: "🇫🇮", label: "Finnish" },
  { code: "fr", flag: "🇫🇷", label: "French" },
  { code: "fy", flag: "🇳🇱", label: "Frisian" },
  { code: "gl", flag: "🇪🇸", label: "Galician" },
  { code: "ka", flag: "🇬🇪", label: "Georgian" },
  { code: "de", flag: "🇩🇪", label: "German" },
  { code: "el", flag: "🇬🇷", label: "Greek" },
  { code: "gu", flag: "🇮🇳", label: "Gujarati" },
  { code: "ht", flag: "🇭🇹", label: "Haitian Creole" },
  { code: "ha", flag: "🇳🇬", label: "Hausa" },
  { code: "haw", flag: "🇺🇸", label: "Hawaiian" },
  { code: "iw", flag: "🇮🇱", label: "Hebrew" },
  { code: "hi", flag: "🇮🇳", label: "Hindi" },
  { code: "hmn", flag: "🌐", label: "Hmong" },
  { code: "hu", flag: "🇭🇺", label: "Hungarian" },
  { code: "is", flag: "🇮🇸", label: "Icelandic" },
  { code: "ig", flag: "🇳🇬", label: "Igbo" },
  { code: "id", flag: "🇮🇩", label: "Indonesian" },
  { code: "ga", flag: "🇮🇪", label: "Irish" },
  { code: "it", flag: "🇮🇹", label: "Italian" },
  { code: "ja", flag: "🇯🇵", label: "Japanese" },
  { code: "jw", flag: "🇮🇩", label: "Javanese" },
  { code: "kn", flag: "🇮🇳", label: "Kannada" },
  { code: "kk", flag: "🇰🇿", label: "Kazakh" },
  { code: "km", flag: "🇰🇭", label: "Khmer" },
  { code: "ko", flag: "🇰🇷", label: "Korean" },
  { code: "ku", flag: "🌐", label: "Kurdish" },
  { code: "ky", flag: "🇰🇬", label: "Kyrgyz" },
  { code: "lo", flag: "🇱🇦", label: "Lao" },
  { code: "la", flag: "🇻🇦", label: "Latin" },
  { code: "lv", flag: "🇱🇻", label: "Latvian" },
  { code: "lt", flag: "🇱🇹", label: "Lithuanian" },
  { code: "lb", flag: "🇱🇺", label: "Luxembourgish" },
  { code: "mk", flag: "🇲🇰", label: "Macedonian" },
  { code: "mg", flag: "🇲🇬", label: "Malagasy" },
  { code: "ms", flag: "🇲🇾", label: "Malay" },
  { code: "ml", flag: "🇮🇳", label: "Malayalam" },
  { code: "mt", flag: "🇲🇹", label: "Maltese" },
  { code: "mi", flag: "🇳🇿", label: "Maori" },
  { code: "mr", flag: "🇮🇳", label: "Marathi" },
  { code: "mn", flag: "🇲🇳", label: "Mongolian" },
  { code: "my", flag: "🇲🇲", label: "Myanmar" },
  { code: "ne", flag: "🇳🇵", label: "Nepali" },
  { code: "no", flag: "🇳🇴", label: "Norwegian" },
  { code: "ps", flag: "🇦🇫", label: "Pashto" },
  { code: "fa", flag: "🇮🇷", label: "Persian" },
  { code: "pl", flag: "🇵🇱", label: "Polish" },
  { code: "pt", flag: "🇵🇹", label: "Portuguese" },
  { code: "pa", flag: "🇮🇳", label: "Punjabi" },
  { code: "ro", flag: "🇷🇴", label: "Romanian" },
  { code: "ru", flag: "🇷🇺", label: "Russian" },
  { code: "sm", flag: "🇼🇸", label: "Samoan" },
  { code: "gd", flag: "🇬🇧", label: "Scots Gaelic" },
  { code: "sr", flag: "🇷🇸", label: "Serbian" },
  { code: "st", flag: "🇱🇸", label: "Sesotho" },
  { code: "sn", flag: "🇿🇼", label: "Shona" },
  { code: "sd", flag: "🇵🇰", label: "Sindhi" },
  { code: "si", flag: "🇱🇰", label: "Sinhala" },
  { code: "sk", flag: "🇸🇰", label: "Slovak" },
  { code: "sl", flag: "🇸🇮", label: "Slovenian" },
  { code: "so", flag: "🇸🇴", label: "Somali" },
  { code: "es", flag: "🇪🇸", label: "Spanish" },
  { code: "su", flag: "🇮🇩", label: "Sundanese" },
  { code: "sw", flag: "🇰🇪", label: "Swahili" },
  { code: "sv", flag: "🇸🇪", label: "Swedish" },
  { code: "tg", flag: "🇹🇯", label: "Tajik" },
  { code: "ta", flag: "🇮🇳", label: "Tamil" },
  { code: "te", flag: "🇮🇳", label: "Telugu" },
  { code: "th", flag: "🇹🇭", label: "Thai" },
  { code: "tr", flag: "🇹🇷", label: "Turkish" },
  { code: "uk", flag: "🇺🇦", label: "Ukrainian" },
  { code: "ur", flag: "🇵🇰", label: "Urdu" },
  { code: "uz", flag: "🇺🇿", label: "Uzbek" },
  { code: "vi", flag: "🇻🇳", label: "Vietnamese" },
  { code: "cy", flag: "🇬🇧", label: "Welsh" },
  { code: "xh", flag: "🇿🇦", label: "Xhosa" },
  { code: "yi", flag: "🌐", label: "Yiddish" },
  { code: "yo", flag: "🇳🇬", label: "Yoruba" },
  { code: "zu", flag: "🇿🇦", label: "Zulu" },
] as const;

type LanguageCode = (typeof languages)[number]["code"];

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement?: new (options: Record<string, unknown>, element: string) => void;
      };
    };
  }
}

const languageCodes = languages.map((language) => language.code).join(",");

const languageAliases: Partial<Record<string, LanguageCode>> = {
  he: "iw",
  jv: "jw",
  zh: "zh-CN",
};

const rightToLeftLanguages = new Set<LanguageCode>(["ar", "fa", "iw", "ps", "sd", "ur", "yi"]);

const countryLanguageFallbacks: Partial<Record<string, LanguageCode>> = {
  ET: "am",
  DZ: "ar",
  EG: "ar",
  LY: "ar",
  MA: "ar",
  MR: "ar",
  SD: "ar",
  SO: "ar",
  TN: "ar",
  BJ: "fr",
  BF: "fr",
  BI: "fr",
  CD: "fr",
  CF: "fr",
  CG: "fr",
  CI: "fr",
  CM: "fr",
  DJ: "fr",
  GA: "fr",
  GN: "fr",
  GQ: "fr",
  KM: "fr",
  MG: "fr",
  ML: "fr",
  NE: "fr",
  SN: "fr",
  TD: "fr",
  TG: "fr",
  KE: "sw",
  RW: "sw",
  TZ: "sw",
  UG: "sw",
};

function isLanguageCode(value: string): value is LanguageCode {
  return languages.some((language) => language.code === value);
}

function normalizeLanguageCode(value: string) {
  const language = value.toLowerCase();

  if (isLanguageCode(language)) {
    return language;
  }

  return languageAliases[language] ?? null;
}

function getLocaleLanguage(locale: string) {
  try {
    const language = new Intl.Locale(locale).language;

    return normalizeLanguageCode(language);
  } catch {
    return null;
  }
}

function getLocaleRegion(locale: string) {
  try {
    return new Intl.Locale(locale).region ?? null;
  } catch {
    return null;
  }
}

function detectPreferredLanguage() {
  const browserLocales = navigator.languages?.length ? navigator.languages : [navigator.language];

  for (const locale of browserLocales) {
    const language = getLocaleLanguage(locale);

    if (language) {
      return language;
    }
  }

  for (const locale of browserLocales) {
    const region = getLocaleRegion(locale);

    if (region && countryLanguageFallbacks[region]) {
      return countryLanguageFallbacks[region];
    }
  }

  return pageLanguage;
}

function syncDocumentLanguage(language: LanguageCode) {
  document.documentElement.lang = language;
  document.documentElement.dir = rightToLeftLanguages.has(language) ? "rtl" : "ltr";
}

function setGoogleTranslateCookie(language: LanguageCode) {
  const cookieValue = language === pageLanguage ? "" : `/${pageLanguage}/${language}`;
  const expires = language === pageLanguage
    ? "Thu, 01 Jan 1970 00:00:00 GMT"
    : "Fri, 31 Dec 9999 23:59:59 GMT";
  const cookie = `googtrans=${cookieValue}; expires=${expires}; path=/`;

  document.cookie = cookie;

  if (window.location.hostname.includes(".")) {
    document.cookie = `${cookie}; domain=.${window.location.hostname}`;
  }
}

function applyGoogleTranslate(language: LanguageCode) {
  syncDocumentLanguage(language);
  setGoogleTranslateCookie(language);

  const googleSelect = document.querySelector<HTMLSelectElement>(".goog-te-combo");

  if (!googleSelect) {
    return false;
  }

  googleSelect.value = language === pageLanguage ? "" : language;
  googleSelect.dispatchEvent(new Event("change"));

  return true;
}

let domPatchedForGoogleTranslate = false;

function patchDomForGoogleTranslate() {
  if (domPatchedForGoogleTranslate) {
    return;
  }

  domPatchedForGoogleTranslate = true;

  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function (this: Node, child) {
    if (child.parentNode !== this) {
      return child;
    }

    return originalRemoveChild.call(this, child);
  } as typeof Node.prototype.removeChild;

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function (this: Node, newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      return newNode;
    }

    return originalInsertBefore.call(this, newNode, referenceNode);
  } as typeof Node.prototype.insertBefore;
}

function loadGoogleTranslate(language: LanguageCode) {
  patchDomForGoogleTranslate();

  window.googleTranslateElementInit = () => {
    const TranslateElement = window.google?.translate?.TranslateElement;

    if (!TranslateElement) {
      return;
    }

    const target = document.getElementById(googleTranslateElementId);

    if (target && !target.hasChildNodes()) {
      new TranslateElement(
        {
          pageLanguage,
          includedLanguages: languageCodes,
          autoDisplay: false,
        },
        googleTranslateElementId,
      );
    }

    window.setTimeout(() => applyGoogleTranslate(language), 300);
  };

  if (document.getElementById(googleTranslateScriptId)) {
    window.googleTranslateElementInit();
    return;
  }

  const script = document.createElement("script");
  script.id = googleTranslateScriptId;
  script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
  script.async = true;
  document.body.appendChild(script);
}

export function LanguageSelector({ className }: { className?: string }) {
  const [language, setLanguage] = React.useState<LanguageCode>(pageLanguage);

  React.useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const savedLanguage = window.localStorage.getItem(storageKey);
      const nextLanguage = savedLanguage && isLanguageCode(savedLanguage)
        ? savedLanguage
        : detectPreferredLanguage();

      setLanguage(nextLanguage);
      syncDocumentLanguage(nextLanguage);
      setGoogleTranslateCookie(nextLanguage);
      loadGoogleTranslate(nextLanguage);
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  function handleLanguageChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const nextLanguage = event.target.value as LanguageCode;

    setLanguage(nextLanguage);
    window.localStorage.setItem(storageKey, nextLanguage);

    if (!applyGoogleTranslate(nextLanguage)) {
      loadGoogleTranslate(nextLanguage);
    }
  }

  return (
    <label className={cn("inline-flex items-center shrink-0", className)}>
      <span className="sr-only">Language</span>
      <select
        value={language}
        onChange={handleLanguageChange}
        className="h-8 w-28 cursor-pointer rounded-xl border border-border bg-background/80 px-2 text-[0.8rem] font-medium text-foreground shadow-sm outline-none backdrop-blur-md transition focus:border-ring focus:ring-2 focus:ring-ring/30 sm:w-32 sm:px-2.5 sm:text-sm lg:w-44 lg:px-3"
        aria-label="Change language"
      >
        {languages.map((item) => (
          <option key={item.code} value={item.code}>
            {item.flag} {item.label}
          </option>
        ))}
      </select>
      <span id={googleTranslateElementId} className="sr-only" aria-hidden="true" />
    </label>
  );
}