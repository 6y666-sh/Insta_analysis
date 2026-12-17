/** 로그인 뒤 돌아갈 주소는 우리 사이트 안의 경로만 받아요 (다른 사이트로 보내는 것 막기) */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}
