"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PILOT_ART, TUTORIAL_DONE_KEY } from "@/lib/pilotArt";
import { PilotScreen } from "./PilotScreen";

type Slide = { text: string; scene: ReactNode };

const SLIDES: Slide[] = [
  { text: "인스타 관리…\n너무 힘들지 않나요? 😢", scene: <WalkScene /> },
  { text: "콘텐츠 계획, 업로드,\n성과 확인까지…\n정신이 없어요! 💦", scene: <FallScene /> },
  { text: "그런데…!\n인스타 파일럿과 함께라면\n더 멀리, 더 쉽게 갈 수 있어요! ✨", scene: <FindPlaneScene /> },
  { text: "인스타 파일럿과\n지금 바로 출발해요! ✈️", scene: <TakeOffScene /> },
];

/**
 * 첫 시작 화면(정지 그림) → 튜토리얼 4장 → 플랜 선택(로그인 전) 또는 홈(로그인 뒤).
 * 튜토리얼은 처음 한 번만 보여 주고, replay 면 다시 보여 줘요.
 */
export function WelcomeFlow({ loggedIn, replay, error }: { loggedIn: boolean; replay: boolean; error?: string }) {
  const router = useRouter();
  const [step, setStep] = useState(-1); // -1: 첫 화면, 0~3: 튜토리얼
  const touchX = useRef<number | null>(null);

  // 로그인하다 실패하고 돌아왔으면 바로 로그인 화면에서 이유를 보여 줘요
  useEffect(() => {
    if (error) router.replace(`/start/login?error=${encodeURIComponent(error)}`);
  }, [error, router]);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(TUTORIAL_DONE_KEY, "1");
    } catch {}
    router.push(loggedIn ? "/" : "/start/plan");
  }, [loggedIn, router]);

  const leaveSplash = useCallback(() => {
    let done = false;
    try {
      done = localStorage.getItem(TUTORIAL_DONE_KEY) === "1";
    } catch {}
    if (done && !replay) router.push(loggedIn ? "/" : "/start/login");
    else setStep(0);
  }, [loggedIn, replay, router]);

  const next = useCallback(() => (step >= SLIDES.length - 1 ? finish() : setStep((s) => s + 1)), [step, finish]);
  const prev = useCallback(() => setStep((s) => Math.max(0, s - 1)), []);

  // 첫 화면은 잠깐 보여 주고 넘어가요 (누르면 바로 넘어가요)
  useEffect(() => {
    if (step !== -1 || error) return;
    const t = setTimeout(leaveSplash, 1800);
    return () => clearTimeout(t);
  }, [step, leaveSplash, error]);

  // 컴퓨터에서는 화살표 키로 넘겨요
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (step < 0) return;
      if (e.key === "ArrowRight" || e.key === "Enter") next();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, next, prev, finish]);

  if (step === -1) {
    return (
      <PilotScreen>
        <button type="button" onClick={leaveSplash} className="pl-splash-in flex flex-1 flex-col items-center justify-center gap-6 px-8" aria-label="시작하기">
          <img src={PILOT_ART.fly.src} alt="비행기를 탄 병아리" className="w-[86%] max-w-[340px]" />
          <img src={PILOT_ART.logo.src} alt="인스타 파일럿" className="w-[80%] max-w-[320px]" />
        </button>
      </PilotScreen>
    );
  }

  const slide = SLIDES[step];
  const last = step === SLIDES.length - 1;
  return (
    <PilotScreen>
      <div
        className="flex flex-1 flex-col px-6 pb-8 pt-4"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (dx < -50) next();
          if (dx > 50) prev();
        }}
      >
        <div className="flex h-9 justify-end">
          {!last && (
            <button type="button" onClick={finish} className="rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-medium text-neutral-600 shadow-sm">
              건너뛰기
            </button>
          )}
        </div>

        <div key={step} className="pl-enter flex flex-1 flex-col">
          <div className="relative min-h-[260px] flex-1">{slide.scene}</div>
          <p className="pl-text pl-round mt-4 min-h-[96px] whitespace-pre-line text-center text-[22px] leading-relaxed text-neutral-800">{slide.text}</p>
        </div>

        {last ? (
          <button
            type="button"
            onClick={finish}
            className="pl-text pl-round mt-6 w-full rounded-2xl bg-linear-to-r from-ig-orange via-ig-pink to-ig-purple py-4 text-lg text-white shadow-lg shadow-brand-500/25"
          >
            시작하기
          </button>
        ) : (
          <div className="mt-6 flex items-center justify-between">
            <div className="flex gap-1.5" aria-label={`${step + 1} / ${SLIDES.length}`}>
              {SLIDES.map((_, i) => (
                <span key={i} className={`h-2 rounded-full transition-all ${i === step ? "w-6 bg-brand-600" : "w-2 bg-neutral-300"}`} />
              ))}
            </div>
            <button
              type="button"
              onClick={next}
              aria-label="다음"
              className="grid h-12 w-12 place-items-center rounded-full bg-linear-to-br from-ig-pink to-ig-purple text-xl text-white shadow-md"
            >
              ›
            </button>
          </div>
        )}
      </div>
    </PilotScreen>
  );
}

function WalkScene() {
  return (
    <div className="pl-stage">
      <div className="pl-ground" />
      <div className="pl-on-ground pl-walker pl-walk-move">
        <div className="pl-walk-sprite" style={{ backgroundImage: `url(${PILOT_ART.walk.src})` }} role="img" aria-label="힘들게 걷는 병아리" />
        <img src={PILOT_ART.dizzy.src} alt="" className="pl-dizzy-after" />
      </div>
    </div>
  );
}

function FallScene() {
  return (
    <div className="pl-stage">
      <div className="pl-ground" />
      <img src={PILOT_ART.dizzy.src} alt="" className="pl-on-ground pl-totter" />
      <img src={PILOT_ART.fallen.src} alt="털썩 쓰러진 병아리" className="pl-on-ground pl-fallen" />
    </div>
  );
}

function FindPlaneScene() {
  return (
    <div className="pl-stage">
      <div className="pl-ground" />
      <img src={PILOT_ART.notice.src} alt="비행기를 발견한 병아리" className="pl-on-ground pl-notice" />
      <img src={PILOT_ART.plane.src} alt="반짝이는 비행기" className="pl-on-ground pl-plane" />
    </div>
  );
}

function TakeOffScene() {
  return (
    <div className="pl-stage">
      <div className="pl-flyer">
        <img src={PILOT_ART.trail.src} alt="" className="pl-trail" />
        <img src={PILOT_ART.fly.src} alt="비행기를 타고 손 흔드는 병아리" className="pl-fly" />
      </div>
    </div>
  );
}
