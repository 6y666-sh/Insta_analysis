"use client";

/**
 * 체험 모드 저장소: 사진과 완성본을 서버 메모리 대신 휴대폰 브라우저에 둡니다.
 * (Vercel은 요청마다 다른 서버가 받을 수 있어서, 체험 모드의 서버 메모리는 금방 비어요)
 */
import { LOCAL_PHOTO_PREFIX, isLocalPhoto, type Design } from "./model";
import { samplePhoto } from "../samples";

const DB = "insta-demo";
const PHOTOS = "photos";
const urls = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(PHOTOS);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(PHOTOS, mode).objectStore(PHOTOS));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

/** 사진 주소: 브라우저에 둔 사진은 그 자리 주소, 나머지는 서버 주소 */
export function photoSrc(id: string): string {
  const sample = samplePhoto(id);
  if (sample) return sample.file;
  return isLocalPhoto(id) ? (urls.get(id) ?? "") : `/api/photos/${id}`;
}

export async function saveLocalPhoto(blob: Blob): Promise<string> {
  const id = `${LOCAL_PHOTO_PREFIX}${crypto.randomUUID()}`;
  await tx("readwrite", (s) => s.put(blob, id));
  urls.set(id, URL.createObjectURL(blob));
  return id;
}

/** 브라우저에 둔 사진을 화면에 쓸 수 있게 불러오기 */
export async function loadLocalPhotos(ids: string[]): Promise<void> {
  const need = [...new Set(ids)].filter((id) => isLocalPhoto(id) && !urls.has(id));
  await Promise.all(
    need.map(async (id) => {
      const blob = await tx<Blob | undefined>("readonly", (s) => s.get(id) as IDBRequest<Blob | undefined>).catch(() => undefined);
      if (blob) urls.set(id, URL.createObjectURL(blob));
    }),
  );
}

const designKey = (recId: string) => `insta-demo:design:${recId}`;

export function saveLocalDesign(design: Design) {
  try {
    localStorage.setItem(designKey(design.recId), JSON.stringify(design));
  } catch {
    /* 저장 공간이 꽉 차면 이번 화면에서만 유지 */
  }
}

export function loadLocalDesign(recId: string): Design | null {
  try {
    const raw = localStorage.getItem(designKey(recId));
    return raw ? (JSON.parse(raw) as Design) : null;
  } catch {
    return null;
  }
}

/** 완성본에 쓰인 사진까지 불러온 완성본 */
export async function loadLocalDesignWithPhotos(recId: string): Promise<Design | null> {
  const d = loadLocalDesign(recId);
  if (d) await loadLocalPhotos(d.photoIds);
  return d;
}
