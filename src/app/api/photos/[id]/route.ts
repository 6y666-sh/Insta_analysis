import { getCurrentAccount } from "@/lib/session";
import { getStore } from "@/lib/store";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await getCurrentAccount();
  if (!account) return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const photo = await getStore().getPhoto(account.id, id);
  if (!photo) return new Response("not found", { status: 404 });
  return new Response(Buffer.from(photo.bytes), { headers: { "Content-Type": photo.mime, "Cache-Control": "private, max-age=86400" } });
}
