import "./globals.css";

export const metadata = {
  title: "코디세이 출퇴근 확인",
  description: "코디세이 로그인 후 오늘/이번 달 출퇴근 기록을 실시간으로 확인합니다.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
