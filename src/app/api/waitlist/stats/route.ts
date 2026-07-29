import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("get_public_waitlist_count");
    const stats = Array.isArray(data) ? data[0] : data;

    if (error || !stats) {
      throw new Error(`Public waitlist count failed: ${error?.code ?? "empty"}`);
    }

    return Response.json(
      {
        count: Number(stats.public_count),
        foundingGoal: Number(stats.founding_goal),
        isActual: Boolean(stats.is_actual),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Could not load the waitlist count." },
      { status: 500 },
    );
  }
}
