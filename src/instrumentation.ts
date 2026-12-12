/**
 * 로컬 서버(npm run dev / npm start)에서 예약 발행을 자동으로 돌려요.
 * 몇 분마다 이 서버의 /api/cron/publish 를 불러, 예약 시각이 지난 승인 카드를 올려요.
 * - Vercel에서는 끄고(그쪽은 Cron 설정으로), CRON_SECRET이 없어도 꺼요
 * - PUBLISH_TICK_MINUTES (기본 5, 0이면 끔)
 * - 실제 게시 여부는 여전히 PUBLISH_ENABLED=true 일 때만 (아니면 연습 기록만)
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  const minutes = Number(process.env.PUBLISH_TICK_MINUTES ?? "5");
  const secret = process.env.CRON_SECRET;
  if (!(minutes > 0) || !secret) return;
  const g = globalThis as { __publishTick?: ReturnType<typeof setInterval> };
  if (g.__publishTick) return;
  const url = `http://localhost:${process.env.PORT || "3000"}/api/cron/publish`;
  const tick = async () => {
    try {
      const res = await fetch(url, { headers: { authorization: `Bearer ${secret}` } });
      const body = (await res.json()) as { published?: number; stopped?: boolean };
      if (body.published) console.log(`[예약 발행] ${body.published}개 처리`);
      if (body.stopped) console.warn("[예약 발행] 멈춤 상태예요. /automation 에서 원인을 확인해 주세요.");
    } catch {
      // 서버가 아직 준비 중이면 다음 차례에 다시
    }
  };
  g.__publishTick = setInterval(tick, minutes * 60000);
  setTimeout(tick, 20000);
}
