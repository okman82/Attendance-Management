// 코디세이(codyssey.kr) 연동 공용 헬퍼.
// 이 파일의 함수들은 모두 Next.js API 라우트(서버)에서만 사용된다 — 브라우저로는 전달되지 않는다.

export const AUTH_BASE = "https://api.ams.codyssey.kr";
export const DETAIL_URL = "https://api.usr.codyssey.kr/rest/secom/detail";
export const REFERER_URL = "https://usr.codyssey.kr/gyeongnam/main/access-time";
export const ORIGIN_URL = "https://usr.codyssey.kr";

const SESSION_COOKIE_NAME = "cdy_session";

/** fetch Response의 Set-Cookie 헤더들을 {name: value} 맵으로 파싱한다. */
export function parseSetCookies(headers) {
  const raw =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : headers.get("set-cookie")
        ? [headers.get("set-cookie")]
        : [];
  const jar = {};
  for (const line of raw) {
    const first = line.split(";")[0];
    const eq = first.indexOf("=");
    if (eq === -1) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (name) jar[name] = value;
  }
  return jar;
}

export function buildCookieHeader(jar) {
  return Object.entries(jar)
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

/** 우리 서비스 자체 세션 쿠키(httpOnly)에 담을 값을 만든다. */
export function encodeSession(jar) {
  const payload = {
    JSESSIONID: jar.JSESSIONID,
    "XSRF-TOKEN": jar["XSRF-TOKEN"],
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

export function decodeSession(raw) {
  if (!raw) return null;
  try {
    const payload = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    if (!payload || !payload.JSESSIONID) return null;
    return payload;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE = {
  name: SESSION_COOKIE_NAME,
  options: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 2, // 2시간 — 코디세이 쪽 세션 만료와 별개로, 우리 쿠키 자체의 상한
  },
};

function pad2(n) {
  return n < 10 ? "0" + n : "" + n;
}

export function formatHoursMinutes(totalSeconds) {
  const totalMinutes = Math.round(totalSeconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}시간 ${pad2(m)}분`;
}

export function todayDateStringKST() {
  // Vercel 서버는 UTC로 돌지만, 코디세이는 한국 서비스이므로 KST(UTC+9) 기준 "오늘"을 계산한다.
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`;
}

export function nowTimeStringKST() {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())}`;
}

/** detail_list 전체를 순회해 월간 합계를 계산한다 (API가 월 합계를 직접 주지 않음). */
export function computeMonthlyTotals(detailList) {
  let totalSystem = 0;
  let totalAdd = 0;
  for (const day of detailList) {
    totalSystem += day.system_seconds || 0;
    totalAdd += day.add_seconds || 0;
  }
  return { totalSystem, totalAdd, totalReflected: totalSystem + totalAdd };
}

export function findDay(detailList, dateStr) {
  return detailList.find((d) => d.date === dateStr) || null;
}
