---
name: testomatio-csv
description: Transform test documentation (test plans, test-case docs, checklists, feature/spec files, or a described set of cases) into a CSV file ready to import into testomat.io. Use whenever the user wants to export, convert, or generate test cases for testomat.io CSV/XLSX import.
---

# Test documentation → testomat.io CSV

Turn any test documentation into a CSV that imports cleanly into testomat.io via
**Import → From CSV/XLSX**. Docs: https://docs.testomat.io/project/import-export/import/import-tests-from-csv-xlsx/

## Do NOT hand-write the CSV

Description cells contain multi-line steps, commas, and quotes — hand-rolled CSV breaks there.
Extract test cases into an intermediate **JSON array**, then run [to_csv.py](to_csv.py), which
uses Python's `csv` module to handle all quoting/escaping. This is the whole point of the skill.

## Workflow

1. **Find the source.** The user may point to a markdown test plan, a checklist, `.feature`
   files, existing Playwright/spec files, a Confluence page, or just describe cases in chat. Read
   it. If nothing is given, ask what to convert.
2. **Extract each test case** into the JSON shape below. One object per test case. Infer
   `folder`, `priority`, `tags`, and `status` from the source; leave `id` empty.
3. **Write the JSON** to `scratchpad/testomatio-tests.json` (use your scratchpad dir).
4. **Run the converter:**
   ```bash
   python3 .claude/skills/testomatio-csv/to_csv.py scratchpad/testomatio-tests.json -o testomatio-import.csv
   ```
   It prints a per-row warning for any invalid priority/status and skips rows missing a title.
5. **Verify** the output (see checklist) and tell the user the file path + row count. Do not
   upload anything — the user imports it in the testomat.io UI.

## Intermediate JSON schema

`title` is the only required field; omit or leave `""` for anything unknown.

```json
[
  {
    "id": "",
    "title": "Filters courses by category slug",
    "status": "automated",
    "folder": "Courses/List",
    "emoji": "",
    "priority": "high",
    "tags": ["smoke", "courses"],
    "owner": "",
    "precondition": "Two published courses are seeded",
    "steps": [
      { "action": "GET /api/courses?category=frontend", "expected": "200 OK" },
      { "action": "Read the response body", "expected": "Only frontend courses returned" }
    ],
    "description": "",
    "issues": ["DOJO-123"],
    "labels": ""
  }
]
```

## Column reference (what the CSV must contain)

The script emits exactly this header, in this order:

`ID, Title, Status, Folder, Emoji, Priority, Tags, Owner, Description, Labels, Issues`

| Column | Required | Source field | Notes |
|--------|----------|--------------|-------|
| ID | no | `id` | Leave empty; testomat.io assigns IDs on import. |
| Title | **yes** | `title` | Test-case name, one per row. |
| Status | no | `status` | `manual` or `automated` only. |
| Folder | no | `folder` | Suite path; nest with `/` → `Courses/List/Filtering`. |
| Emoji | no | `emoji` | Optional. |
| Priority | no | `priority` | One of `low`, `normal`, `important`, `high`, `critical`. |
| Tags | no | `tags` | List or comma string → `smoke, courses`. |
| Owner | no | `owner` | Optional. |
| Description | no | `precondition` + `steps` + `description` | Markdown; the script composes it. |
| Labels | no | `labels` | Custom-field labels, comma-separated. |
| Issues | no | `issues` | Jira keys (e.g. `DOJO-123`), comma-separated. |

## How steps map

testomat.io renders **Description** as markdown, so steps and expected results live there. The
script folds them into:

```
**Preconditions:**
<precondition>

**Steps:**
1. <action>
   - *Expected:* <expected>
2. ...

<freeform description>
```

For BDD projects testomat.io reads Precondition→Given, Step→When, Expected→Then; the same
Description structure imports correctly.

## Extraction guidance

- **One row per test case**, not per feature. A feature with 5 scenarios → 5 rows.
- **Folder** = the doc's section/feature heading. Mirror the doc hierarchy with `/`.
- **Priority**: map words like *blocker/must* → `critical`/`high`, *nice-to-have* → `low`;
  only use the five allowed values, else leave blank.
- **Status**: `automated` if a spec/test already exists for it, otherwise `manual`.
- **Tags**: pull `@smoke`/`@regression`-style annotations; strip the leading `@`.
- Don't invent steps the doc doesn't state — a title-only row is valid.

## Verify before handing off

- [ ] Header row is exactly the 11 columns above, in order.
- [ ] Row count == number of test cases (script prints it; check stderr warnings).
- [ ] Multi-line Description cells are wrapped in quotes in the raw file
      (`sed -n '2p' testomatio-import.csv` — a quoted cell starts with `"`).
- [ ] Every Priority/Status value is from the allowed set (no warnings printed).
- [ ] Open the CSV once to confirm columns didn't shift.
