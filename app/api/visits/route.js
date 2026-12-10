import { NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import { todayDateStringKST } from "@/lib/codyssey";

export const runtime = "nodejs";

const VISIT_COOKIE = "cdy_visited"; // 누적(평생) 방문자 집계용 — 한 번 세면 영구 유지
const VISIT_TODAY_COOKIE = "cdy_visited_today"; // 오늘 방문자 집계용 — 값은 마지막으로 센 KST 날짜 문자열
const VISIT_KEY = "cdy_visit_count";
const DAILY_KEY_PREFIX = "cdy_visit_count:daily:";

export async function GET(req) {
  if (!redis) {
    return NextResponse.json({ success: false }, { status: 503 });
  }

  const today = todayDateStringKST();
  const dailyKey = `${DAILY_KEY_PREFIX}${today}`;

  const alreadyVisitedEver = req.cookies.get(VISIT_COOKIE)?.value === "1";
  const alreadyCountedToday = req.cookies.get(VISIT_TODAY_COOKIE)?.value === today;

  let total;
  let todayCount;
  try {
    const totalPromise = alreadyVisitedEver ? redis.get(VISIT_KEY) : redis.incr(VISIT_KEY);
    const todayPromise = alreadyCountedToday ? redis.get(dailyKey) : redis.incr(dailyKey);
    [total, todayCount] = await Promise.all([totalPromise, todayPromise]);
    if (!alreadyCountedToday) {
      // 자정이 지나면 자연히 더 이상 조회되지 않는 과거 날짜 키이므로, 디스크 정리를 위해 짧은 TTL만 둔다.
      await redis.expire(dailyKey, 60 * 60 * 24 * 3);
    }
  } catch {
    return NextResponse.json({ success: false }, { status: 502 });
  }

  const res = NextResponse.json({ success: true, total: total || 0, today: todayCount || 0 });
  if (!alreadyVisitedEver) {
    res.cookies.set(VISIT_COOKIE, "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365 * 5, // 5년
    });
  }
  if (!alreadyCountedToday) {
    res.cookies.set(VISIT_TODAY_COOKIE, today, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 36, // 하루 기준이 지나도 자정 근처 오차를 흡수하도록 36시간
    });
  }
  return res;
}
