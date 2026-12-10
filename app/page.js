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

function formatHoursMinutes(totalSeconds) {
  const totalMinutes = Math.floor(totalSeconds / 60);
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

function SessionRow({ s }) {
  const left = `${s.entry_time || "--:--"} ~ ${
    s.exit_time || (s.is_ongoing ? "진행 중" : "--:--")
  }`;
  return (
    <div className="session-row">
      <span>
        {left}
        {s.is_add_time && <span className="session-tag">운영진 추가</span>}
        {s.is_ongoing && <span className="session-tag">진행 중</span>}
        {s.is_missing && (
          <span className="session-tag warn">
            기록 누락{s.missing_type ? ` (${s.missing_type})` : ""}
          </span>
        )}
      </span>
      <span>{s.duration || ""}</span>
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
  const [visitCount, setVisitCount] = useState(null);

  useEffect(() => {
    fetch("/api/visits")
      .then((res) => res.json())
      .then((json) => {
        if (json.success) setVisitCount(json.count);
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
  }, []);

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

  function handleTargetHoursChange(e) {
    const value = e.target.value;
    setTargetHours(value);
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

  const checkStatus = useCallback(
    async (override) => {
      try {
        const y = override?.year ?? viewYear;
        const m = override?.month ?? viewMonth;
        const d = override?.day ?? viewDay;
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
          return;
        }
        if (json.reason === "auth") {
          setPhase("login");
          setError(null);
          return;
        }
        setError(ERROR_MESSAGES[json.reason] || "알 수 없는 오류가 발생했습니다.");
        setPhase((prev) => (prev === "dashboard" ? "dashboard" : "login"));
      } catch {
        setError(ERROR_MESSAGES.network);
        setPhase((prev) => (prev === "dashboard" ? "dashboard" : "login"));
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
    await checkStatus();
    setBusy(false);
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

  return (
    <div className="wrap">
      <h1>코디세이 출퇴근 확인</h1>
      <p className="subtitle">
        본인 계정으로 로그인하면 오늘/이번 달 출퇴근 기록을 바로 확인할 수 있습니다.
        비밀번호는 서버에 저장되지 않으며, 로그인 요청 전달에만 사용됩니다.
      </p>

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

      {phase === "dashboard" && data && (
        <>
          {error && <div className="error-box">{error}</div>}

          <div className="card">
            <div className="top-row">
              <div className="section-title">
                출퇴근 기록{data.today.isToday ? " · 오늘" : ""}
              </div>
              <input
                type="date"
                className="date-picker"
                value={viewDateStr}
                min={dayMinStr}
                max={dayMaxStr}
                onChange={handleDayPick}
                disabled={busy}
              />
            </div>
            {data.today.sessions.length === 0 ? (
              <p className="muted">해당 날짜에 기록이 없습니다.</p>
            ) : (
              data.today.sessions.map((s, i) => <SessionRow key={i} s={s} />)
            )}
            <p className="stat-label">반영시간</p>
            <div className="big-number">{data.today.reflectedLabel}</div>
          </div>

          <div className="card">
            <div className="top-row">
              <div className="section-title">
                {data.month.year}년 {data.month.month}월 요약
              </div>
              <input
                type="month"
                className="date-picker"
                value={viewMonthStr}
                max={monthMaxStr}
                onChange={handleMonthPick}
                disabled={busy}
              />
            </div>
            <p className="stat-label">총 반영시간</p>
            <div className="big-number">{data.month.totalReflectedLabel}</div>
            <div className="stat-row">
              <span>총 출입시간</span>
              <strong>{data.month.totalSystemLabel}</strong>
            </div>
            <div className="stat-row">
              <span>총 운영진 추가시간</span>
              <strong>{data.month.totalAddLabel}</strong>
            </div>

            <div className="goal-box">
              <div className="field-inline">
                <label htmlFor="targetHours">월 목표 누적 반영시간</label>
                <input
                  id="targetHours"
                  type="number"
                  min="0"
                  step="0.5"
                  inputMode="decimal"
                  value={targetHours}
                  onChange={handleTargetHoursChange}
                  placeholder="예: 80"
                />
              </div>
              {targetHours !== "" &&
                !Number.isNaN(parseFloat(targetHours)) &&
                parseFloat(targetHours) > 0 &&
                (() => {
                  const targetNum = parseFloat(targetHours);
                  const targetSeconds = targetNum * 3600;
                  const remainingSeconds = targetSeconds - data.month.totalReflectedSeconds;
                  const reached = remainingSeconds <= 0;
                  return (
                    <>
                      <div className="stat-row">
                        <span>목표</span>
                        <strong>{targetNum}시간 이상</strong>
                      </div>
                      <div className={`goal-remaining${reached ? " reached" : ""}`}>
                        {reached
                          ? "목표 달성 완료!"
                          : `목표까지 ${formatHoursMinutes(remainingSeconds)} 남음`}
                      </div>
                    </>
                  );
                })()}
            </div>

            <p className="muted" style={{ textAlign: "right", marginTop: 10 }}>
              마지막 조회: {data.lastChecked}
            </p>
          </div>

          <div className="btn-row">
            <button className="btn btn-primary" onClick={handleRefresh} disabled={busy}>
              {busy ? "조회 중..." : "새로고침"}
            </button>
            <button className="btn btn-secondary" onClick={handleLogout} disabled={busy}>
              로그아웃
            </button>
          </div>
        </>
      )}

      {visitCount != null && (
        <p className="visit-counter">누적 방문자 {visitCount.toLocaleString()}명</p>
      )}
    </div>
  );
}
