/**
 * 목업 모드: MOCK_MODE가 "false"가 아니면 켜집니다.
 * 실제 Meta·Supabase 키 없이도 모든 화면을 예시 데이터로 볼 수 있게 하기 위함입니다.
 */
export function isMockMode(): boolean {
  return process.env.MOCK_MODE !== "false";
}

export const MAX_COMPETITORS = 3;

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
