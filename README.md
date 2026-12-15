# Sustainable Farming catalogue

Metadata for the [Sustainable Farming Data Hub](https://cgiar-sustainable-farming.github.io), using the [CDH metadata standard](https://github.com/CGIAR-Climate-Data-Hub/cdh-metadata-standard).

## Publication status

`records/` contains approved records only. It is initially empty. `drafts/` contains GAIA metadata prepared from public source papers, dashboards and code; these are **not approved dataset releases**. The site links to these drafts separately from its published catalogue.

- **GAIA acid soils:** passes CDH v0.5.0 structural validation. Licensor authority, accountable metadata maintainer, soil observation dates and exact source build remain unconfirmed.
- **GAIA crop responses to lime:** draft has a missing citation date because the cited manuscript remains in preparation. Trial dates (2020 versus 2022), SOC scaling, lab methods and exact source release require confirmation. Do not invent dates to pass validation.

Provisional roles: CIMMYT as producer/licensor; SFP catalogue team as maintainer; João Vasco Silva as source contact. These roles require confirmation before promotion. The drafts document evidence and limitations in their notes. Inclusion does not claim SFP produced these GAIA outputs.

## Review and release

Resolve open source facts and roles, verify licences and asset links, then move an approved version into `records/` through a reviewed pull request. Published records must pass the official CDH v0.5.0 validator. New or edited drafts require metadata review evidence and validation. Older drafts remain separate until edited. No draft is promoted automatically.

The website rebuilds daily and on manual dispatch. It fetches the latest catalogue commit and records the exact revision in `/upstream-provenance.json`. A failed build preserves the previous deployment. No cross-repository personal access token is required.

## Required metadata checks

Use both [cdh-metadata](https://github.com/CGIAR-Climate-Data-Hub/skills/tree/97aae5103ef7c3e47c8f69d99f26c2746073ef33/.agents/skills/cdh-metadata) and [cdh-metadata-verify](https://github.com/CGIAR-Climate-Data-Hub/skills/tree/97aae5103ef7c3e47c8f69d99f26c2746073ef33/.agents/skills/cdh-metadata-verify) for new or edited records, including external datasets. Read both SKILL.md files. Use the upstream commits pinned in `.github/workflows/validate.yml`. Set `STANDARD_DIR` and `SKILLS_DIR` to the absolute paths of those two checkouts. Install the standard's locked Node dependencies, Python requests, PyYAML and the relevant file reader, such as rasterio for GeoTIFF.

1. Inspect the source and write the YAML under `drafts/`. Check the licence, contacts, provenance, variable definitions, units and limitations against provider evidence. Distinguish range access from cloud format conformance.
2. Run both checks below on the final bytes. Review the findings, including skipped checks. A schema pass cannot establish scientific accuracy or licensing authority.
3. Run the independent test described by the verification skill. Give the tester only the record, a realistic task and a private scratch directory. Record the result and score. Keep full logs private.
4. Save evidence as `reviews/<relative YAML path>.json`. Follow the [phosphorus example](reviews/drafts/isric-total-phosphorus.yaml.json). Set `sha256` to the file digest, record the pinned skills revision and copy the verifier's JSON result object under `cdh-metadata-verify`. Remove the local record path. Include a public-safe source review, test result, score and outstanding gaps. Refresh evidence whenever the YAML changes.
5. Run `python scripts/check-metadata.py` before requesting review. CI checks changed drafts, drafts with evidence and all published records. It reruns profile validation and offline verification without fetching contributor-supplied URLs. Reviewers check the reported live evidence. A draft with open gaps, uninspected assets, high findings or a score below 8 cannot enter `records/`. On approval move the evidence to the matching path under `reviews/records/`.

```sh
record=drafts/isric-total-phosphorus.yaml
report_dir=$(mktemp -d)
(cd "$STANDARD_DIR" && npm ci --ignore-scripts)
node "$STANDARD_DIR/scripts/validate-yaml.js" --profile "$STANDARD_DIR/spec/schemas/profiles/cdh.schema.json" "$record"
python "$SKILLS_DIR/.agents/skills/cdh-metadata-verify/scripts/verify_record.py" "$record" \
  --standard-dir "$STANDARD_DIR" --json "$report_dir/report.json" \
  --md "$report_dir/report.md" --review "$report_dir/review.md"
shasum -a 256 "$record"
```

## Hugging Face package check

For every Hugging Face data location, including mirrors and discovery submissions, use the [SFP Hugging Face skill](.agents/skills/sfp-hugging-face/SKILL.md) alongside both CDH skills. Apply the [CHIRPS card structure](https://huggingface.co/datasets/CGIAR-CDH/chirps-v3-daily-rnl/tree/b6c05d426a6515718f113d886828575e9641def7) to the actual product. Upload the reviewed YAML unchanged as `<id>.yaml` at the dataset root. Use commit-pinned HTTPS resolve links. In each review JSON object add a `hugging_face` map from repository ID to the 40-character commit containing the documentation and the same data objects. See the [phosphorus example](reviews/drafts/isric-total-phosphorus.yaml.json).

The required GitHub Actions `validate` job runs the package tests and calls the same checker as `python scripts/check-metadata.py`. It reads anonymous metadata from huggingface.co, checks the card and sidecar, compares asset identities across the two revisions, and fails closed on missing evidence or services. It never executes a card snippet or follows an arbitrary submitted URL. Human review covers scientific meaning, permission to redistribute and actual example results. The checks target the reviewed release, so submit a new pin when the package changes. Keep a gated dataset in private preparation until an appropriate access policy is agreed.

## STAC

The website provides an initial empty static STAC root at `/stac/catalog.json`. It is scaffolding, not a populated catalogue or STAC API. Records will enter STAC only after spatial/temporal extents, asset links and metadata mappings are confirmed and validated. The separate ERA–Carob proof-of-concept remains pending release-ready data.

## Rights

Source data retain their individual licences and citations. Draft `license` fields describe source claims; they do not establish unconfirmed licensing authority. No source data files are hosted in this repository.


## Submit a dataset

Use the [SFP submission form](https://github.com/CGIAR-Sustainable-Farming/catalog/issues/new?template=submit-record.yml), or open a pull request. Prepare YAML in the shared [CDH Metadata Generator](https://cgiar-climate-data-hub.github.io/CDH-metadata-app/), copy its output, and paste it into the SFP form. The shared application's Submit button targets CDH, not SFP. Submissions are public; do not include credentials, private evidence or restricted data.

CDH issue forms, the review template, link checks and issue-to-PR workflow are reused from commit `18e5333f7614ab197dc454774fdc26ba47e82371` under Apache-2.0 (see LICENSE). SFP adaptations change destination, pin validation to v0.5.0, isolate each issue branch, and keep automation opt-in. Dataset-specific licences remain separate.

Issue intake works without automation. Automatic PR creation is **not enabled**: configure a GitHub App scoped to this repository with contents and pull-request write permissions, set `APP_ID` and `APP_PRIVATE_KEY` secrets, then set `SUBMISSION_AUTOMATION_ENABLED=true`. Test a valid and invalid submission before announcing automated intake. The app token allows the resulting PR to trigger validation; ordinary workflow tokens do not reliably trigger subsequent workflows.

Link checks run on relevant PRs and weekly. Their inherited treatment of authentication/rate-limit responses is an availability hint, not proof that an asset is publicly readable or cloud optimized. Reviewers must check real reads. Human reviewer assignments and branch protection still need configuration; no upstream CDH personnel have been assigned to SFP without confirmation.

Immediate catalogue-to-site dispatch remains optional pending a narrowly scoped dispatch credential; the existing daily refresh continues without one. No submission automatically merges, uploads source data, or creates STAC assets.
