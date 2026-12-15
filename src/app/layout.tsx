import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { BottomNav } from "@/components/BottomNav";
import { isMockMode } from "@/lib/config";

export const metadata: Metadata = {
  title: "인스타파일럿 (InstaPilot)",
  description: "인스타파일럿: 경쟁·인기 가게 인스타를 분석하고, 게시물 기획부터 예약 발행까지 자동으로 해 주는 가게 사장님용 앱.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        {isMockMode() && (
          <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
            예시 데이터로 보는 체험 모드예요. 실제 인스타 데이터가 아닙니다.
          </div>
        )}
        <main className="mx-auto max-w-md px-4 pb-28 pt-5">{children}</main>
        <footer className="mx-auto max-w-md px-4 pb-24 text-center text-[11px] text-neutral-400">
          공식 Instagram API로 공개 지표만 사용합니다 · <Link href="/privacy">개인정보처리방침</Link> ·{" "}
          <Link href="/data-deletion">데이터 삭제</Link> · <Link href="/terms">이용약관</Link> · <Link href="/refund">환불 정책</Link>
        </footer>
        <BottomNav />
      </body>
    </html>
  );
}
