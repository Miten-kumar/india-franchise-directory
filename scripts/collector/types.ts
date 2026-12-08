import type { Profile } from "../../lib/catalog";
export type Category = Profile["category"];
export type Lead = {
  name?: string;
  url?: string;
  source: string;
  category?: Category;
  official?: boolean;
  slug?: string;
  entity?: string;
};
export type Task = {
  kind:
    | "official"
    | "business"
    | "detail"
    | "association"
    | "search"
    | "labs"
    | "wikidata"
    | "nsi"
    | "entity"
    | "sitemap"
    | "wikipedia"
    | "match";
  url?: string;
  lead?: Lead;
  category?: Category;
  query?: string;
  page?: number;
  cursor?: string;
  legacyWebsiteRetry?: boolean;
  existingDraft?: boolean;
  searched?: string[];
};
export type Evidence = {
  url: string;
  profile: Partial<Profile>;
  programme: string;
  geography?: Pick<Profile, "locations" | "territories">;
};
export type Result = {
  unavailable?: boolean;
  leads?: Lead[];
  tasks?: Task[];
  evidence?: Evidence;
  reason?: string;
};
export type Identity = {
  slug: string;
  name: string;
  website: string;
  aliases: string[];
};
