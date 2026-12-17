import type { Metadata } from "next";
import { WelcomeFlow } from "@/components/welcome/WelcomeFlow";
import { getCurrentAccount } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "인스타 파일럿" };

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ replay?: string }> }) {
  const { replay } = await searchParams;
  const account = await getCurrentAccount();
  return <WelcomeFlow loggedIn={!!account} replay={replay === "1"} />;
}
