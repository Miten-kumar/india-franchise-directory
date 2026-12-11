import { states } from "../../lib/catalog";
import { load, type CheerioAPI } from "cheerio";
import type { Evidence, Lead, Category } from "./types";
import { hostKey, publicUrl } from "./http";
import { geography } from "./geography";
import { labelledFigures, modelTables } from "./models";
import { nameKey } from "./identity";
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

// The brand's own logo, read from the page the profile already cites, so the image
// carries the same source and check date as every other claim on the profile. The
// order runs from the brand's own declaration to the weakest fallback. Nothing is
// taken from a third party and no stock photograph is ever substituted: a brand whose
// page offers no image keeps its monogram, which says plainly that none is on file.
const imageFile = /\.(?:png|jpe?g|svg|webp|avif)(?:$|[?#])/i;
/** The logo a page offers, for a profile that already cites that page. Exported so a
 * backfill can fill the field for brands collected before it existed. */
export function readLogo(body: string, pageUrl: string) {
  return brandLogoSrc(load(body), pageUrl);
}
/** The picture a brand publishes of itself for anyone sharing one of its pages.
 * It is the brand's own image with the page it came from as its source, which is
 * what a cover has always had to be; it is not a generic photograph chosen for
 * the category. */
export function readCover(body: string, pageUrl: string, logo?: string) {
  return brandCoverSrc(load(body), pageUrl, logo);
}
function brandCoverSrc($: CheerioAPI, pageUrl: string, logo?: string) {
  for (const candidate of [
    $('meta[property="og:image"]').attr("content"),
    $('meta[name="twitter:image"]').attr("content"),
    $('meta[property="twitter:image"]').attr("content"),
  ]) {
    const src = imageUrl(candidate, pageUrl);
    // The mark already sits beside the name, so showing it again as the picture
    // fills the card with the same thing twice and tells a visitor nothing more.
    if (src && src !== logo) return src;
  }
  return undefined;
}
function imageUrl(candidate: string | undefined, pageUrl: string) {
  if (!candidate) return undefined;
  let src: URL;
  try {
    // publicUrl rejects a private or non-public address, which an image must not be.
    src = publicUrl(candidate, pageUrl);
  } catch {
    return undefined;
  }
  if (src.protocol !== "https:") return undefined;
  if (!imageFile.test(src.pathname + src.search)) return undefined;
  return src.href;
}
function brandLogoSrc($: CheerioAPI, pageUrl: string) {
  const candidates: (string | undefined)[] = [];
  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      const data: unknown = JSON.parse($(element).text());
      const nodes = (Array.isArray(data) ? data : [data]).flatMap((node) => {
        const record = node as Record<string, unknown> | null;
        const graph = record?.["@graph"];
        return [record, ...(Array.isArray(graph) ? graph : [])];
      });
      for (const node of nodes) {
        const logo = (node as Record<string, unknown> | null)?.logo;
        if (typeof logo === "string") candidates.push(logo);
        else if (logo && typeof logo === "object" && typeof (logo as { url?: unknown }).url === "string")
          candidates.push((logo as { url: string }).url);
      }
    } catch {
      // A page that ships invalid JSON-LD simply offers no logo through it.
    }
  });
  candidates.push($('meta[property="og:logo"]').attr("content"));
  candidates.push($('link[rel="apple-touch-icon"]').attr("href"));
  candidates.push($('link[rel="apple-touch-icon-precomposed"]').attr("href"));
  // og:image is not here. It is the picture a page offers to anyone sharing it —
  // a wide banner or a photograph — and squeezing one into a mark the size of a
  // favicon reads as a mistake. It is read as the brand's cover instead.
  for (const candidate of candidates) {
    if (!candidate) continue;
    let src: URL;
    try {
      // publicUrl rejects a private or non-public address, which an image must not be.
      src = publicUrl(candidate, pageUrl);
    } catch {
      continue;
    }
    if (src.protocol !== "https:") continue;
    if (!imageFile.test(src.pathname + src.search)) continue;
    return src.href;
  }
  return undefined;
}
const modelOperators: Record<string, string> = {
  fofo: "partner",
  foco: "company",
  fico: "company",
  cofo: "partner",
};

