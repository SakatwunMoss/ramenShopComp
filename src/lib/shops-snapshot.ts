import type { Shop } from "./types";

export type AreaCountEntry = {
  ramen: number;
  all: number;
};

export type AreaLabel = {
  name: string;
  parent_code: string | null;
  level: "large" | "middle";
};

export type ShopsSnapshot = {
  generated_at: string;
  shops: Shop[];
  area_counts: {
    large: Record<string, AreaCountEntry>;
    middle: Record<string, Record<string, AreaCountEntry>>;
  };
  /** エリアコード → 表示名（バッチが HotPepper から構築） */
  area_labels?: Record<string, AreaLabel>;
};
