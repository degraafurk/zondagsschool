import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const authenticated = !error && typeof data?.claims?.sub === "string";

  return NextResponse.json(
    { authenticated },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } },
  );
}
