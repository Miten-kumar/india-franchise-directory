import { slugify, type Brand } from "./catalog";
export function geography(brands: Brand[]) {
  const areas = new Map<string, Set<string>>();
  for (const b of brands)
    for (const l of [...b.locations, ...b.territories]) {
      const cities = areas.get(l.state) ?? new Set<string>();
      if (l.city) cities.add(l.city);
      areas.set(l.state, cities);
    }
  return areas;
}
export function locationPath(state: string, city?: string) {
  return "/locations/" + slugify(state) + (city ? "/" + slugify(city) : "");
}
