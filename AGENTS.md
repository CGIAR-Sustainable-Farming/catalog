# SFP catalogue

Keep drafts in `drafts/`; only approved, valid records belong in `records/`.
Use current compatible upstream CDH authoring instructions and the pinned v0.5.0 validator. Do not fabricate unknown dates, roles, units, extents or asset releases. Never commit private evidence or credentials. Dataset licences remain asset-specific. Changes to published records need source-backed review.

## Required metadata workflow

For every new or changed dataset, including external discovery entries, use
**cdh-metadata** to author the YAML and **cdh-metadata-verify** to check it.
Read both SKILL.md files in .agents/skills at the upstream revision pinned in
.github/workflows/validate.yml. Follow the verification and evidence procedure
in README.md. Never substitute a website build or a schema pass for live data
inspection, source review and the independent metadata-only usability test.
Treat cloud format validation and remote partial reads as distinct checks.
