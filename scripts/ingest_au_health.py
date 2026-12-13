"""Ingest public Australian parenting health pages into src/data/auHealthKb.json.

Standard library only (Python 3.12). Runs in dry-run mode by default; pass --apply to write.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import re
import urllib.request
from pathlib import Path

SOURCES = [
    {
        "id": "pbb-home",
        "title": "Pregnancy, Birth and Baby Overview",
        "source": "Pregnancy, Birth and Baby",
        "url": "https://www.pregnancybirthbaby.org.au/",
        "tags": ["pregnancy", "birth", "baby", "parenting", "milestones"],
    },
    {
        "id": "sa-health-pregnancy",
        "title": "SA Health Pregnancy and Baby Information",
        "source": "SA Health",
        "url": "https://www.sahealth.sa.gov.au/wps/wcm/connect/public+content/sa+health+internet/conditions/pregnancy/pregnancy",
        "tags": ["sa health", "pregnancy", "immunisation", "fever", "baby"],
    },
]


def strip_html(raw: str) -> str:
    cleaned = re.sub(r"(?is)<(script|style).*?>.*?</\1>", " ", raw)
    cleaned = re.sub(r"(?s)<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def fetch_summary(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "BabyTracker-AU-Ingest/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        text = resp.read().decode("utf-8", errors="ignore")
    return strip_html(text)[:500]


def main() -> int:
    parser = argparse.ArgumentParser(description="Refresh offline AU health knowledge base.")
    parser.add_argument("--apply", action="store_true", help="Write fetched updates to src/data/auHealthKb.json")
    args = parser.parse_args()

    out_path = Path(__file__).resolve().parents[1] / "src" / "data" / "auHealthKb.json"
    today = dt.date.today().isoformat()
    fetched = []

    for src in SOURCES:
        try:
            excerpt = fetch_summary(src["url"])
            fetched.append({**src, "fetchedDate": today, "summary": excerpt})
            print(f"[OK] {src['source']}: {len(excerpt)} chars")
        except Exception as exc:
            print(f"[WARN] Could not fetch {src['url']}: {exc}")

    if not args.apply:
        print(f"Dry run complete. Would update {len(fetched)} entries in {out_path}. Pass --apply to write.")
        return 0

    existing = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else []
    by_id = {item["id"]: item for item in existing}
    for item in fetched:
        if item["id"] in by_id:
            by_id[item["id"]]["fetchedDate"] = item["fetchedDate"]
        else:
            by_id[item["id"]] = {
                **item,
                "bullets": [],
                "whenToSeekHelp": "Call Healthdirect on 1800 022 222 or 000 in an emergency.",
            }
    out_path.write_text(json.dumps(list(by_id.values()), indent=2), encoding="utf-8")
    print(f"Updated {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
