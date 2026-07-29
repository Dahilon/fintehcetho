import { getCountries, type CountryCode } from "libphonenumber-js";
import { getActiveRewardPolicy } from "@/lib/rewards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const countryCode = new URL(request.url).searchParams
      .get("country")
      ?.toUpperCase() as CountryCode | undefined;

    if (!countryCode || !getCountries().includes(countryCode)) {
      return Response.json(
        { error: "Select a valid country." },
        { status: 400 },
      );
    }

    const policy = await getActiveRewardPolicy(countryCode);

    if (!policy) {
      return Response.json(
        { rewardPolicy: null },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    return Response.json(
      { rewardPolicy: policy },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error(
      "Reward policy route error",
      error instanceof Error ? error.message : "Unknown error",
    );
    return Response.json(
      { error: "Reward values are temporarily unavailable." },
      { status: 500 },
    );
  }
}
