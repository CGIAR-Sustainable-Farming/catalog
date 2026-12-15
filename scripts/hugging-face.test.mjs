import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import {
  assets,
  checkCard,
  hub,
  verify,
} from "../.agents/skills/sfp-hugging-face/scripts/check.mjs";

const repo = "demo/weather";
const data = "a".repeat(40),
  pin = "b".repeat(40);
const url = `https://huggingface.co/datasets/${repo}/resolve/${data}/rain.tif`;
const asset = {
  locations: [{ url }],
  file_size: 12,
  checksum: "sha256:" + "d".repeat(64),
};
const doc = {
  id: "rain",
  cdh_schema_version: "v0.5.0",
  license: "CC-BY-4.0",
  spatial: { bbox: [1, 2, 3, 4], crs: "EPSG:4326" },
  temporal: { date: "2020" },
  structures: [{ variables: [{ name: "rain_mm" }] }],
  data: [asset],
};
const bytes = Buffer.from(JSON.stringify(doc));
const evidence = {
  sha256: createHash("sha256").update(bytes).digest("hex"),
  "cdh-metadata-verify": { id: "rain", assets_inspected: 1, findings: [] },
  authored_with: "cdh-metadata",
  score: 9,
  hugging_face: { [repo]: pin },
};
const card = `---
pretty_name: Rainfall for 2020
license: cc-by-4.0
tags: [rainfall, precipitation]
---
# Rainfall estimates
Static map. CDH v0.5.0 metadata in [rain.yaml](rain.yaml).
## Coverage
Time 2020. Bounding box 1,2,3,4. EPSG:4326.
## Variables
Name | Units | Type | Description
---|---|---|---
rain_mm | mm | int16 | Annual rainfall
## Usage
Open the rainfall grid.
~~~python
import rasterio
rasterio.open("${url}")
~~~
## Reading from R or QGIS
Open the GeoTIFF in QGIS using Raster.
## Caveats
Annual averages smooth over extremes.
### Not suitable for
Daily forecasts.
## Provenance
Annual accumulation from gauges.
## Attribution
Example Institute, CC BY 4.0.
## Citation
Example Institute, 2020. Rainfall estimates.`;

const object = {
  type: "file",
  oid: "c".repeat(40),
  size: 12,
  path: "rain.tif",
  lfs: { oid: "d".repeat(64) },
};
function fake({
  readme = card,
  yaml = bytes,
  info = {},
  first = object,
  last = object,
} = {}) {
  return hub(async (path, form) => {
    assert.ok(
      path.startsWith("/api/datasets/demo/weather/") ||
        path.startsWith("/datasets/demo/weather/raw/"),
    );
    if (path.includes("/revision/"))
      return JSON.stringify({
        private: false,
        gated: false,
        sha: pin,
        ...info,
      });
    if (path.endsWith("/README.md")) return readme;
    if (path.endsWith("/rain.yaml")) return yaml;
    assert.equal(form.get("paths"), "rain.tif");
    return JSON.stringify([path.endsWith(data) ? first : last].filter(Boolean));
  });
}
const run = (opts, review = evidence) =>
  verify(bytes, () => review, fake(opts));
