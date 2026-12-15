"""Require CDH evidence, offline rechecks and live Hugging Face package checks."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

import yaml

standard = Path(os.environ.get("STANDARD_DIR", ".standard")).resolve()
skills = Path(os.environ.get("SKILLS_DIR", ".skills")).resolve()
revision = subprocess.check_output(["git", "-C", skills, "rev-parse", "HEAD"], text=True).strip()
tools = skills / ".agents/skills"
for skill in ("cdh-metadata", "cdh-metadata-verify"):
    if not (tools / skill / "SKILL.md").is_file():
        sys.exit(f"Missing required skill: {skill}")


def evidence_file(record):
    return Path("reviews") / (str(record) + ".json")


def check(record):
    evidence = evidence_file(record)
    if not evidence.is_file():
        sys.exit(f"{record}: missing {evidence}. Follow the metadata review instructions.")
    review = json.loads(evidence.read_text())
    if review.get("sha256") != hashlib.sha256(record.read_bytes()).hexdigest():
        sys.exit(f"{record}: YAML changed since review. Rerun both skills.")
    if review.get("skills_commit") != revision or review.get("authored_with") != "cdh-metadata":
        sys.exit(f"{record}: check the required skills revision.")
    result = review.get("cdh-metadata-verify", {})
    doc = yaml.safe_load(record.read_text())
    if (result.get("id"), str(result.get("version"))) != (doc["id"], str(doc["version"])):
        sys.exit(f"{record}: verification report belongs to a different record or version.")
    for field in ("source_review", "user_test"):
        if not isinstance(review.get(field), str) or not review[field].strip():
            sys.exit(f"{record}: missing {field}")
    if not isinstance(review.get("gaps"), list):
        sys.exit(f"{record}: explicitly list gaps, or [] if none remain")
    if (not isinstance(result.get("findings"), list)
            or not isinstance(result.get("checked_urls"), int)
            or result["checked_urls"] < 1
            or result.get("schema_version") != doc["cdh_schema_version"]):
        sys.exit(f"{record}: missing live verifier output")
    unresolved = (result.get("assets_inspected", 0) < 1
                  or any(item["severity"] == "HIGH" for item in result["findings"])
                  or not 8 <= review.get("score", 0) <= 10)
    if unresolved and not review.get("gaps"):
        sys.exit(f"{record}: document incomplete checks or blocking findings in gaps")
    if record.parts[0] == "records" and (unresolved or review.get("gaps") != []):
        sys.exit(f"{record}: outstanding review issues block promotion")


# Recheck all published records and changed drafts. Older unreviewed drafts
# remain isolated. Removing or replacing evidence also triggers a check.
targets = {p for p in Path("records").rglob("*") if p.suffix.lower() in (".yaml", ".yml")}
base = os.environ.get("BASE", "")
if base and base.strip("0"):
    changes = subprocess.check_output(["git", "diff", "--no-renames", "--name-only", "-z",
                                       base, "HEAD", "--", "drafts", "reviews/drafts"])
    for name in changes.decode().split("\0"):
        if name.startswith("reviews/") and name.endswith(".json"):
            name = name[len("reviews/"):-len(".json")]
        path = Path(name)
        if path.is_file() and path.suffix.lower() in (".yaml", ".yml"):
            targets.add(path)
for path in Path("reviews/drafts").rglob("*.json"):
    record = Path(str(path.relative_to("reviews"))[:-len(".json")])
    if record.is_file():
        targets.add(record)

files = sorted(targets)
if not files:
    print("No reviewed or changed metadata to check.")
    sys.exit(0)
for record in files:
    check(record)
subprocess.run(["node", standard / "scripts/validate-yaml.js", "--profile",
                standard / "spec/schemas/profiles/cdh.schema.json", *files], check=True)
# The upstream verifier stays offline. The package check below constructs
# only fixed-origin HF metadata requests and never runs dataset examples.
subprocess.run([sys.executable, tools / "cdh-metadata-verify/scripts/verify_record.py",
                "--standard-dir", standard, "--no-remote", *files], check=True)

subprocess.run(["node", ".agents/skills/sfp-hugging-face/scripts/check.mjs", *files],
               env={**os.environ, "STANDARD_DIR": str(standard)}, check=True)
