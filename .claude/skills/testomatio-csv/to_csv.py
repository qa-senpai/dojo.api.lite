#!/usr/bin/env python3
"""Convert an intermediate JSON list of test cases into a testomat.io import CSV.

The JSON->CSV step is scripted (not hand-written) so that Python's csv module
handles all RFC-4180 quoting/escaping. Description cells routinely contain commas
and newlines (steps, expected results), which is exactly where hand-rolled CSV
breaks — let the module do it.

Usage:
    python3 to_csv.py tests.json                 # writes tests.csv next to input
    python3 to_csv.py tests.json -o out.csv      # explicit output path
    cat tests.json | python3 to_csv.py - -o out.csv

Input JSON: a list of test-case objects. Every field is optional except "title".
{
  "id":          "",                 # leave empty to let testomat.io assign
  "title":       "Filters courses by category slug",
  "status":      "automated",        # "manual" | "automated"
  "folder":      "Courses/List",     # nesting via "/"; leading slash optional
  "emoji":       "",
  "priority":    "high",             # low | normal | important | high | critical
  "tags":        ["smoke", "courses"],   # list or comma string
  "owner":       "",
  "precondition":"Two published courses are seeded",
  "steps": [
    {"action": "GET /api/courses?category=frontend", "expected": "200 OK"},
    {"action": "Read the response body", "expected": "Only frontend courses returned"}
  ],
  "description": "",                  # extra freeform markdown, appended as-is
  "labels":      "",                 # custom-field labels, comma-separated
  "issues":      ["DOJO-123"]        # Jira keys, list or comma string
}
"""
import csv
import json
import sys
from pathlib import Path

# The header row testomat.io expects, in this exact order.
COLUMNS = ["ID", "Title", "Status", "Folder", "Emoji",
           "Priority", "Tags", "Owner", "Description", "Labels", "Issues"]

PRIORITIES = {"low", "normal", "important", "high", "critical"}
STATUSES = {"manual", "automated"}


def _as_csv_list(value):
    """Tags/Issues/Labels: accept a list or an already-joined string -> 'a, b, c'."""
    if value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    return ", ".join(str(v).strip() for v in value if str(v).strip())


def build_description(tc):
    """Fold precondition + steps + expected results + freeform into markdown.

    testomat.io renders the Description column as markdown, so steps live here.
    """
    parts = []
    pre = (tc.get("precondition") or "").strip()
    if pre:
        parts.append(f"**Preconditions:**\n{pre}")

    steps = tc.get("steps") or []
    if steps:
        lines = ["**Steps:**"]
        for i, step in enumerate(steps, 1):
            if isinstance(step, str):
                lines.append(f"{i}. {step.strip()}")
                continue
            action = (step.get("action") or "").strip()
            expected = (step.get("expected") or "").strip()
            lines.append(f"{i}. {action}" if action else f"{i}.")
            if expected:
                lines.append(f"   - *Expected:* {expected}")
        parts.append("\n".join(lines))

    extra = (tc.get("description") or "").strip()
    if extra:
        parts.append(extra)

    return "\n\n".join(parts)


def to_row(tc, warnings, idx):
    title = (tc.get("title") or "").strip()
    if not title:
        warnings.append(f"row {idx}: missing required 'title' — skipped")
        return None

    status = (tc.get("status") or "").strip().lower()
    if status and status not in STATUSES:
        warnings.append(f"row {idx} ({title}): status '{status}' is not manual/automated")

    priority = (tc.get("priority") or "").strip().lower()
    if priority and priority not in PRIORITIES:
        warnings.append(f"row {idx} ({title}): priority '{priority}' not in {sorted(PRIORITIES)}")

    folder = (tc.get("folder") or "").strip().lstrip("/")

    return {
        "ID": (tc.get("id") or "").strip(),
        "Title": title,
        "Status": status,
        "Folder": folder,
        "Emoji": (tc.get("emoji") or "").strip(),
        "Priority": priority,
        "Tags": _as_csv_list(tc.get("tags")),
        "Owner": (tc.get("owner") or "").strip(),
        "Description": build_description(tc),
        "Labels": _as_csv_list(tc.get("labels")),
        "Issues": _as_csv_list(tc.get("issues")),
    }


def main(argv):
    args = [a for a in argv if a != "-o"]
    out_path = None
    if "-o" in argv:
        oi = argv.index("-o")
        try:
            out_path = argv[oi + 1]
            args = [a for i, a in enumerate(argv) if i not in (oi, oi + 1)]
        except IndexError:
            sys.exit("error: -o requires a path")

    in_path = args[0] if args else "-"

    if in_path == "-":
        raw = sys.stdin.read()
        if out_path is None:
            out_path = "-"
    else:
        raw = Path(in_path).read_text(encoding="utf-8")
        if out_path is None:
            out_path = str(Path(in_path).with_suffix(".csv"))

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        sys.exit(f"error: input is not valid JSON: {e}")

    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        sys.exit("error: JSON root must be a list of test-case objects")

    warnings = []
    rows = [r for i, tc in enumerate(data, 1) if (r := to_row(tc, warnings, i))]

    out = sys.stdout if out_path == "-" else open(out_path, "w", newline="", encoding="utf-8")
    try:
        # QUOTE_MINIMAL wraps only cells containing comma/quote/newline — testomat.io
        # reads this back as a single cell. Do not switch to a semicolon delimiter.
        writer = csv.DictWriter(out, fieldnames=COLUMNS, quoting=csv.QUOTE_MINIMAL)
        writer.writeheader()
        writer.writerows(rows)
    finally:
        if out is not sys.stdout:
            out.close()

    for w in warnings:
        print(f"warning: {w}", file=sys.stderr)
    dest = "stdout" if out_path == "-" else out_path
    print(f"wrote {len(rows)} test case(s) to {dest}", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1:])
