import { CONTENT_TYPE_LABEL, type ContentType } from "@/lib/types";

const ICON: Record<ContentType, string> = { photo: "📷", reels: "▶", carousel: "▦" };

/**
 * 게시물 썸네일. 인스타 이미지 주소가 없거나(저작권 음원 영상 등) 체험 모드면 형식 아이콘 칸을 보여 줍니다.
 * 인스타 이미지 주소는 며칠 뒤 만료될 수 있어 referrer 없이 그대로 불러옵니다.
 */
export function PostThumb({ imageUrl, contentType, className = "" }: { imageUrl?: string | null; contentType: ContentType; className?: string }) {
  return (
    <div className={`relative aspect-square overflow-hidden rounded-lg bg-neutral-100 ${className}`}>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center text-neutral-400">
          <span className="text-2xl">{ICON[contentType]}</span>
        </div>
      )}
      <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">{CONTENT_TYPE_LABEL[contentType]}</span>
    </div>
  );
}
