// Dependencies come from the catalogue's pinned CDH standard lockfile.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const require = createRequire(
  resolve(process.env.STANDARD_DIR || ".standard", "package.json"),
);
const yaml = require("js-yaml");
const markdown = require("markdown-it")({ html: true });
const fullSha = /^[0-9a-f]{40}$/;
const text = (s) =>
  typeof s === "string" &&
  s.trim() &&
  !/^(todo|tbd|n\/a|unknown|placeholder|\.{3})[.! ]*$/i.test(s.trim());
const sections = [
  "coverage",
  "variables",
  "usage",
  "reading from r or qgis",
  "caveats",
  "not suitable for",
  "provenance",
  "attribution",
  "citation",
];
const hfLicense = {
  "ODbL-1.0": "odbl",
  "CC0-1.0": "cc0-1.0",
  "Apache-2.0": "apache-2.0",
};

function need(ok, reason) {
  if (!ok) throw new Error(reason);
}

// Only rendered headings count. Code, HTML comments and quoted templates cannot fill sections.
export function checkCard(source, record) {
  const header = /^---\n([\s\S]+?)\n---\n/.exec(
    source.replaceAll("\r\n", "\n"),
  );
  need(header, "README.md needs YAML front matter");
  const meta = yaml.load(header[1]);
  need(text(meta?.pretty_name), "set pretty_name");
  need(
    Array.isArray(meta.tags) && meta.tags.length && meta.tags.every(text),
    "provide topical tags",
  );
  need(text(meta.license), "set the Hugging Face licence");
  need(text(record.license), "set the CDH licence");
  const expected = hfLicense[record.license] || record.license.toLowerCase();
  if (meta.license === "other") {
    need(
      text(meta.license_name) &&
        text(meta.license_link) &&
        !/^cc-|^odbl$|^apache-|^mit$/.test(expected),
      "custom terms require license_name and license_link and cannot replace a standard grant",
    );
  } else
    need(
      meta.license === expected,
      `card licence must match ${record.license} (${expected})`,
    );

  const tokens = markdown.parse(
    source.replaceAll("\r\n", "\n").slice(header[0].length),
    {},
  );
  const body = new Map();
  const examples = new Map();
  let current = "",
    title = "",
    row,
    headerRow;
  const links = [],
    rows = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === "heading_open" && t.level === 0) {
      const name = tokens[++i].content.trim().toLowerCase();
      if (t.tag === "h1") title = name;
      if (sections.includes(name))
        need(
          t.tag === (name === "not suitable for" ? "h3" : "h2"),
          "wrong heading level for " + name,
        );
      current = name;
      body.set(name, "");
    } else if (current === "variables" && t.type === "table_open") {
      headerRow = undefined;
    } else if (current === "variables" && t.type === "tr_open") {
      row = [];
    } else if (current === "variables" && t.type === "tr_close") {
      if (headerRow) rows.push({ headerRow, row });
      else headerRow = row.map((cell) => cell.toLowerCase());
      row = undefined;
    } else if (t.type === "inline" && body.has(current)) {
      for (const child of t.children)
        if (child.type === "link_open") links.push(child.attrGet("href"));
      const value = t.children
        .filter((x) => ["text", "code_inline"].includes(x.type))
        .map((x) => x.content)
        .join(" ");
      if (row) row.push(value.trim());
      body.set(current, (body.get(current) + " " + value).trim());
    } else if (
      t.type === "fence" &&
      text(t.content.replace(/^\s*#.*$/gm, ""))
    ) {
      examples.set(current + "/" + t.info.trim().toLowerCase(), t.content);
    }
  }
  need(
    text(title) && text(body.get(title)),
    "add a dataset title (#) and summary",
  );
  const missing = sections.filter((s) => !text(body.get(s)));
  need(
    !missing.length,
    "missing or empty README sections: " + missing.join(", "),
  );
  need(examples.has("usage/python"), "include a Python sample under Usage");
  need(
    examples.has("reading from r or qgis/r") ||
      /\bQGIS\b/i.test(body.get("reading from r or qgis")),
    "include R code or QGIS instructions",
  );
  const names = (record.structures || []).flatMap((s) =>
    s.variables.map((v) => v.name),
  );
  need(
    rows.some(({ headerRow, row }) => {
      const cells = ["name", "units", "type", "description"].map(
        (key) => row[headerRow.indexOf(key)],
      );
      return cells.every(text) && names.includes(cells[0]);
    }),
    "include a Variables table with CDH Name, Units, Type and Description",
  );
  const access = assets(record);
  const prefixes = access.map(
    ({ repo, rev }) =>
      `https://huggingface.co/datasets/${repo}/resolve/${rev}/`,
  );
  const python = examples.get("usage/python").replace(/^\s*#.*$/gm, "");
  need(
    prefixes.some((prefix) => python.includes(prefix)) &&
      /\w+\s*\(/.test(python),
    "use a pinned data URL or base URL in the Python read",
  );
  const references = [...links, ...examples.values()].join("\n");
  for (const url of references.match(
    /https?:\/\/(?:hf\.co|huggingface\.co)\/datasets\/[^/\s]+\/[^/\s]+\/resolve\/[^/\s]+\/?/gi,
  ) || []) {
    need(
      /\/resolve\/[a-f0-9]{40}\/$/.test(url),
      "pin card downloads and examples to full data commits",
    );
  }
  const filename = record.id + ".yaml";
  need(
    links.some((link) => link === filename || link === "./" + filename),
    "link to the matching root CDH YAML with a relative path",
  );
  need(
    [...body.values()].some((v) => v.includes(record.cdh_schema_version)),
    "document the matching CDH schema version",
  );
  const coverage = body.get("coverage");
  if (record.spatial?.crs)
    need(
      coverage.includes(record.spatial.crs),
      "state the recorded CRS in Coverage",
    );
  if (record.spatial?.bbox)
    need(
      /\b(bounding box|bbox|extent)\b/i.test(coverage),
      "state the geographic extent in Coverage",
    );
  if (record.temporal)
    need(
      /\b(time|date|period|static)\b/i.test(coverage),
      "describe the time coverage",
    );
}

// Inspect every location, including secondary mirrors and file indexes.
export function isHuggingFace(url) {
  const parsed = new URL(url);
  return (
    parsed.protocol === "hf:" ||
    /(^|\.)(huggingface\.co|hf\.co)\.?$/i.test(parsed.hostname)
  );
}

export function assets(record) {
  const out = [];
  for (const asset of record.data) {
    for (const entry of [asset, ...(asset.file_index || [])]) {
      for (const { url } of entry.locations || []) {
        const parsed = new URL(url);
        if (!isHuggingFace(url)) continue;
        const match =
          /^https:\/\/huggingface\.co\/datasets\/([a-zA-Z0-9_-]+\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)\/resolve\/([0-9a-f]{40})\/([^?#]+)$/.exec(
            url,
          );
        need(
          match && !parsed.username && !parsed.password,
          "use https://huggingface.co/datasets/OWNER/REPO/resolve/<40-hex-commit>/<path> for every Hugging Face asset",
        );
        const [, repo, rev, encoded] = match;
        const path = decodeURIComponent(encoded).replace(/\/$/, "");
        need(
          !path.split("/").some((p) => !p || p === "." || p === "..") &&
            !/[\\\x00-\x1f]/.test(path),
          "invalid HF path",
        );
        out.push({ repo, rev, path, url, asset: entry });
      }
    }
  }
  return out;
}

// Only construct requests to Hugging Face. Never follow contributor URLs or redirects,
// acquire credentials, execute README code or download a raster inside pull-request CI.
async function request(path, form) {
  for (let i = 0; i < 3; i++) {
    const response = await fetch("https://huggingface.co" + path, {
      method: form ? "POST" : "GET",
      body: form,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (i < 2 && (response.status === 429 || response.status >= 500)) {
        await sleep(1000 * (i + 1));
        continue;
      }
      throw new Error(`Hugging Face HTTP ${response.status} at ${path}`);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      need(size <= 2 * 1024 * 1024, "HF metadata response over 2 MiB");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
}

export function hub(read = request) {
  const cache = new Map();
  function cached(path, form) {
    const key = path + ":" + (form || "");
    if (!cache.has(key)) cache.set(key, read(path, form));
    return cache.get(key);
  }
  return {
    async metadata(repo, revision, id) {
      const root = `/datasets/${repo}/raw/${revision}`;
      const info = JSON.parse(
        await cached(
          `/api/datasets/${repo}/revision/${revision}?expand[]=private&expand[]=gated&expand[]=disabled&expand[]=sha`,
        ),
      );
      need(
        info.private === false &&
          info.gated === false &&
          !info.disabled &&
          info.sha === revision,
        "metadata revision must be public, ungated and available anonymously",
      );
      const card = await cached(root + "/README.md");
      const sidecar = await cached(root + "/" + id + ".yaml");
      return { card: card.toString(), sidecar };
    },
    async object(repo, revision, path) {
      const rows = JSON.parse(
        await cached(
          `/api/datasets/${repo}/paths-info/${revision}`,
          new URLSearchParams({ paths: path }),
        ),
      );
      const obj = rows.find((row) => row.path === path);
      need(
        obj?.oid && (obj.type === "directory" || obj.size > 0),
        `missing asset ${path} at ${revision}`,
      );
      return obj;
    },
  };
}

export async function verify(bytes, loadReview, remote) {
  const doc = yaml.load(bytes.toString(), { schema: yaml.JSON_SCHEMA });
  const locations = assets(doc);
  if (!locations.length) return [];
  need(/^[a-z0-9][a-z0-9-]*$/.test(doc.id), "invalid CDH record id");
  const review = loadReview();
  need(
    review.sha256 === createHash("sha256").update(bytes).digest("hex"),
    "review SHA-256 is stale",
  );
  const inspected = review["cdh-metadata-verify"];
  need(
    review.authored_with === "cdh-metadata" &&
      review.score >= 8 &&
      review.score <= 10 &&
      inspected?.id === doc.id &&
      inspected.assets_inspected >= doc.data.length &&
      !inspected.findings.some((f) => f.severity === "HIGH"),
    "complete CDH verification and independent test first",
  );
  for (const repo of new Set(locations.map((x) => x.repo))) {
    const pin = review.hugging_face?.[repo];
    need(
      typeof pin === "string" && fullSha.test(pin),
      `set hugging_face["${repo}"] in review evidence to the full metadata commit`,
    );
    const { card, sidecar } = await remote.metadata(repo, pin, doc.id);
    need(
      bytes.equals(sidecar),
      `${doc.id}.yaml on HF must match the reviewed YAML byte for byte`,
    );
    checkCard(card, doc);
    for (const { rev, path, asset } of locations.filter(
      (x) => x.repo === repo,
    )) {
      const data = await remote.object(repo, rev, path);
      const mirror = await remote.object(repo, pin, path);
      need(
        data.oid === mirror.oid,
        `${path} changed between data and metadata commits`,
      );
      if (
        data.type === "file" &&
        !asset.href_template &&
        !asset.file_index &&
        doc.data.includes(asset)
      ) {
        need(
          Number.isSafeInteger(asset.file_size) && asset.file_size > 0,
          `${path} needs a positive integer file_size`,
        );
        need(
          /^sha256:[a-f0-9]{64}$/.test(asset.checksum),
          `${path} needs a SHA-256 checksum`,
        );
      }
      if (Number.isInteger(asset.file_size))
        need(asset.file_size === data.size, `${path} size mismatch`);
      if (data.lfs && asset.checksum?.startsWith("sha256:"))
        need(
          asset.checksum === "sha256:" + data.lfs.oid,
          `${path} LFS SHA-256 mismatch`,
        );
    }
  }
  return locations.map((x) => x.url);
}

export async function checkFiles(root, files) {
  const remote = hub();
  const verified = [];
  let failures = 0;
  for (const name of files) {
    const file = relative(root, resolve(root, name));
    try {
      need(
        ["records", "drafts"].includes(file.split(sep)[0]),
        "expected drafts/ or records/ path",
      );
      const urls = await verify(
        readFileSync(resolve(root, file)),
        () =>
          JSON.parse(readFileSync(resolve(root, "reviews", file + ".json"))),
        remote,
      );
      if (urls.length)
        console.log(`HF PASS ${file} (${urls.length} location(s))`);
      verified.push(...urls);
    } catch (error) {
      failures++;
      console.error(
        `HF FAIL ${file}: ${error.message}`.replace(/[\r\n]/g, " "),
      );
    }
  }
  need(
    !failures,
    `${failures} failed Hugging Face check(s). See .agents/skills/sfp-hugging-face/SKILL.md`,
  );
  return verified;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const files = process.argv.slice(2);
  need(files.length, "Provide a list of reviewed records");
  await checkFiles(process.cwd(), files);
}
