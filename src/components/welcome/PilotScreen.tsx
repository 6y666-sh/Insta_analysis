import type { ReactNode } from "react";
import "./pilot.css";
import { roundFont } from "@/lib/fonts";

/**
 * 시작 화면·튜토리얼·플랜·로그인처럼 아래 메뉴 없이 화면 전체를 쓰는 틀.
 * 휴대폰은 화면 가득, 컴퓨터는 가운데 큰 카드로 보여요.
 */
export function PilotScreen({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`pl-sky ${roundFont.variable} fixed inset-0 z-40 overflow-y-auto`}>
      <Clouds />
      <div
        className={`relative mx-auto flex min-h-full w-full max-w-md flex-col md:my-8 md:min-h-0 md:h-[min(840px,calc(100vh-4rem))] md:overflow-y-auto md:rounded-[32px] md:border md:border-white md:bg-white/50 md:shadow-xl md:backdrop-blur ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

function Clouds() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="pl-cloud" style={{ top: "9%", width: 110, animationDuration: "38s" }} />
      <span className="pl-cloud" style={{ top: "24%", width: 80, animationDuration: "30s", animationDelay: "-12s" }} />
      <span className="pl-cloud" style={{ top: "68%", width: 120, animationDuration: "44s", animationDelay: "-25s" }} />
    </div>
  );
}
