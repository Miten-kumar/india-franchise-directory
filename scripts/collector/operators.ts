import { load } from "cheerio";
import { hostKey } from "./http";
import type { Category, Lead, Result, Task } from "./types";

type Programme = {
  name: string;
  website: string;
  category: Category;
  source: string;
  statement: RegExp;
  description: string;
  model: string;
};

// Match the operator's affirmative statement, scoped to this brand and document.
// A portfolio logo, country selector or an invitation to lease property is insufficient.
const food = "Food & Beverage";
const devyani = "https://dil-rjcorp.com/";
const yum =
  /DIL is India's largest franchisee for Yum!? Brands, operating KFC and Pizza Hut outlets/i;
export const programmes: Programme[] = [
  {
    name: "Domino's Pizza",
    website: "https://www.dominos.co.in/",
    category: food,
    source: "https://tnc.dominos.co.in/faq.html",
    statement:
      /Jubilant FoodWorks Limited is the Master Franchisee of Domino's Pizza in India/i,
    description:
      "Jubilant FoodWorks holds the master franchise for Domino's Pizza in India.",
    model: "Master franchise",
  },
  {
    name: "McDonald's",
    website: "https://www.mcdonaldsindia.com/",
    category: food,
    source: "https://www.mcdonaldsindia.com/realestate.html",
    statement:
      /Hardcastle Restaurants Pvt\. Ltd\. \(HRPL\) has a Master Franchisee relationship with McDonald's and has rights to own and operate McDonald's restaurants in India's West and South regions\. Neither McDonald's nor HRPL are seeking additional franchisees\/sub-franchisees/i,
    description:
      "Hardcastle Restaurants operates McDonald's in western and southern India under a master franchise. The operator says it is not seeking additional franchisees in those regions.",
    model: "Regional master franchise",
  },
  {
    name: "Burger King",
    website: "https://www.burgerking.in/",
    category: food,
    source: "https://www.rbrandsasia.com/franchising",
    statement:
      /RBAL\/Burger King India is the sole Master Franchisee in India to run and operate restaurants in the name and style of "Burger King"/i,
    description:
      "Restaurant Brands Asia holds the Indian master franchise for Burger King restaurants.",
    model: "Master franchise",
  },
  {
    name: "Taco Bell",
    website: "https://www.tacobell.co.in/",
    category: food,
    source: "https://burmanhospitality.com/",
    statement:
      /Burman Hospitality Private Limited \(BHPL\) is the exclusive Master Franchisee for Taco Bell chain of quick service restaurants in India/i,
    description:
      "Burman Hospitality operates Taco Bell restaurants under an exclusive master franchise in India.",
    model: "Master franchise",
  },
  ...[
    ["KFC", "https://online.kfc.co.in/"],
    ["Pizza Hut", "https://www.pizzahut.co.in/"],
  ].map(([name, website]) => ({
    name,
    website,
    category: food as Category,
    source: devyani,
    statement: yum,
    description:
      "Devyani International operates " +
      name +
      " restaurants in India as a Yum Brands franchisee.",
    model: "Restaurant franchise",
  })),
  {
    name: "Costa Coffee",
    website: "https://www.costacoffee.in/",
    category: food,
    source: devyani,
    statement:
      /DIL is India's largest franchisee for Yum!? Brands, operating KFC and Pizza Hut outlets, and the exclusive franchisee for Costa Coffee caf[eé]s in the country/i,
    description:
      "Devyani International operates Costa Coffee cafés under an exclusive franchise in India.",
    model: "Exclusive franchise",
  },
  {
    name: "Wendy's",
    website: "https://www.wendys.com/",
    category: food,
    source:
      "https://www.wendys.com/blog/rebel-foods-opens-200th-wendys-restaurant-india",
    statement:
      /Rebel Foods, the world's largest internet restaurant brand and the master franchise holder for Wendy's in India/i,
    description:
      "Wendy's reported in March 2025 that Rebel Foods operated its Indian restaurants under a master franchise.",
    model: "Master franchise",
  },
  {
    name: "Subway",
    website: "https://subway.in/",
    category: food,
    source: "https://feedback.subway.in/storelocater",
    statement:
      /Subway is a Registered Trademark of Subway IP LLC.{1,80}and is licensed to Eversub India Private Limited under an exclusive master franchisee arrangement for the territory of the Republic of India/i,
    description:
      "Subway's Indian store locator documents a master franchise arrangement covering India.",
    model: "Master franchise",
  },
  {
    name: "Krispy Kreme",
    website: "https://krispykremeindia.in/",
    category: food,
    source: "https://krispykremeindia.in/faq",
    statement:
      /Not at the moment\. Master franchise rights for India\s*-\s*South, West and North is obtained by Curefoods India Private Limited\. Any stores being operated in these regions will be COCO only/i,
    description:
      "Krispy Kreme India identifies Curefoods as the master franchisee for north, south and west India. The brand says those stores are company-operated and it is not offering individual franchises there.",
    model: "Regional master franchise",
  },
  {
    name: "The Body Shop",
    website: "https://www.thebodyshop.in/",
    category: "Retail",
    source: "https://www.thebodyshop.in/privacy-policy",
    statement:
      /Quest Retail Private Limited which is the master Franchisee for The Body Shop Brand in India is incorporated in India/i,
    description:
      "The Body Shop India identifies Quest Retail as its Indian master franchisee for the beauty retail brand.",
    model: "Master franchise",
  },
  {
    name: "Levi's",
    website: "https://levi.in/",
    category: "Retail",
    source: "https://ssiplgroup.com/exclusive-brand-stores/",
    statement:
      /As the Master Franchisee for Levi's in India we have established a strong nationwide presence/i,
    description:
      "SSIPL identifies itself as a master franchisee for Levi's retail operations in India.",
    model: "Master franchise",
  },
];

export function operatorSeeds(category?: Category): Task[] {
  return programmes
    .filter((p) => !category || category === p.category)
    .map((p) => ({
      kind: "official",
      url: p.source,
      lead: {
        name: p.name,
        url: p.website,
        source: p.source,
        category: p.category,
        official: true,
      },
    }));
}

export function operatorFor(lead: Lead) {
  return programmes.find(
    (p) =>
      p.name === lead.name &&
      p.website === lead.url &&
      p.source === lead.source,
  );
}

export function readOperator(p: Programme, body: string, url: string): Result {
  const actual = new URL(url);
  const expected = new URL(p.source);
  if (
    actual.protocol !== "https:" ||
    hostKey(actual.href) !== hostKey(expected.href) ||
    actual.pathname.replace(/\/$/, "") !== expected.pathname.replace(/\/$/, "")
  )
    return { reason: "Operator document moved" };
  const $ = load(body);
  $("script,style,noscript,template,[hidden]").remove();
  const text = $("body")
    .text()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[®™]/g, "")
    .replace(/\s+/g, " ");
  if (!p.statement.test(text))
    return {
      reason: "Indian franchise relationship needs a fresh source check",
    };
  return {
    evidence: {
      url,
      programme: p.description,
      profile: {
        name: p.name,
        website: p.website,
        category: p.category,
        description: p.description,
        models: [{ name: p.model, source: url }],
      },
    },
  };
}
