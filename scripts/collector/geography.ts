import type { CheerioAPI } from "cheerio";
import { states, type Profile } from "../../lib/catalog";

export function geography($: CheerioAPI, url: string) {
  const locations: Profile["locations"] = [],
    territories: Profile["territories"] = [];
  // Only explicitly captioned first-party tables. A store in a city says nothing
  // about whether the brand is taking new franchisees there.
  $("table").each((_, table) => {
    const caption = $(table).children("caption").text().trim().toLowerCase();
    const outlets =
      /^(?:existing outlets|store locations|existing franchise outlets)$/.test(
        caption,
      );
    if (
      !outlets &&
      !/^(?:new franchise territories|franchise territory availability)$/.test(
        caption,
      )
    )
      return;
    const headers = $(table)
      .find("tr")
      .first()
      .children("th")
      .map((_, h) => $(h).text().trim().toLowerCase())
      .get();
    const stateAt = headers.indexOf("state"),
      cityAt = headers.indexOf("city"),
      statusAt = headers.indexOf("availability");
    if (stateAt < 0 || cityAt < 0 || (!outlets && statusAt < 0)) return;
    $(table)
      .find("tr")
      .slice(1)
      .each((_, row) => {
        const cells = $(row).children("td");
        if (cells.length !== headers.length) return;
        const state = states.find(
          (s) =>
            s.toLowerCase() === cells.eq(stateAt).text().toLowerCase().trim(),
        );
        const city = cells.eq(cityAt).text().trim();
        if (!state || !city || city.length > 100) return;
        if (outlets) locations.push({ state, city, source: url });
        else {
          const status = cells.eq(statusAt).text().trim().toLowerCase();
          if (status === "open" || status === "closed" || status === "unknown")
            territories.push({ state, city, status, source: url });
        }
      });
  });
  return { locations, territories };
}
