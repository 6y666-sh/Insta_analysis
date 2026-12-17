"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/calendar", label: "게시물 만들기", icon: "spark" },
  { href: "/analysis", label: "계정 분석", icon: "chart" },
  { href: "/my-posts", label: "내 게시물", icon: "photo" },
  { href: "/settings", label: "설정", icon: "gear" },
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
                className={`flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] ${active ? "font-semibold text-ig-purple" : "text-neutral-400"}`}
              >
                <Icon name={it.icon} className="h-6 w-6" />
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
