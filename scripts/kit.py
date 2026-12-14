"""Baby Tracker agentic-build-lifecycle kit tool (start / verify / release).

Standard library only (Python 3.12). Logs full output to logs/verify.log.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOGS_DIR = ROOT / "logs"
SECRET_PATTERN = re.compile(r"(eyJhbGciOiJIUzI1Ni|sk_live_|AIzaSy[0-9A-Za-z_-]{30,}|SUPABASE_SERVICE_KEY\s*=\s*['\"][^'\"]+)")
DEV_JARGON_PATTERN = re.compile(r"(?<!import\.meta\.env\.)VITE_SUPABASE_")
SKIP_DIRS = {"node_modules", "dist", ".git", "logs", "playwright-report", "test-results"}


def run_cmd(cmd: list[str], env: dict[str, str] | None = None) -> tuple[int, str]:
    proc = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True, shell=(os.name == "nt"))
    return proc.returncode, (proc.stdout or "") + (proc.stderr or "")


def node_env() -> dict[str, str]:
    env = os.environ.copy()
    node_dir = r"C:\Program Files\nodejs"
    if node_dir not in env.get("PATH", ""):
        env["PATH"] = f"{node_dir};{env.get('PATH', '')}"
    return env


def check_secrets() -> tuple[bool, str]:
    code, diff = run_cmd(["git", "diff", "HEAD", "--", ".", ":!scripts/kit.py"])
    if code != 0:
        return True, "secrets: skipped (no HEAD commit yet)"
    if SECRET_PATTERN.search(diff):
        return False, "FAIL secrets: potential secret/token found in git diff!"
    return True, "PASS secrets"


def check_diff_size() -> tuple[bool, str]:
    code, stat = run_cmd(["git", "diff", "--shortstat"])
    if code != 0 or not stat.strip():
        return True, "PASS diff-size (0 changes)"
    m = re.search(r"(\d+) insertion", stat)
    added = int(m.group(1)) if m else 0
    if added > 400:
        return True, f"WARN diff-size: +{added} lines (limit 400)"
    return True, f"PASS diff-size (+{added} lines)"


def check_no_dev_jargon() -> tuple[bool, str]:
    hits: list[str] = []
    features_dir = ROOT / "src" / "features"
    if features_dir.exists():
        for path in sorted(features_dir.rglob("*.tsx")):
            text = path.read_text(encoding="utf-8", errors="replace")
            for idx, line in enumerate(text.splitlines(), 1):
                if DEV_JARGON_PATTERN.search(line):
                    rel = path.relative_to(ROOT).as_posix()
                    hits.append(f"{rel}:{idx}")
    if hits:
        sample = ", ".join(hits[:5])
        extra = f" (+{len(hits) - 5} more)" if len(hits) > 5 else ""
        return False, f"FAIL no-dev-jargon: found env/dev jargon in UI ({sample}{extra})"
    return True, "PASS no-dev-jargon"


def check_no_em_dash() -> tuple[bool, str]:
    hits: list[str] = []
    targets: list[Path] = []
    for path in ROOT.rglob("*.md"):
        if any(part in SKIP_DIRS for part in path.parts):
            continue
        targets.append(path)
    features_dir = ROOT / "src" / "features"
    if features_dir.exists():
        targets.extend(features_dir.rglob("*.tsx"))
    for path in sorted(targets):
        text = path.read_text(encoding="utf-8", errors="replace")
        for idx, line in enumerate(text.splitlines(), 1):
            if "\u2014" in line:
                rel = path.relative_to(ROOT).as_posix()
                hits.append(f"{rel}:{idx}")
    if hits:
        sample = ", ".join(hits[:5])
        extra = f" (+{len(hits) - 5} more)" if len(hits) > 5 else ""
        return False, f"FAIL no-em-dash: found em dash in docs/UI ({sample}{extra})"
    return True, "PASS no-em-dash"


def cmd_verify() -> int:
    LOGS_DIR.mkdir(exist_ok=True)
    log_lines: list[str] = []
    failures: list[str] = []
    warnings: list[str] = []

    for ok, msg in [check_secrets(), check_diff_size(), check_no_dev_jargon(), check_no_em_dash()]:
        log_lines.append(msg)
        if not ok:
            failures.append(msg)
        elif msg.startswith("WARN"):
            warnings.append(msg)

    env = node_env()
    for name, cmd in [("unit-sim", ["npm", "test"]), ("typecheck-build", ["npm", "run", "build"])]:
        code, out = run_cmd(cmd, env=env)
        log_lines.append(f"=== {name} (exit {code}) ===\n{out}")
        if code != 0:
            failures.append(f"FAIL {name} (exit {code})")

    (LOGS_DIR / "verify.log").write_text("\n".join(log_lines), encoding="utf-8")

    for w in warnings:
        print(w)
    for f in failures:
        print(f)
    if not failures:
        print("VERIFY PASS (full log: logs/verify.log)")
        return 0
    print("VERIFY FAILED (see logs/verify.log)")
    return 1


def cmd_start() -> int:
    code, status = run_cmd(["git", "status", "--porcelain"])
    dirty = [line for line in status.splitlines() if line.strip()]
    print(f"Git dirty files: {len(dirty)}")
    if dirty:
        print("WARN: working tree has uncommitted changes.")

    backlog = (ROOT / "BACKLOG.md").read_text(encoding="utf-8") if (ROOT / "BACKLOG.md").exists() else ""
    top = [l for l in backlog.splitlines() if re.match(r"^\d+\.\s", l)][:3]
    print("Top backlog:")
    for item in top:
        print(f"  {item}")

    return cmd_verify()


def cmd_release(mode: str) -> int:
    if cmd_verify() != 0:
        print("Release refused: verify failed.")
        return 1
    print(f"Release checks passed ({mode}). Ready to commit/tag.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Baby Tracker build kit tool.")
    parser.add_argument("action", choices=["start", "verify", "release"])
    parser.add_argument("--tools", action="store_true")
    parser.add_argument("--docs", action="store_true")
    args = parser.parse_args()

    if args.action == "start":
        return cmd_start()
    if args.action == "verify":
        return cmd_verify()
    mode = "tools" if args.tools else "docs" if args.docs else "app"
    return cmd_release(mode)


if __name__ == "__main__":
    raise SystemExit(main())
