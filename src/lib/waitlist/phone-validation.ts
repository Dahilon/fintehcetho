import {
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from "libphonenumber-js/max";

const CANONICAL_E164_PATTERN = /^\+[1-9][0-9]{6,14}$/;
const NATIONAL_DIGITS_PATTERN = /^[0-9]{4,15}$/;
const ALLOWED_MOBILE_TYPES = new Set(["MOBILE", "FIXED_LINE_OR_MOBILE"]);

export type MobilePhoneValidationResult =
  | {
      valid: true;
      phoneNumber: PhoneNumber;
    }
  | {
      valid: false;
      reason:
        | "invalid_characters"
        | "invalid_length"
        | "invalid_country"
        | "invalid_number"
        | "non_mobile_number";
    };

export function normalizeNationalPhoneDigits(value: string) {
  return value.replace(/\s/g, "");
}

export function validateNationalMobilePhone(
  value: string,
  countryCode: CountryCode,
): MobilePhoneValidationResult {
  const normalizedValue = normalizeNationalPhoneDigits(value);

  if (!/^[0-9]*$/.test(normalizedValue)) {
    return { valid: false, reason: "invalid_characters" };
  }

  if (!NATIONAL_DIGITS_PATTERN.test(normalizedValue)) {
    return { valid: false, reason: "invalid_length" };
  }

  return validateParsedMobilePhone(normalizedValue, countryCode);
}

export function validateCanonicalMobilePhone(
  value: string,
  countryCode: CountryCode,
): MobilePhoneValidationResult {
  if (!CANONICAL_E164_PATTERN.test(value)) {
    return {
      valid: false,
      reason: /[^+0-9]/.test(value) ? "invalid_characters" : "invalid_length",
    };
  }

  return validateParsedMobilePhone(value, countryCode, true);
}

function validateParsedMobilePhone(
  value: string,
  countryCode: CountryCode,
  requireCanonicalE164 = false,
): MobilePhoneValidationResult {
  const parsedNumber = parsePhoneNumberFromString(value, countryCode);

  if (!parsedNumber || parsedNumber.country !== countryCode) {
    return { valid: false, reason: "invalid_country" };
  }

  if (
    !parsedNumber.isPossible() ||
    !parsedNumber.isValid() ||
    (requireCanonicalE164 && parsedNumber.number !== value)
  ) {
    return { valid: false, reason: "invalid_number" };
  }

  const numberType = parsedNumber.getType();

  if (!numberType || !ALLOWED_MOBILE_TYPES.has(numberType)) {
    return { valid: false, reason: "non_mobile_number" };
  }

  return {
    valid: true,
    phoneNumber: parsedNumber,
  };
}
