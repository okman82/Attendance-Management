// 이 앱은 실시간 출퇴근 데이터를 다루므로, 오래된 응답을 캐시해 보여주면 오히려
// 잘못된 정보를 보여줄 위험이 있다. 그래서 이 서비스 워커는 아무것도 캐싱하지 않고,
// "설치 가능한 PWA" 요건(서비스 워커 등록)만 충족시키는 역할만 한다.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
