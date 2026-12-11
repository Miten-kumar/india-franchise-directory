import { load } from "cheerio";
import { getDomain } from "tldts";
import { labelledFigures } from "./scripts/collector/models";
import { html, refreshPolicies } from "./scripts/collector/http";
import { flushPolicies, loadPolicies, startScreening } from "./scripts/collector/policy";
import { connect } from "./scripts/collector/store";

async function main() {
  const db = await connect();
  refreshPolicies(); startScreening(); await loadPolicies(db);
  const { rows } = await db.query<{ slug: string; website: string; sources: string[] }>(
    `select slug, profile->>'website' website,
            array(select jsonb_array_elements(profile->'sources')->>'url') sources
     from public.brands
     where status='published' and jsonb_array_length(profile->'models')=1
       and not exists (select 1 from jsonb_array_elements(profile->'models') m
                       where m ? 'minInvestment' or m ? 'maxInvestment' or m ? 'fee')
     order by md5(slug||'y') limit 60`);
  let hits = 0, scanned = 0;
  for (const r of rows) {
    const site = getDomain(r.website ?? "", { allowPrivateDomains: true });
    const cand = [...new Set([...(r.sources ?? []), ...(r.website ? [r.website] : [])])]
      .filter((u) => site && getDomain(u, { allowPrivateDomains: true }) === site);
    scanned++;
    for (const u of cand.slice(0, 4)) {
      try {
        const p = await html(u);
        const d = load(p.body);
        d("script,style,noscript,nav,footer,header,form,aside").remove();
        const f = labelledFigures(d);
        if (Object.keys(f).length) {
          hits++;
          console.log(JSON.stringify({ slug: r.slug, ...f, page: p.url }));
          break;
        }
      } catch { /* unreadable page */ }
    }
  }
  console.log(JSON.stringify({ event: "reader", scanned, hits, rate: ((hits / scanned) * 100).toFixed(0) + "%" }));
  await flushPolicies(db); await db.end();
}
main().catch((e) => { console.error(String(e)); process.exit(1); });
