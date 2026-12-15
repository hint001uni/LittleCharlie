"""Ingest public Australian parenting health pages into src/data/auHealthKb.json.

Standard library only (Python 3.12). Runs in dry-run mode by default; pass --apply to write.
Crawls Pregnancy, Birth and Baby sitemap for baby/toddler/parenting health topics, extracts
clean titles, summaries, key bullets, and tags, and merges with existing curated articles.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import html
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

PBB_SITEMAPS = [
    "https://www.pregnancybirthbaby.org.au/sitemap.xml",
]

# Keep baby, toddler, newborn, feeding, sleep, health, milestones, daily care, and safety topics
INCLUDE_PATH_HINTS = (
    "/babies/",
    "/toddlers/",
    "/newborn",
    "/baby",
    "/toddler",
    "/breastfeeding",
    "/bottle-feeding",
    "/formula",
    "/solid",
    "/sleep",
    "/napp",
    "/poo",
    "/fever",
    "/rash",
    "/teething",
    "/tummy-time",
    "/immunis",
    "/vaccin",
    "/growth",
    "/milestone",
    "/crying",
    "/colic",
    "/reflux",
    "/jaundice",
    "/cough",
    "/cold",
    "/ear-",
    "/gastro",
    "/constipation",
    "/diarrhoea",
    "/eczema",
    "/allergy",
    "/allergies",
    "/choking",
    "/safety",
    "/car-seat",
    "/sun-safety",
    "/toilet-training",
    "/play",
    "/development",
    "/speech",
    "/walking",
    "/crawling",
    "/rolling",
    "/bathing",
    "/skin",
    "/fever",
    "/medicine",
    "/paracetamol",
    "/ibuprofen",
)

EXCLUDE_PATH_HINTS = (
    "/search",
    "/contact",
    "/about",
    "/privacy",
    "/terms",
    "/accessibility",
    "/disclaimer",
    "/video",
    "/tool",
    "/calculator",
    "/quiz",
    "/pregnancy-week-by-week",
    "/trying-to-conceive",
    "/fertility",
)

HEADERS = {"User-Agent": "LittleCharlie-AU-Health-Ingest/2.0 (+https://hint001uni.github.io/LittleCharlie/)"}


def fetch_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def clean_text(raw: str) -> str:
    text = re.sub(r"(?is)<(script|style|noscript|svg).*?>.*?</\1>", " ", raw)
    text = re.sub(r"(?s)<[^>]+>", " ", text)
    text = html.unescape(text)
    text = text.replace("\u2014", " - ").replace("\u2013", "-")
    return re.sub(r"\s+", " ", text).strip()


def discover_pbb_urls(max_urls: int) -> list[str]:
    urls: list[str] = []
    seen: set[str] = set()
    queue = list(PBB_SITEMAPS)

    while queue:
        sm_url = queue.pop(0)
        try:
            xml_text = fetch_text(sm_url, timeout=20)
            root = ET.fromstring(xml_text)
        except Exception as exc:
            print(f"[WARN] Could not load sitemap {sm_url}: {exc}")
            continue

        for loc in root.iter():
            if not loc.tag.endswith("loc") or not loc.text:
                continue
            u = loc.text.strip()
            if u.endswith(".xml"):
                if u not in seen:
                    seen.add(u)
                    queue.append(u)
                continue
            low = u.lower()
            if any(bad in low for bad in EXCLUDE_PATH_HINTS):
                continue
            if any(good in low for good in INCLUDE_PATH_HINTS):
                if u not in seen:
                    seen.add(u)
                    urls.append(u)
                    if len(urls) >= max_urls:
                        return urls
    return urls


def slug_id(url: str) -> str:
    path = re.sub(r"^https?://[^/]+/", "", url).strip("/")
    slug = re.sub(r"[^a-z0-9]+", "-", path.lower()).strip("-")
    return f"pbb-{slug[:64]}"


def parse_article(url: str, today: str) -> dict | None:
    try:
        raw = fetch_text(url, timeout=15)
    except Exception:
        return None

    # Title from <h1> first, then <title>
    h1_m = re.search(r"(?is)<h1[^>]*>(.*?)</h1>", raw)
    title = clean_text(h1_m.group(1)) if h1_m else ""
    if not title:
        t_m = re.search(r"(?is)<title[^>]*>(.*?)</title>", raw)
        title = clean_text(t_m.group(1)) if t_m else ""
    title = re.sub(r"\s*\|\s*Pregnancy Birth and Baby.*$", "", title, flags=re.I).strip()
    if len(title) < 4:
        return None

    # Summary from meta description or first substantial <p>
    meta_m = re.search(r'(?is)<meta[^>]+name=["\']description["\'][^>]+content=["\'](.*?)["\']', raw)
    summary = clean_text(meta_m.group(1)) if meta_m else ""

    main_m = re.search(r"(?is)<main[^>]*>(.*?)</main>", raw) or re.search(r"(?is)<article[^>]*>(.*?)</article>", raw)
    body_html = main_m.group(1) if main_m else raw

    if len(summary) < 40:
        for p_m in re.finditer(r"(?is)<p[^>]*>(.*?)</p>", body_html):
            cand = clean_text(p_m.group(1))
            if len(cand) >= 50:
                summary = cand[:320]
                break
    if len(summary) < 25:
        return None

    # Extract up to 4 concise bullet points from <li> inside main content
    bullets: list[str] = []
    for li_m in re.finditer(r"(?is)<li[^>]*>(.*?)</li>", body_html):
        item = clean_text(li_m.group(1))
        if 20 <= len(item) <= 220 and item not in bullets:
            bullets.append(item)
            if len(bullets) >= 4:
                break

    # Build searchable tags from URL path + title words
    path_part = re.sub(r"^https?://[^/]+/", "", url).lower()
    raw_words = re.findall(r"[a-z]{3,}", f"{title.lower()} {path_part}")
    stop = {"the", "and", "for", "with", "your", "from", "that", "this", "are", "how", "what", "when", "why", "can", "you"}
    tags: list[str] = []
    for w in raw_words:
        if w not in stop and w not in tags:
            tags.append(w)
            if len(tags) >= 10:
                break

    return {
        "id": slug_id(url),
        "title": title,
        "source": "Pregnancy, Birth and Baby",
        "url": url,
        "fetchedDate": today,
        "tags": tags,
        "summary": summary[:340],
        "bullets": bullets,
        "whenToSeekHelp": "Call Pregnancy, Birth and Baby on 1800 882 436, Healthdirect on 1800 022 222, or 000 in an emergency.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Expand offline AU health knowledge base.")
    parser.add_argument("--apply", action="store_true", help="Write fetched articles to src/data/auHealthKb.json")
    parser.add_argument("--max", type=int, default=400, help="Maximum number of sitemap articles to ingest (default 400)")
    parser.add_argument("--workers", type=int, default=12, help="Concurrent fetch workers (default 12)")
    args = parser.parse_args()

    out_path = Path(__file__).resolve().parents[1] / "src" / "data" / "auHealthKb.json"
    today = dt.date.today().isoformat()

    print(f"Discovering Pregnancy, Birth and Baby articles (max {args.max})...")
    urls = discover_pbb_urls(args.max)
    print(f"Found {len(urls)} matching topic URLs.")

    fetched: list[dict] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(parse_article, u, today) for u in urls]
        for fut in concurrent.futures.as_completed(futures):
            art = fut.result()
            if art:
                fetched.append(art)

    fetched.sort(key=lambda a: a["title"].lower())
    print(f"Successfully parsed {len(fetched)} articles.")

    existing = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else []
    existing_urls = {item.get("url", "").rstrip("/").lower() for item in existing}
    by_id = {item["id"]: item for item in existing}

    added = 0
    for item in fetched:
        norm_url = item["url"].rstrip("/").lower()
        if item["id"] in by_id or norm_url in existing_urls:
            continue
        by_id[item["id"]] = item
        existing_urls.add(norm_url)
        added += 1

    merged = list(by_id.values())
    payload = json.dumps(merged, ensure_ascii=False, separators=(",", ":"))
    size_kb = len(payload.encode("utf-8")) / 1024
    print(f"Total articles: {len(merged)} (+{added} new), JSON size: {size_kb:.1f} KB")

    if not args.apply:
        print(f"Dry run complete. Pass --apply to write {out_path}.")
        return 0

    out_path.write_text(payload, encoding="utf-8")
    print(f"Wrote {len(merged)} articles to {out_path} ({size_kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
