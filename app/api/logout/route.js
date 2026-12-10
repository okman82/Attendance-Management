import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/codyssey";

export const runtime = "nodejs";

export async function POST() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE.name, "", {
    ...SESSION_COOKIE.options,
    maxAge: 0,
  });
  return res;
}