function modelLabel(label: string) {
  if (
    /^(?:(?:unit|master|area|multi.unit|single.unit|kiosk|home.based) franchise(?: model)?|(?:FOFO|FOCO|FICO|COFO)(?: (?:franchise|model))?)$/i.test(label)
  ) {
    return label;
  }
  const qualified =
    /^((FOFO|FOCO|FICO|COFO)(?: (?:franchise|model))?) \((company|partner) operated\)$/i.exec(label);
  if (!qualified) return undefined;
  const [, name, acronym, operator] = qualified;
  return modelOperators[acronym.toLowerCase()] === operator.toLowerCase()
    ? name
    : undefined;
}

const industries: [RegExp, Category][] = [
  [
    /abacus|pre-?school|tuition|educational|academy|maths training/i,
    "Education",
  ],
  [
    /ice cream|café|coffee shop|restaurant|pizza|tea cafe|milk parlour/i,
    "Food & Beverage",
  ],
  [
    /diagnostic|pathology|fitness centre|beauty salon|healthcare/i,
    "Health & Wellness",
  ],
  [/apparel|eyewear|jewellery|retail store/i, "Retail"],
  [/laundry|courier|car wash|logistics/i, "Services"],
];
function organizations($: CheerioAPI) {
  const objects: Record<string, unknown>[] = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (o["@graph"]) visit(o["@graph"]);
      if (
        [o["@type"]]
          .flat()
          .some((t) =>
            /^(Organization|Corporation|LocalBusiness|EducationalOrganization)$/.test(
              String(t),
            ),
          )
      )
        objects.push(o);
    }
  };
  $("script[type='application/ld+json']").each((_, s) => {
    try {
      visit(JSON.parse($(s).text()));
    } catch {
      /* malformed publisher markup */
    }
  });
  return objects;
}
export function extract(
  body: string,
  url: string,
  lead: Lead,
): { evidence?: Evidence; reason?: string } {
  const $ = load(body);
  // Before the strip below removes script tags: the brand's own logo declaration
  // lives in one, so reading it afterwards would always come back empty.
  const logoSrc = brandLogoSrc($, url);
  const org = organizations($).find((o) => {
    try {
      return (
        typeof o.url === "string" &&
        hostKey(new URL(o.url, url).href) === hostKey(url)
      );
    } catch {
      return false;
    }
  });
  const site = clean(
    String(
      org?.name ?? $("meta[property='og:site_name']").attr("content") ?? "",
    ),
  ).replace(/\s+(?:India\s+)?(?:Pvt\.?\s*Ltd\.?|Private Limited)$/i, "");
  $("script,style,noscript,nav,footer,header,form,aside").remove();
  const text = clean($("main").text() || $("body").text());
  const name = lead.official && lead.name ? lead.name : site;
  if (
    !name ||
    name.length > 160 ||
    nameKey(name).length < 2 ||
    !nameKey(text + " " + $("title").text()).includes(nameKey(name))
  )
    return { reason: "Brand identity not established" };
  // For unendorsed search results require a same-domain publisher declaration and branded hostname.
  if (
    !lead.official &&
    (!org ||
      !nameKey(hostKey(url).split(".")[0]).includes(nameKey(name).slice(0, 5)))
  )
    return { reason: "Official ownership not established" };
  if (!lead.official && lead.name && nameKey(lead.name) !== nameKey(name))
    return { reason: "Candidate and publisher names differ" };
  if (
    /franchise directory|compare franchises|franchise opportunities from multiple brands/i.test(
      $("title").text(),
    )
  )
    return { reason: "Directory is discovery evidence only" };
  const parts = $("h1,h2,h3,h4,p,li,button,td")
    .toArray()
    .map((e) => clean($(e).text()))
    .filter((t) => t && t.length < 900);
  // A brand can operate through an Indian master franchisee while declining
  // applications. Accept a direct present-tense statement about this brand.
  const canonical = (s: string) =>
    s.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[®™]/g, "");
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const master = new RegExp(
    "\\b(?:is|acts as) (?:the |an? )(?:exclusive |sole )?master franchisee (?:of|for) " +
      escape(canonical(name)) +
      " in India\\b",
    "i",
  );
  const relationship = parts.find(
    (t) =>
      master.test(canonical(t)) &&
      !/\b(?:if|whether|formerly|terminated|expired|ended|no longer|will be|plans? to|claims?|fake|fraud|alleged)\b|[?]/i.test(
        t,
      ),
  );
  if (relationship) {
    const sector =
      lead.category ??
      industries.find(([re]) => re.test(name + " " + text))?.[1];
    if (!sector) return { reason: "Industry needs review" };
    return {
      evidence: {
        url,
        programme: name + " documents an Indian master franchisee.",
        profile: {
          name,
          category: sector,
          website: lead.slug ? undefined : new URL(url).origin + "/",
          description:
            name + " identifies a master franchisee for its Indian operations.",
          models: [{ name: "Master franchise", source: url }],
        },
      },
    };
  }
  // Operator statements, including proposed agreements, are not offers to applicants.
  const offerParts = parts.filter((t) => !/\bmaster franchisee\b/i.test(t));
  const regionalOffer = offerParts.find((part) => {
    if (
      !nameKey(part).includes(nameKey(name)) ||
      !/we(?:['’]re| are) opening .{1,90}franchise partners? across /i.test(
        part,
      ) ||
      /\b(?:plans?|might|previously|formerly|withdrawn|considering)\b|[?]/i.test(
        part,
      )
    )
      return false;
    const region =
      part.split(/franchise partners? across /i)[1]?.split(/[.!?]/)[0] ?? "";
    return (
      states.filter((state) =>
        new RegExp("\\b" + state + "\\b", "i").test(region),
      ).length >= 2
    );
  });
  const offer =
    regionalOffer ??
    offerParts.find((t) =>
      /\b(?:start|apply for|become|join|offer(?:s|ing)?|operate|open)\b.{0,65}\bfranchis(?:e|ee|ing|es)\b|\bfranchise (?:partner|opportunit(?:y|ies)|application|programme|program)\b/i.test(
        t,
      ),
    );
  const ownsProgramme = offerParts.some(
    (t) =>
      /\b(?:our franchise (?:network|program|partner|team)|become (?:a|our) franchise (?:partner|owner)|apply for (?:a |our )?franchise|start your (?:[a-z -]{1,35} )?franchise)\b/i.test(
        t,
      ) ||
      (nameKey(t).includes(nameKey(name)) && /franchis/i.test(t)),
  );
  if (
    !ownsProgramme ||
    !offer ||
    (!regionalOffer &&
      !offerParts.some((t) => /\bIndia\b/i.test(t) && /franchis/i.test(t))) ||
    /\b(?:no longer|do not|does not|don't|doesn't|never) (?:currently )?(?:offer|provide|grant|sell) (?:any )?franchis/i.test(
      text,
    )
  )
    return { reason: "Explicit Indian franchise programme not established" };
  const category =
    lead.category ??
    industries.find(([re]) =>
      re.test(
        name +
          " " +
          offer +
          " " +
          $("title").text() +
          " " +
          parts.filter((t) => /franchis/i.test(t)).join(" "),
      ),
    )?.[1];
  if (!category) return { reason: "Industry needs review" };
  const structured = modelTables($, url);
  const models = [
    ...structured,
    ...[
      ...new Set(
        parts.map(modelLabel).filter((label): label is string => label !== undefined),
      ),
    ]
      .filter(
        (n) =>
          !structured.some((m) => m.name.toLowerCase() === n.toLowerCase()),
      )
      .map((name) => ({ name, source: url })),
  ];
  // A page offering a single format, with figures stated under its own labels: the
  // figures describe that format, because the page offers nothing else they could
  // describe. Where a page offers two, which format a loose figure belongs to is
  // the page's to say, and a page that has not said it is not guessed at. A figure
  // the structured table already carries is left exactly as that table stated it.
  const described =
    models.length === 1
      ? [{ ...labelledFigures($), ...models[0] }]
      : models;
  const location = org?.foundingLocation;
  const origin =
    location &&
    typeof location === "object" &&
    "name" in location &&
    typeof location.name === "string"
      ? location.name
      : undefined;
  const subcategory = parts.some((t) =>
    /abacus (?:education|learning|training|franchise)/i.test(t),
  )
    ? "Abacus education"
    : undefined;
  const logo = logoSrc
    ? { src: logoSrc, source: url, alt: name + " logo" }
    : undefined;
  const coverSrc = brandCoverSrc($, url, logoSrc);
  const cover = coverSrc
    ? { src: coverSrc, source: url, alt: name + " image from its own site" }
    : undefined;
  const profile = {
    name,
    ...(subcategory ? { subcategory } : {}),
    website: lead.slug && lead.url ? undefined : new URL(url).origin + "/",
    category,
    description: name + " documents a franchise programme in India.",
    ...(described.length ? { models: described } : {}),
    ...(origin ? { origin } : {}),
    ...(logo ? { logo } : {}),
    ...(cover ? { cover } : {}),
  };
  return {
    evidence: {
      url,
      programme: offer.split(/\s+/).slice(0, 18).join(" "),
      profile,
      geography: geography($, url),
    },
  };
}
