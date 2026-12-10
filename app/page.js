"use client";

import { useEffect, useState, useCallback } from "react";

const ERROR_MESSAGES = {
  auth: "로그인이 풀린 것 같습니다. 다시 로그인해 주세요.",
  network: "코디세이 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
  format: "응답 형식이 예상과 다릅니다.",
  rate_limited: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
};

const TARGET_HOURS_STORAGE_KEY = "cdy_target_hours";
const SAVED_LOGIN_KEY = "cdy_saved_login";
const THEME_KEY = "cdy_theme";
const DEFAULT_GOAL_HOURS = 80;
const TOAST_DURATION_MS = 2400;

function formatHoursMinutes(totalSeconds) {
  const safeSeconds = Math.max(0, totalSeconds);
  const totalMinutes = Math.floor(safeSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}시간 ${String(minutes).padStart(2, "0")}분`;
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function kstNow() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000);
}

function isWithinRecentMinutes(timeStr, now, minutes) {
  if (!timeStr) return false;
  const parts = timeStr.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return false;
  const [hh, mm, ss = 0] = parts;
  const eventMinutes = hh * 60 + mm + ss / 60;
  const nowMinutes = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
  return Math.abs(nowMinutes - eventMinutes) <= minutes;
}

function ChevronIcon({ direction }) {
  const d = direction === "left" ? "M15 19l-7-7 7-7" : "M9 5l7 7-7 7";
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
    </svg>
  );
}

function SessionRow({ index, s, now, isToday }) {
  const endLabel = s.exit_time || (s.is_ongoing ? "진행 중" : "--:--");
  const entryRecent = isToday && isWithinRecentMinutes(s.entry_time, now, 10);
  const exitRecent = isToday && isWithinRecentMinutes(s.exit_time, now, 10);
  const tags = [];
  if (s.is_add_time) tags.push({ text: "운영진 추가" });
  if (s.is_ongoing) tags.push({ text: "진행 중" });
  if (s.is_missing) {
    tags.push({ text: `기록 누락${s.missing_type ? ` (${s.missing_type})` : ""}`, warn: true });
  }
  return (
    <div className="session-row">
      <div className="session-row-left">
        <span className="session-index">{index + 1}</span>
        <div>
          <div className="session-time">
            <span className={entryRecent ? "blink" : undefined}>{s.entry_time || "--:--"}</span>
            <span className="arrow">→</span>
            <span className={exitRecent ? "blink" : undefined}>{endLabel}</span>
          </div>
          {tags.length > 0 && (
            <div className="session-tags">
              {tags.map((t, i) => (
                <span key={i} className={`session-tag${t.warn ? " warn" : ""}`}>
                  {t.text}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      {s.duration && <span className="session-duration">{s.duration}</span>}
    </div>
  );
}

export default function Home() {
  const [phase, setPhase] = useState("checking"); // checking | login | dashboard
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [targetHours, setTargetHours] = useState("");
  const [viewYear, setViewYear] = useState(null);
  const [viewMonth, setViewMonth] = useState(null);
  const [viewDay, setViewDay] = useState(null);
  const [todayInfo, setTodayInfo] = useState(null); // {year, month, day} of the real KST today
  const [rememberMe, setRememberMe] = useState(false);
  const [hasSavedLogin, setHasSavedLogin] = useState(false);
  const [visitStats, setVisitStats] = useState(null); // {today, total}
  const [isDark, setIsDark] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (phase !== "dashboard") return;
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    fetch("/api/visits")
      .then((res) => res.json())
      .then((json) => {
        if (json.success) setVisitStats({ today: json.today, total: json.total });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(TARGET_HOURS_STORAGE_KEY);
      if (saved) setTargetHours(saved);
    } catch {
      // localStorage를 쓸 수 없는 환경이면 그냥 목표 설정 없이 동작
    }
    try {
      const savedLogin = localStorage.getItem(SAVED_LOGIN_KEY);
      if (savedLogin) {
        const parsed = JSON.parse(savedLogin);
        if (parsed && typeof parsed.userId === "string") {
          setUserId(parsed.userId);
          setPassword(parsed.password || "");
          setRememberMe(true);
          setHasSavedLogin(true);
        }
      }
    } catch {
      // 저장된 로그인 정보를 읽을 수 없으면 그냥 빈 폼으로 둠
    }
    try {
      const dark = localStorage.getItem(THEME_KEY) === "dark";
      setIsDark(dark);
      document.documentElement.classList.toggle("dark", dark);
    } catch {
      // 무시
    }
  }, []);

  function pushToast(message, type = "info") {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, TOAST_DURATION_MS);
  }

  function toggleTheme() {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem(THEME_KEY, next ? "dark" : "light");
      } catch {
        // 무시
      }
      return next;
    });
  }

  function handleForgetSaved() {
    try {
      localStorage.removeItem(SAVED_LOGIN_KEY);
    } catch {
      // 무시
    }
    setHasSavedLogin(false);
    setRememberMe(false);
    setUserId("");
    setPassword("");
  }

  function persistTargetHours(value) {
    try {
      if (value) {
        localStorage.setItem(TARGET_HOURS_STORAGE_KEY, value);
      } else {
        localStorage.removeItem(TARGET_HOURS_STORAGE_KEY);
      }
    } catch {
      // 무시
    }
  }

  function handleTargetHoursChange(e) {
    const value = e.target.value;
    setTargetHours(value);
    persistTargetHours(value);
  }

  function adjustTarget(delta) {
    const current = parseFloat(targetHours);
    const base = !Number.isNaN(current) && current > 0 ? current : DEFAULT_GOAL_HOURS;
    const next = Math.min(400, Math.max(1, base + delta));
    const value = String(next);
    setTargetHours(value);
    persistTargetHours(value);
  }

  const checkStatus = useCallback(
    async (override) => {
      try {
        const forceToday = override === "today";
        const y = forceToday ? undefined : override?.year ?? viewYear;
        const m = forceToday ? undefined : override?.month ?? viewMonth;
        const d = forceToday ? undefined : override?.day ?? viewDay;
        const params = new URLSearchParams();
        if (y != null) params.set("year", y);
        if (m != null) params.set("month", m);
        if (d != null) params.set("day", d);
        const qs = params.toString();
        const res = await fetch(`/api/detail${qs ? `?${qs}` : ""}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (res.ok && json.success) {
          setData(json);
          setPhase("dashboard");
          setError(null);
          const respYear = Number(json.month.year);
          const respMonth = Number(json.month.month);
          const respDay = Number(json.today.date.split("-")[2]);
          setViewYear(respYear);
          setViewMonth(respMonth);
          setViewDay(respDay);
          if (json.today.isToday) {
            setTodayInfo({ year: respYear, month: respMonth, day: respDay });
          }
          return true;
        }
        if (json.reason === "auth") {
          setPhase("login");
          setError(null);
          return false;
        }
        setError(ERROR_MESSAGES[json.reason] || "알 수 없는 오류가 발생했습니다.");
        setPhase((prev) => (prev === "dashboard" ? "dashboard" : "login"));
        return false;
      } catch {
        setError(ERROR_MESSAGES.network);
        setPhase((prev) => (prev === "dashboard" ? "dashboard" : "login"));
        return false;
      }
    },
    [viewYear, viewMonth, viewDay],
  );

  useEffect(() => {
    checkStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDayPick(e) {
    const val = e.target.value; // "YYYY-MM-DD"
    if (!val || busy || viewYear == null) return;
    const [y, m, d] = val.split("-").map(Number);
    if (y === viewYear && m === viewMonth && d === viewDay) return;
    setBusy(true);
    await checkStatus({ year: y, month: m, day: d });
    setBusy(false);
  }

  async function handleMonthPick(e) {
    const val = e.target.value; // "YYYY-MM"
    if (!val || busy || viewYear == null) return;
    const [y, m] = val.split("-").map(Number);
    if (y === viewYear && m === viewMonth) return;
    const d = todayInfo && y === todayInfo.year && m === todayInfo.month ? todayInfo.day : 1;
    setBusy(true);
    await checkStatus({ year: y, month: m, day: d });
    setBusy(false);
  }

  async function shiftDay(delta) {
    if (busy || viewYear == null) return;
    const dim = daysInMonth(viewYear, viewMonth);
    const nextDay = viewDay + delta;
    if (nextDay < 1 || nextDay > dim) return;
    if (
      todayInfo &&
      delta > 0 &&
      viewYear === todayInfo.year &&
      viewMonth === todayInfo.month &&
      viewDay >= todayInfo.day
    ) {
      return;
    }
    setBusy(true);
    await checkStatus({ year: viewYear, month: viewMonth, day: nextDay });
    setBusy(false);
  }

  async function handleLogin(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, password }),
      });
      const json = await res.json();
      if (json.success) {
        try {
          if (rememberMe) {
            localStorage.setItem(
              SAVED_LOGIN_KEY,
              JSON.stringify({ userId, password }),
            );
            setHasSavedLogin(true);
          } else {
            localStorage.removeItem(SAVED_LOGIN_KEY);
            setHasSavedLogin(false);
          }
        } catch {
          // localStorage를 쓸 수 없는 환경이면 그냥 저장 없이 진행
        }
        if (!rememberMe) {
          setPassword("");
        }
        await checkStatus();
      } else {
        setError(json.message || "로그인에 실패했습니다.");
      }
    } catch {
      setError(ERROR_MESSAGES.network);
    } finally {
      setBusy(false);
    }
  }

  async function handleRefresh() {
    if (busy) return;
    setBusy(true);
    const ok = await checkStatus("today");
    setBusy(false);
    if (ok) pushToast("출퇴근 기록을 최신화했습니다.", "success");
  }

  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    try {
      await fetch("/api/logout", { method: "POST" });
    } catch {
      // 네트워크 오류여도 어차피 아래에서 로그인 화면으로 돌림
    }
    setData(null);
    setError(null);
    setPhase("login");
    setViewYear(null);
    setViewMonth(null);
    setViewDay(null);
    setTodayInfo(null);
    setBusy(false);
  }

  async function confirmLogout() {
    setLogoutModalOpen(false);
    await handleLogout();
    pushToast("안전하게 로그아웃되었습니다.", "info");
  }

  const monthDays = viewYear != null ? daysInMonth(viewYear, viewMonth) : 31;
  const isCurrentMonth =
    !!todayInfo && viewYear === todayInfo.year && viewMonth === todayInfo.month;
  const viewDateStr =
    viewYear != null ? `${viewYear}-${pad2(viewMonth)}-${pad2(viewDay)}` : "";
  const viewMonthStr = viewYear != null ? `${viewYear}-${pad2(viewMonth)}` : "";
  const dayMinStr = viewYear != null ? `${viewYear}-${pad2(viewMonth)}-01` : undefined;
  const dayMaxStr =
    viewYear != null
      ? isCurrentMonth
        ? `${todayInfo.year}-${pad2(todayInfo.month)}-${pad2(todayInfo.day)}`
        : `${viewYear}-${pad2(viewMonth)}-${pad2(monthDays)}`
      : undefined;
  const monthMaxStr = todayInfo ? `${todayInfo.year}-${pad2(todayInfo.month)}` : undefined;

  const prevDayDisabled = busy || viewDay == null || viewDay <= 1;
  const nextDayBlocked =
    !!todayInfo &&
    viewYear === todayInfo.year &&
    viewMonth === todayInfo.month &&
    viewDay >= todayInfo.day;
  const nextDayDisabled = busy || viewDay == null || nextDayBlocked;

  const targetNum = parseFloat(targetHours);
  const hasTarget = !!data && !Number.isNaN(targetNum) && targetNum > 0;
  const targetSeconds = hasTarget ? targetNum * 3600 : 0;
  const monthReflectedSeconds = data ? data.month.totalReflectedSeconds : 0;
  const remainingSeconds = hasTarget ? targetSeconds - monthReflectedSeconds : 0;
  const goalReached = hasTarget && remainingSeconds <= 0;
  const overSeconds = goalReached ? Math.abs(remainingSeconds) : 0;
  const rawPercent = hasTarget ? (monthReflectedSeconds / targetSeconds) * 100 : 0;
  const progressPercent = Math.min(100, Math.max(0, rawPercent));

  const showBottomBar = phase === "dashboard" && !!data;

  return (
    <div className={`wrap${showBottomBar ? " has-bottom-bar" : ""}`}>
      <header className="app-header">
        <div className="app-header-left">
          <div className="app-icon-badge">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" />
            </svg>
          </div>
          <div>
            <div className="app-title-row">
              <h1>코디세이 출퇴근 확인</h1>
              {phase === "dashboard" && (
                <span className="status-pill status-pill-success">
                  <span className="status-dot" />
                  연동됨
                </span>
              )}
            </div>
            <p className="app-subtitle">오늘 및 월간 출퇴근 기록 대시보드</p>
          </div>
        </div>
        <div className="app-header-actions">
          <button
            type="button"
            className="icon-btn"
            title="보안 및 개인정보 안내"
            onClick={() => setBannerOpen((v) => !v)}
            aria-label="보안 안내 보기"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-btn"
            title="테마 전환"
            onClick={toggleTheme}
            aria-label="다크 모드 전환"
          >
            {isDark ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {bannerOpen && (
        <div className="security-banner">
          <div className="security-banner-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <p>
            본인 계정으로 오늘/이번 달 출퇴근 기록을 확인합니다. 비밀번호는 서버에 저장되지
            않으며, &quot;저장&quot; 체크 시에만 이 브라우저에 저장됩니다.
          </p>
          <button
            type="button"
            className="icon-btn-sm"
            onClick={() => setBannerOpen(false)}
            aria-label="안내 닫기"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      <main className="main-content">
        {phase === "checking" && <div className="card center muted">확인 중…</div>}

        {phase === "login" && (
          <form className="card" onSubmit={handleLogin}>
            {error && <div className="error-box">{error}</div>}
            <div className="field">
              <label htmlFor="userId">이메일</label>
              <input
                id="userId"
                name="username"
                type="email"
                autoComplete="username"
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="이메일을 입력하세요."
              />
            </div>
            <div className="field">
              <label htmlFor="password">비밀번호</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호를 입력하세요."
              />
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              이메일/비밀번호 저장
            </label>
            <p className="muted" style={{ marginTop: -8, marginBottom: 14 }}>
              체크 시 이 브라우저에만 저장됩니다 (암호화되지 않음).
            </p>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "로그인 중..." : "로그인"}
            </button>
            {hasSavedLogin && (
              <button
                type="button"
                className="link-btn"
                onClick={handleForgetSaved}
                style={{ display: "block", width: "100%", textAlign: "center", marginTop: 6 }}
              >
                저장된 로그인 정보 삭제
              </button>
            )}
          </form>
        )}

        {phase === "login" && visitStats != null && (
          <p className="visit-counter">
            오늘 방문자 {visitStats.today.toLocaleString()}
            <span className="visit-counter-sep">·</span>
            누적 방문자 {visitStats.total.toLocaleString()}
          </p>
        )}

        {phase === "login" && (
          <a
            href="https://github.com/okman82/Attendance-Management"
            target="_blank"
            rel="noopener noreferrer"
            className="credit-line"
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
              <path fillRule="evenodd" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
            </svg>
            만든 사람 GN루키마리너_옥경만 (okman82)
          </a>
        )}

        {phase === "login" && (
          <p className="compat-notice">
            본 서비스는 코디세이 웹사이트의 API 응답 구조를 비공식적으로 파싱합니다. 코디세이
            측의 프런트엔드/백엔드 스펙(요청·응답 포맷)이 변경되면 파싱 로직과 호환되지 않아
            정상 동작하지 않을 수 있습니다.
          </p>
        )}

        {phase === "dashboard" && data && (
          <>
            {error && <div className="error-box">{error}</div>}

            {/* 일별 출퇴근 기록 카드 */}
            <section className="card">
              <div className="card-header">
                <div className="card-header-title">
                  <h2>출퇴근 기록</h2>
                  {data.today.isToday && <span className="badge badge-blue">오늘</span>}
                </div>
                <div className="pill-nav">
                  <button
                    type="button"
                    className="pill-nav-arrow"
                    onClick={() => shiftDay(-1)}
                    disabled={prevDayDisabled}
                    aria-label="이전 날짜"
                  >
                    <ChevronIcon direction="left" />
                  </button>
                  <div className="pill-date">
                    <span>{viewDateStr}</span>
                    <CalendarIcon />
                    <input
                      type="date"
                      value={viewDateStr}
                      min={dayMinStr}
                      max={dayMaxStr}
                      onChange={handleDayPick}
                      disabled={busy}
                      aria-label="날짜 선택"
                    />
                  </div>
                  <button
                    type="button"
                    className="pill-nav-arrow"
                    onClick={() => shiftDay(1)}
                    disabled={nextDayDisabled}
                    aria-label="다음 날짜"
                  >
                    <ChevronIcon direction="right" />
                  </button>
                </div>
              </div>

              <div className="daily-metric-row">
                <div>
                  <p className="metric-label">일일 반영시간</p>
                  <div className="metric-big blue">{data.today.reflectedLabel}</div>
                </div>
                <div
                  className={`status-pill ${
                    data.today.sessions.length ? "status-pill-success" : "status-pill-neutral"
                  }`}
                >
                  <span className="status-dot" />
                  <span>
                    {data.today.sessions.length ? `출입 ${data.today.sessions.length}건` : "기록 없음"}
                  </span>
                </div>
              </div>

              <div className="daily-logs">
                {data.today.sessions.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-state-icon">
                      <CalendarIcon />
                    </div>
                    <p>해당 날짜에 기록이 없습니다.</p>
                  </div>
                ) : (
                  data.today.sessions.map((s, i) => (
                    <SessionRow key={i} index={i} s={s} now={kstNow()} isToday={data.today.isToday} />
                  ))
                )}
              </div>
            </section>

            {/* 월간 요약 카드 */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h2>
                    {data.month.year}년 {data.month.month}월 요약
                  </h2>
                  <p className="card-subtitle">누적 반영시간 및 월간 목표 현황</p>
                </div>
                <div className="pill-date">
                  <span>
                    {data.month.year}년 {data.month.month}월
                  </span>
                  <CalendarIcon />
                  <input
                    type="month"
                    value={viewMonthStr}
                    max={monthMaxStr}
                    onChange={handleMonthPick}
                    disabled={busy}
                    aria-label="월 선택"
                  />
                </div>
              </div>

              <div className="monthly-hero">
                <p className="metric-label">총 반영시간</p>
                <div className="monthly-hero-row">
                  <div className="metric-big blue">{data.month.totalReflectedLabel}</div>
                  {hasTarget && <span className="badge badge-blue">{rawPercent.toFixed(1)}% 달성</span>}
                </div>
              </div>

              <div className="stat-grid">
                <div className="stat-tile">
                  <div className="stat-tile-label">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
                    </svg>
                    총 출입시간
                  </div>
                  <div className="stat-tile-value">{data.month.totalSystemLabel}</div>
                </div>
                <div className="stat-tile">
                  <div className="stat-tile-label">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    총 운영진 추가시간
                  </div>
                  <div className="stat-tile-value">{data.month.totalAddLabel}</div>
                </div>
              </div>

              <div className="goal-box">
                <div className="goal-box-header">
                  <div>
                    <label htmlFor="targetHours">월 목표 누적 반영시간</label>
                    <span className="goal-requirement">
                      {hasTarget ? `목표: ${targetNum}시간 이상` : "목표를 설정해보세요"}
                    </span>
                  </div>
                  <div className="stepper">
                    <button
                      type="button"
                      onClick={() => adjustTarget(-5)}
                      aria-label="목표 시간 5시간 감소"
                    >
                      −
                    </button>
                    <div className="stepper-input">
                      <input
                        id="targetHours"
                        type="number"
                        min="1"
                        max="400"
                        inputMode="decimal"
                        value={targetHours}
                        onChange={handleTargetHoursChange}
                        placeholder="80"
                      />
                      <span>시간</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => adjustTarget(5)}
                      aria-label="목표 시간 5시간 증가"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="progress-track">
                  <div
                    className={`progress-bar${goalReached ? " reached" : ""}`}
                    style={{ width: `${hasTarget ? progressPercent : 0}%` }}
                  />
                </div>

                <div className={`goal-remaining-box${goalReached ? " reached" : ""}`}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>
                    {!hasTarget
                      ? "목표 시간을 입력하면 남은 시간이 표시됩니다."
                      : goalReached
                      ? `목표 달성 완료! (+${formatHoursMinutes(overSeconds)} 초과)`
                      : `목표까지 ${formatHoursMinutes(remainingSeconds)} 남음`}
                  </span>
                </div>
              </div>

              <div className="card-footer-row">
                <span className="live-indicator">
                  <span className="pulse-dot" />
                  실시간 조회 기준
                </span>
                <span>
                  마지막 조회: <strong>{data.lastChecked}</strong>
                </span>
              </div>
            </section>
          </>
        )}
      </main>

      {showBottomBar && (
        <div className="bottom-bar">
          <div className="bottom-bar-inner">
            <button className="btn btn-primary" onClick={handleRefresh} disabled={busy}>
              <svg
                className={busy ? "spin" : ""}
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
              {busy ? "조회 중..." : "새로고침"}
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => setLogoutModalOpen(true)}
              disabled={busy}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
              </svg>
              로그아웃
            </button>
          </div>
        </div>
      )}

      {logoutModalOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLogoutModalOpen(false);
          }}
        >
          <div className="modal-box">
            <div className="modal-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
              </svg>
            </div>
            <h3>로그아웃 하시겠습니까?</h3>
            <p>현재 세션이 종료되며, 출퇴근 기록을 다시 확인하려면 재로그인이 필요합니다.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setLogoutModalOpen(false)}>
                취소
              </button>
              <button className="btn btn-danger" onClick={confirmLogout}>
                로그아웃
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <span className="toast-dot" />
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
