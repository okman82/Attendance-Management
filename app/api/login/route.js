import { NextResponse } from "next/server";
import {
  AUTH_BASE,
  parseSetCookies,
  buildCookieHeader,
  encodeSession,
  SESSION_COOKIE,
} from "@/lib/codyssey";

export const runtime = "nodejs";

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "잘못된 요청입니다." },
      { status: 400 },
    );
  }

  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!userId || !password) {
    return NextResponse.json(
      { success: false, message: "아이디와 비밀번호를 입력해 주세요." },
      { status: 400 },
    );
  }

  // 1) 초기 요청으로 XSRF-TOKEN(+세션) 쿠키를 발급받는다.
  let initCookies;
  try {
    const initRes = await fetch(AUTH_BASE + "/", {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    initCookies = parseSetCookies(initRes.headers);
  } catch {
    return NextResponse.json(
      { success: false, message: "코디세이 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요." },
      { status: 502 },
    );
  }

  const xsrfToken = initCookies["XSRF-TOKEN"];
  if (!xsrfToken) {
    return NextResponse.json(
      { success: false, message: "코디세이 서버 응답 형식이 예상과 다릅니다." },
      { status: 502 },
    );
  }

  // 2) 실제 로그인 요청. 리다이렉트를 자동으로 따라가지 않고, Location 헤더 유무로 성공 여부를 판단한다.
  // 참고: 실제 로그인 페이지는 사용자가 "다른 지역이신가요?"로 지역을 명시적으로
  // 바꾼 경우에만 aliasNm을 함께 보낸다. 기본값으로는 보내지 않아도 계정에 등록된
  // 지역으로 정상 로그인됨을 확인했다(계정이 gyeongnam이어도 기본 화면에서 로그인 성공).
  const formBody = new URLSearchParams({
    userId,
    password,
  }).toString();

  let loginRes;
  try {
    loginRes = await fetch(AUTH_BASE + "/authenticate", {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Requested-With": "XMLHttpRequest",
        "X-XSRF-TOKEN": xsrfToken,
        Cookie: buildCookieHeader(initCookies),
        "User-Agent": "Mozilla/5.0",
      },
      body: formBody,
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "로그인 요청 중 네트워크 오류가 발생했습니다." },
      { status: 502 },
    );
  }

  const loginCookies = parseSetCookies(loginRes.headers);
  const merged = { ...initCookies, ...loginCookies };
  const location = loginRes.headers.get("location");
  // 실제 로그인 페이지도 상태 코드가 아니라 Location 헤더 존재 여부로만 성공을 판단한다
  // (성공 시 200 + Location 헤더 + {success:true,...} 본문으로 응답하는 것을 확인함).
  const isLoginSuccess = !!location;

  if (isLoginSuccess && merged.JSESSIONID) {
    const res = NextResponse.json({ success: true });
    res.cookies.set(
      SESSION_COOKIE.name,
      encodeSession(merged),
      SESSION_COOKIE.options,
    );
    return res;
  }

  // 실패: 응답 본문에서 메시지를 추출해 본다 (JSON이면 message 필드, 아니면 기본 문구).
  let message = "로그인에 실패했습니다. 아이디/비밀번호를 확인해 주세요.";
  try {
    const data = await loginRes.json();
    if (data && typeof data.message === "string" && data.message.trim()) {
      message = data.message;
    }
  } catch {
    // 본문이 JSON이 아니면 기본 메시지 사용
  }

  if (loginRes.status === 429) {
    message = "로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.";
  }

  return NextResponse.json({ success: false, message }, { status: 401 });
}
