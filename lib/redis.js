import { Redis } from "@upstash/redis";

// Vercel의 Redis(Upstash) 마켓플레이스 통합을 연결하면 아래 중 하나의 이름으로
// 환경 변수가 자동으로 주입된다. 로컬 개발 환경 등 아직 연결하지 않은 경우에는
// redis가 null이 되므로, 사용하는 쪽에서 null 체크를 해야 한다.
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const redis = url && token ? new Redis({ url, token }) : null;
