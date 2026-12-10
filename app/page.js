"use client";

import { useEffect, useState, useCallback } from "react";

const ERROR_MESSAGES = {
  auth: "로그인이 풀린 것 같습니다. 다시 로그인해 주세요.",
  network: "코디세이 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
  format: "응답 형식이 예상과 다릅니다.",
  rate_limited: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
};

const TARGET_HOURS_STORAGE_KEY = "cdy_target_hours";

function formatHoursMinutes(totalSeconds) {
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}시간 ${String(minutes).padStart(2, "0")}분`;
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

  useEffect(() => {
    try {
      const saved = localStorage.getItem(TARGET_HOURS_STORAGE_KEY);
      if (saved) setTargetHours(saved);
    } catch {
      // localStorage를 쓸 수 없는 환경이면 그냥 목표 설정 없이 동작
    }
  }, []);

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

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/detail", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.success) {
        setData(json);
        setPhase("dashboard");
        setError(null);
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
  }, []);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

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
        setPassword("");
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
    setBusy(false);
  }

  return (
    <div className="wrap">
      <h1>코디세이 출퇴근 확인</h1>
      <p className="subtitle">
        본인 계정으로 로그인하면 오늘/이번 달 출퇴근 기록을 바로 확인할 수 있습니다.
        비밀번호는 저장하지 않고, 로그인 요청 전달에만 사용됩니다.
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
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "로그인 중..." : "로그인"}
          </button>
        </form>
      )}

      {phase === "dashboard" && data && (
        <>
          {error && <div className="error-box">{error}</div>}

          <div className="card">
            <div className="section-title">오늘 ({data.today.date})</div>
            {data.today.sessions.length === 0 ? (
              <p className="muted">오늘 기록이 아직 없습니다.</p>
            ) : (
              data.today.sessions.map((s, i) => <SessionRow key={i} s={s} />)
            )}
            <div className="stat-row">
              <span>오늘 반영시간</span>
              <strong>{data.today.reflectedLabel}</strong>
            </div>
          </div>

          <div className="card">
            <div className="section-title">
              이번 달 요약 ({data.month.year}년 {data.month.month}월)
            </div>
            <div className="big-number">{data.month.totalReflectedLabel}</div>
            <div className="stat-row">
              <span>총 반영시간</span>
              <strong>{data.month.totalReflectedLabel}</strong>
            </div>
            <div className="stat-row">
              <span>총 출입시간</span>
              <strong>{data.month.totalSystemLabel}</strong>
            </div>
            <div className="stat-row">
              <span>총 운영진 추가시간</span>
              <strong>{data.month.totalAddLabel}</strong>
            </div>

            <div className="field" style={{ marginTop: 12, marginBottom: 0 }}>
              <label htmlFor="targetHours">월 목표 누적 출입시간</label>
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
                const remainingSeconds = targetSeconds - data.month.totalSystemSeconds;
                const reached = remainingSeconds <= 0;
                return (
                  <>
                    <div className="stat-row">
                      <span>목표 누적 출입시간</span>
                      <strong>{targetNum}시간 이상</strong>
                    </div>
                    <div className="stat-row">
                      <span>목표까지 남은 시간</span>
                      <strong>
                        {reached ? "달성 완료" : formatHoursMinutes(remainingSeconds)}
                      </strong>
                    </div>
                  </>
                );
              })()}

            <p className="muted" style={{ textAlign: "right", marginTop: 8 }}>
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
    </div>
  );
}
