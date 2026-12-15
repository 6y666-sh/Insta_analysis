import Link from "next/link";

/** 요금제 한도·잠긴 기능 안내 + 요금제 화면 링크 */
export function UpgradeNotice({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm">
      <div className="font-semibold text-brand-800">🔒 {title}</div>
      {desc && <p className="mt-1 text-xs text-brand-700">{desc}</p>}
      <Link href="/pricing" className="mt-3 block rounded-xl bg-ig py-2.5 text-center text-sm font-semibold text-white">
        요금제 보기
      </Link>
    </div>
  );
}
