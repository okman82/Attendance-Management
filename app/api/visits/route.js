import { NextResponse } from "next/server";
import { redis } from "@/lib/redis";

export const runtime = "nodejs";

const VISIT_COOKIE = "cdy_visited";
const VISIT_KEY = "cdy_visit_count";

export async function GET(req) {
  if (!redis) {
    return NextResponse.json({ success: false }, { status: 503 });
  }

  const alreadyVisited = req.cookies.get(VISIT_COOKIE)?.value === "1";

  let count;
  try {
    count = alreadyVisited
      ? (await redis.get(VISIT_KEY)) || 0
      : await redis.incr(VISIT_KEY);
  } catch {
    return NextResponse.json({ success: false }, { status: 502 });
  }

  const res = NextResponse.json({ success: true, count });
  if (!alreadyVisited) {
    res.cookies.set(VISIT_COOKIE, "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365 * 5, // 5년
    });
  }
  return res;
}
