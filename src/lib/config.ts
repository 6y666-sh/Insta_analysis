/**
 * 목업 모드: MOCK_MODE가 "false"가 아니면 켜집니다.
 * 실제 Meta·Supabase 키 없이도 모든 화면을 예시 데이터로 볼 수 있게 하기 위함입니다.
 */
export function isMockMode(): boolean {
  return process.env.MOCK_MODE !== "false";
}

/** 분석할 계정 최대 개수 (매일 1번 수집, Business Discovery 호출 수 = 계정 수) */
export const MAX_COMPETITORS = 10;
/** 처음 등록할 때 가져오는 최근 게시물 수 (매일 수집은 30개) */
export const FIRST_FETCH_POSTS = 100;

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`환경 변수 ${name}이(가) 설정되지 않았습니다.`);
  return value;
}

export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function graphVersion(): string {
  return process.env.META_GRAPH_VERSION ?? "v26.0";
}
