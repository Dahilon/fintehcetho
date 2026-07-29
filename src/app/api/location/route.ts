import { getCountries, type CountryCode } from "libphonenumber-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getRequestCountry(request: Request) {
  const countryCode = (
    request.headers.get("x-vercel-ip-country") ??
    request.headers.get("cf-ipcountry") ??
    request.headers.get("x-country-code")
  )?.toUpperCase() as CountryCode | undefined;

  return countryCode && getCountries().includes(countryCode)
    ? countryCode
    : null;
}

export async function GET(request: Request) {
  return Response.json(
    { countryCode: getRequestCountry(request) },
    {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    },
  );
}