test("matching card, sidecar and data pass even with separate commits", async () => {
  assert.deepEqual(await run(), [url]);
});
test("non-HF assets never fetch metadata", async () => {
  const source = Buffer.from(
    JSON.stringify({
      data: [{ locations: [{ url: "https://example.org/f.tif" }] }],
    }),
  );
  assert.deepEqual(await verify(source, () => assert.fail(), {}), []);
});
test("all mirrors and indexes count", () => {
  const mirror = { url: "https://example.org/f.tif" };
  assert.equal(
    assets({
      data: [
        { locations: [mirror, ...asset.locations] },
        { file_index: [asset] },
      ],
    }).length,
    2,
  );
});
test("reject mutable links, aliases and invalid paths", () => {
  for (const u of [
    url.replace(data, "main"),
    url.replace("huggingface.co", "hf.co"),
    url + "?download=true",
    url.replace("rain.tif", "%2e%2e/file"),
    "hf://datasets/demo/weather/file",
  ]) {
    assert.throws(
      () => assets({ data: [{ locations: [{ url: u }] }] }),
      /40-hex|invalid HF/,
    );
  }
});
for (const [name, from, to] of [
  ["absent tags", "tags: [rainfall, precipitation]", "tags: []"],
  ["inconsistent licence", "cc-by-4.0", "odbl"],
  ["empty name", "Rainfall for 2020", "TBD"],
  ["missing coverage", "## Coverage", "## Introduction"],
  ["wrong variable", "rain_mm", "pressure"],
  ["missing units", "Units", "Column"],
  ["wrong CRS", "EPSG:4326", "EPSG:3857"],
  ["missing example", "~~~python", "~~~text"],
  [
    "missing second access route",
    "Open the GeoTIFF in QGIS using Raster.",
    "Read using another program.",
  ],
  [
    "empty caveat",
    "Annual averages smooth over extremes.",
    "<!-- not displayed -->",
  ],
  ["headings in example", "## Provenance", "~~~md\n## Provenance\n~~~"],
  ["missing limitations", "### Not suitable for", "### Notes"],
  ["empty citation", "Example Institute, 2020. Rainfall estimates.", ""],
  ["absent credit", "## Attribution", "## Acknowledgements"],
  ["wrong schema", "v0.5.0", "v0.4.1"],
  ["other record", "(rain.yaml)", "(other.yaml)"],
  ["hidden link", "[rain.yaml](rain.yaml)", "<!-- rain.yaml -->"],
  ["bad heading level", "## Coverage", "### Coverage"],
  ["wrong data commit", data, pin],
  ["moving example", data, "main"],
  [
    "moving download",
    "Open the rainfall grid.",
    `[read](${url.replace(data, "main")})`,
  ],
  [
    "no variable table",
    /Name \| Units[\s\S]*?## Usage/,
    "rain_mm units type\n## Usage",
  ],
  ["missing description", "Annual rainfall", ""],
]) {
  test(name, () => assert.throws(() => checkCard(card.replace(from, to), doc)));
}
test("mismatched bytes, missing YAML, private and gated releases fail", async () => {
  await assert.rejects(run({ yaml: Buffer.from("wrong") }), /byte for byte/);
  await assert.rejects(run({ yaml: null }));
  for (const info of [
    { private: true },
    { gated: "auto" },
    { disabled: true },
    { sha: data },
  ]) {
    await assert.rejects(run({ info }), /public/);
  }
});
test("missing or changed file, wrong checksum or size fail", async () => {
  for (const opts of [
    { first: null },
    { last: null },
    { last: { ...object, oid: "other" } },
    { first: { ...object, size: 13 } },
    { first: { ...object, lfs: { oid: "wrong" } } },
  ]) {
    await assert.rejects(run(opts), /missing asset|changed|mismatch/);
  }
});
test("check cannot be skipped by deleting the evidence pin or failing CDH", async () => {
  for (const patch of [
    { score: 7 },
    { sha256: "stale" },
    { hugging_face: undefined },
    { hugging_face: { [repo]: "main" } },
  ]) {
    await assert.rejects(run({}, { ...evidence, ...patch }));
  }
});

test("reviewed single files require size and checksum even if YAML matches", async () => {
  for (const key of ["file_size", "checksum"]) {
    const yaml = Buffer.from(
      JSON.stringify({ ...doc, data: [{ ...asset, [key]: undefined }] }),
    );
    const review = {
      ...evidence,
      sha256: createHash("sha256").update(yaml).digest("hex"),
    };
    await assert.rejects(
      verify(yaml, () => review, fake({ yaml })),
      /needs a/,
    );
  }
});
