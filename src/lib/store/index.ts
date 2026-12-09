import { isMockMode } from "../config";
import { MockStore } from "./mock";
import { SupabaseStore } from "./supabase";
import type { Store } from "./types";

let instance: Store | null = null;

export function getStore(): Store {
  if (!instance) instance = isMockMode() ? new MockStore() : new SupabaseStore();
  return instance;
}

export type { Store } from "./types";
