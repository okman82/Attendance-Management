import { NextResponse } from "next/server";
import {
  DETAIL_URL,
  REFERER_URL,
  ORIGIN_URL,
  SESSION_COOKIE,
  decodeSession,
  formatHoursMinutes,
  todayDateStringKST,
  nowTimeStringKST,
  computeMonthlyTotals,
  findDay,
} from "@/lib/codyssey";

export const runtime = "nodejs";

export async function GET(req) {
  const raw = req.cookies.get(SESSION_COOKIE.name)?.value;
  const session = decodeSession(raw);
  if (!session) {
    return NextResponse.json({ success: false, reason: "auth" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000); // KST
  const year = searchParams.get("year") || String(now.getUTCFullYear());
  const month = searchParams.get("month") || String(now.getUTCMonth() + 1);

  const cookieHeader = `JSESSIONID=${session.JSESSIONID}; XSRF-TOKEN=${session["XSRF-TOKEN"] || ""}`;

  let res;
  try {
    res = await fetch(`${DETAIL_URL}?year=${year}&month=${month}`, {
      headers: {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
        Referer: REFERER_URL,
        Origin: ORIGIN_URL,
        Cookie: cookieHeader,
        "User-Agent": "Mozilla/5.0",
      },
    });
  } catch {
    return NextResponse.json({ success: false, reason: "network" }, { status: 502 });
  }

  if (res.status >= 300 && res.status < 400) {
    return NextResponse.json({ success: false, reason: "auth" }, { status: 401 });
  }
  if (res.status === 403) {
    return NextResponse.json({ success: false, reason: "auth" }, { status: 401 });
  }
  if (res.status === 429) {
    const retryAfter = res.headers.get("retry-after");
    return NextResponse.json(
      { success: false, reason: "rate_limited", retryAfter },
      { status: 429 },
    );
  }
  if (res.status !== 200) {
    return NextResponse.json({ success: false, reason: "format" }, { status: 502 });
  }

  const contentType = res.headers.get("content-type") || "";
  const text = await res.text();

  if (contentType.includes("text/html") || text.trimStart().startsWith("<")) {
    // 200으로 로그인 페이지 HTML이 돌아오는 경우 — 세션 만료로 간주
    return NextResponse.json({ success: false, reason: "auth" }, { status: 401 });
  }

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return NextResponse.json({ success: false, reason: "auth" }, { status: 401 });
  }

  if (!json || json.success !== true || !Array.isArray(json.detail_list)) {
    return NextResponse.json({ success: false, reason: "format" }, { status: 502 });
  }

  const todayStr = todayDateStringKST();
  const todayEntry = findDay(json.detail_list, todayStr);
  const totals = computeMonthlyTotals(json.detail_list);
  const todayReflectedSeconds = todayEntry
    ? (todayEntry.system_seconds || 0) + (todayEntry.add_seconds || 0)
    : 0;
  const sessions =
    todayEntry && Array.isArray(todayEntry.sessions) ? todayEntry.sessions : [];

  return NextResponse.json({
    success: true,
    today: {
      date: todayStr,
      sessions,
      reflectedSeconds: todayReflectedSeconds,
      reflectedLabel: formatHoursMinutes(todayReflectedSeconds),
    },
    month: {
      year: json.year ?? year,
      month: json.month ?? month,
      totalSystemSeconds: totals.totalSystem,
      totalAddSeconds: totals.totalAdd,
      totalReflectedSeconds: totals.totalReflected,
      totalSystemLabel: formatHoursMinutes(totals.totalSystem),
      totalAddLabel: formatHoursMinutes(totals.totalAdd),
      totalReflectedLabel: formatHoursMinutes(totals.totalReflected),
    },
    lastChecked: nowTimeStringKST(),
  });
}
