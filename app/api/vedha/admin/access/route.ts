import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const { userId } = await auth();

  const adminIds = (process.env.VEDHA_ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return NextResponse.json(
    {
      authenticated: Boolean(userId),
      user_id: userId ?? null,
      admin_configured: adminIds.length > 0,
      is_admin: Boolean(userId && adminIds.includes(userId)),
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
        Vary: "Cookie, Authorization",
      },
    },
  );
}