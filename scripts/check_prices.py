"""Daily Australian retailer price checker for Baby Tracker.

Standard library only (Python 3.12). Dry-run by default; pass --apply to write updates to Supabase.
Also keeps the Supabase free-tier project awake when run daily via GitHub Actions.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import urllib.request

JSON_LD_PRICE = re.compile(r'"price"\s*:\s*"?(\d{1,4}(?:\.\d{1,2})?)"?')
FALLBACK_PRICE = re.compile(r"\$\s?(\d{1,4}\.\d{2})")


def extract_aud_price(html_text: str) -> float | None:
    # Prefer structured JSON-LD product price over arbitrary dollar strings on the page
    ld = JSON_LD_PRICE.search(html_text)
    if ld:
        return float(ld.group(1))
    fb = FALLBACK_PRICE.search(html_text)
    if fb:
        return float(fb.group(1))
    return None


def check_url(url: str, timeout: int = 15) -> float | None:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 BabyTrackerPriceCheck/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = resp.read().decode("utf-8", errors="ignore")
    return extract_aud_price(body)


def supabase_request(url: str, service_key: str, method: str = "GET", payload: object | None = None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    }
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else None


def main() -> int:
    parser = argparse.ArgumentParser(description="Check tracked AU retailer prices.")
    parser.add_argument("--url", help="Single product URL to test")
    parser.add_argument("--baseline", type=float, default=0.0, help="Baseline AUD price to compare")
    parser.add_argument("--apply", action="store_true", help="Write updates to Supabase sync_records")
    args = parser.parse_args()

    if args.url:
        price = check_url(args.url)
        print(f"Detected price: {price} (baseline: {args.baseline})")
        if price is not None and args.baseline > 0 and price < args.baseline:
            print("ALERT: Price is below baseline!")
        return 0

    supabase_url = os.environ.get("SUPABASE_URL")
    service_key = os.environ.get("SUPABASE_SERVICE_KEY")
    if not supabase_url or not service_key:
        print("SUPABASE_URL / SUPABASE_SERVICE_KEY not set; dry-run complete.")
        return 0

    endpoint = f"{supabase_url.rstrip('/')}/rest/v1/sync_records?record_type=eq.shopItems&deleted=eq.false"
    rows = supabase_request(endpoint, service_key) or []
    print(f"Fetched {len(rows)} tracked shopItems from Supabase (keeps free tier awake).")

    now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
    updates = []
    for row in rows:
        item = row.get("payload") or {}
        listings = item.get("listings") or (
            [{"id": "primary", "store": item.get("store", "Store"), "productUrl": item.get("productUrl"), "currentPriceAud": item.get("currentPriceAud", 0)}]
            if item.get("productUrl")
            else []
        )
        changed = False
        for ls in listings:
            prod_url = ls.get("productUrl")
            if not prod_url:
                continue
            try:
                detected = check_url(prod_url)
                if detected is not None:
                    ls["currentPriceAud"] = detected
                    ls["lastCheckedUtc"] = now_iso
                    changed = True
                    flag = " [DEAL!]" if detected < float(item.get("baselinePriceAud", 0)) else ""
                    print(f"[OK] {item.get('name')} @ {ls.get('store')}: ${detected:.2f}{flag}")
            except Exception as exc:
                print(f"[WARN] Skipped {item.get('name')} @ {ls.get('store')}: {exc}")

        if changed and listings:
            cheapest = min(listings, key=lambda x: float(x.get("currentPriceAud", 999999)))
            item["listings"] = listings
            item["currentPriceAud"] = cheapest["currentPriceAud"]
            item["store"] = cheapest.get("store", item.get("store"))
            item["lastCheckedUtc"] = now_iso
            item["updatedAt"] = now_iso
            updates.append({**row, "payload": item, "updated_at": now_iso})

    if args.apply and updates:
        upsert_url = f"{supabase_url.rstrip('/')}/rest/v1/sync_records"
        supabase_request(upsert_url, service_key, method="POST", payload=updates)
        print(f"Updated {len(updates)} tracked items in Supabase.")
    else:
        print(f"Dry run complete ({len(updates)} price updates ready). Pass --apply to write.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
