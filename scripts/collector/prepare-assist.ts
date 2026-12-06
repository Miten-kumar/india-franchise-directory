import { execFile } from "node:child_process";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { load } from "cheerio";
import { z } from "zod";
import { researchPacket } from "./assist";

const run = promisify(execFile);
const config = researchPacket.omit({ text: true }).extend({
  file: z.string().min(1).max(1000),
  firstPage: z.number().int().positive().default(1),
  lastPage: z.number().int().positive().default(5),
  language: z
    .string()
    .regex(/^[a-z]{3}(?:\+[a-z]{3}){0,3}$/)
    .default("eng"),
});
type Source = z.infer<typeof config>;

async function readText(source: Source) {
  const path = resolve(source.file);
  const input = await stat(path);
  if (!input.isFile() || input.size > 20_000_000)
    throw Error("Use a source file smaller than 20 MB");
  const { firstPage, lastPage, format } = source;
  if (lastPage < firstPage || lastPage - firstPage >= 10)
    throw Error("Choose up to ten pages per source packet");
  const pages = ["-f", String(firstPage), "-l", String(lastPage)];
  if (format === "filing-text" || format === "brochure-text") {
    return (
      await run("pdftotext", [...pages, "-layout", path, "-"], {
        timeout: 25_000,
        maxBuffer: 1_000_000,
      })
    ).stdout;
  }
  if (format === "reviewed-ocr") {
    const folder = await mkdtemp(join(tmpdir(), "franchisedekho-ocr-"));
    try {
      const images = path.toLowerCase().endsWith(".pdf")
        ? await run(
            "pdftoppm",
            [...pages, "-scale-to", "2200", "-png", path, join(folder, "page")],
            { timeout: 25_000 },
          ).then(async () =>
            (await readdir(folder))
              .filter((file) => file.endsWith(".png"))
              .sort()
              .map((file) => join(folder, file)),
          )
        : [path];
      const extracted: string[] = [];
      for (const image of images) {
        const { stdout } = await run(
          "tesseract",
          [image, "stdout", "-l", source.language],
          { timeout: 25_000, maxBuffer: 500_000 },
        );
        extracted.push(stdout);
      }
      return extracted.join("\n");
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
  const text = await readFile(path, "utf8");
  if (
    format === "official-html" ||
    (format === "reviewed-rendered-text" && /\.html?$/i.test(path))
  ) {
    const document = load(text);
    document("script,style,noscript,template,nav,footer").remove();
    document("p,h1,h2,h3,h4,h5,h6,li,tr,td,section,br").each((_, element) => {
      document(element).append("\n");
    });
    return document("main").text() || document("body").text();
  }
  return text;
}

async function main() {
  const [manifest, output] = process.argv.slice(2);
  if (!manifest || !output || resolve(manifest) === resolve(output))
    throw Error(
      "Usage: franchise:prepare-assist -- <source-files.json> <packets.json>",
    );
  const sources = z
    .array(config)
    .min(1)
    .max(25)
    .parse(JSON.parse(await readFile(manifest, "utf8")));
  const packets = [];
  for (const source of sources) {
    const { brand, slug, checked, reusePermission, format } = source;
    const excerpt = (await readText(source)).replace(/\r\n/g, "\n").trim();
    if (excerpt.length > 36_000)
      throw Error(
        slug +
          " exceeds the packet size. Select fewer pages or a narrower excerpt.",
      );
    packets.push(
      researchPacket.parse({
        brand,
        slug,
        checked,
        reusePermission,
        format,
        source: source.source,
        text: excerpt,
      }),
    );
  }
  await writeFile(output, JSON.stringify(packets, null, 2) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  console.log(JSON.stringify({ prepared: packets.length }));
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Evidence assistance failed.",
  );
  process.exitCode = 1;
});
