import {
  getCountries,
  getCountryCallingCode,
  type CountryCode,
} from "libphonenumber-js";
import * as isoCountries from "i18n-iso-countries";
import englishCountryNames from "i18n-iso-countries/langs/en.json";
import { HeroSection } from "@/components/hero-section";

isoCountries.registerLocale(englishCountryNames);

function getCountryFlag(countryCode: CountryCode) {
  return countryCode
    .toUpperCase()
    .replace(/./g, (character) =>
      String.fromCodePoint(127397 + character.charCodeAt(0)),
    );
}

const countryOptions = getCountries()
  .map((iso) => ({
    iso,
    flag: getCountryFlag(iso),
    label: isoCountries.getName(iso, "en", { select: "official" }) ?? iso,
    dialCode: `+${getCountryCallingCode(iso)}`,
  }))
  .sort((firstCountry, secondCountry) => {
    if (firstCountry.label !== secondCountry.label) {
      return firstCountry.label < secondCountry.label ? -1 : 1;
    }

    return firstCountry.iso < secondCountry.iso ? -1 : 1;
  });

export default function Home() {
  return <HeroSection countryOptions={countryOptions} />;
}
