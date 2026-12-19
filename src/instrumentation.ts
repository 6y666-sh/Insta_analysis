import type { Instrumentation } from "next";

/**
 * 서버가 켜질 때 한 번 실행돼요.
 * 1) 운영 서버에서는 console.error 를 운영 기록(VictoriaLogs)과 메일 알림으로 모아요.
 * 2) 자동 예약 발행 타이머를 켜서, 승인한 게시물이 예약 시각이 되면 앱이 알아서 올리게 해요.
 * - Vercel(서버리스)에서는 타이머를 켜지 않아요: 서버가 계속 떠 있지 않고, 자동화 기록 파일도 남지 않아서예요.
 * - AUTO_PUBLISH=false 로 끌 수 있어요. 실제 게시는 PUBLISH_ENABLED=true 일 때만 해요(아니면 연습 발행).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "production") {
    const { captureConsoleErrors } = await import("./lib/ops/log");
    captureConsoleErrors();
  }
  if (process.env.VERCEL) return;
  if ((process.env.AUTO_PUBLISH ?? "").trim().toLowerCase() === "false") return;
  const { startAutoPublishTicker } = await import("./lib/automation/scheduler");
  startAutoPublishTicker();
}

/** 화면·API 에서 잡지 못한 오류. 주소의 ? 뒤(로그인 code 등)는 기록하지 않아요 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("./lib/ops/log");
  logError("request_error", "처리하지 못한 오류", error, { method: request.method, route: context.routePath, path: request.path.split("?")[0], type: context.routeType });
};
