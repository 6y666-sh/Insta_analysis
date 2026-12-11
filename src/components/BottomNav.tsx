"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "홈", icon: "🏠" },
  { href: "/calendar", label: "게시물 만들기", icon: "✨" },
  { href: "/analysis", label: "경쟁 비교", icon: "📊" },
  { href: "/my-posts", label: "내 게시물", icon: "📷" },
  { href: "/settings", label: "설정", icon: "⚙️" },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-white/95 backdrop-blur">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {ITEMS.map((it) => {
          const active =
            it.href === "/"
              ? path === "/"
              : it.href === "/analysis"
                ? ["/analysis", "/benchmarks", "/inspire"].some((p) => path.startsWith(p))
                : it.href === "/calendar"
                  ? ["/calendar", "/week", "/create", "/monthly", "/reports"].some((p) => path.startsWith(p))
                  : path.startsWith(it.href);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active ? "font-semibold text-neutral-900" : "text-neutral-500"}`}
              >
                <span aria-hidden className="text-lg leading-none">
                  {it.icon}
                </span>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
