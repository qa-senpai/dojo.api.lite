# Backlog — import instructions

Three renderings of the same backlog (10 epics, 43 stories, 168 points). Pick the one matching your import path.

| File | Use for |
| --- | --- |
| `dojo-api-backlog.csv` | Bulk import into Jira, or into Confluence via a CSV/table app |
| `dojo-api-backlog.confluence.xhtml` | Confluence storage format — one ready-made page with macros |
| `dojo-api-backlog.md` | Copy-paste into the Confluence Cloud editor, or reading in the repo |

## Confluence Cloud — UI, no API token (fastest)

1. **Create** → **Blank page**, pick the space.
2. Open `dojo-api-backlog.md` in any text editor, select all, copy.
3. Click into the page body and paste (`Cmd+V`).

The Cloud editor converts pasted Markdown on the fly — headings, tables, lists and code spans all come through. Collapsible `expand` sections do not; everything renders flat. If the paste lands as plain text instead, the site has that conversion disabled — use the REST call below.

## Confluence Cloud — CSV as a native table (UI)

1. Open `dojo-api-backlog.csv` in Excel, Numbers or Google Sheets.
2. Select the range, copy.
3. Paste into a Confluence page — it becomes a real Confluence table.

Good when you want a sortable backlog grid rather than a formatted document.

> **Note:** `dojo-api-backlog.confluence.xhtml` has no UI import path. Confluence Cloud can *display* storage format (`•••` → **View storage format**) but not accept a paste of it. That file is for the REST API only.

## Confluence Cloud — REST API (exact rendering, keeps macros)

```bash
curl -u "$EMAIL:$API_TOKEN" -X POST \
  "https://<your-site>.atlassian.net/wiki/api/v2/pages" \
  -H 'Content-Type: application/json' \
  -d "$(jq -n --arg body "$(cat dojo-api-backlog.confluence.xhtml)" \
        --arg space "<SPACE_ID>" --arg parent "<PARENT_PAGE_ID>" \
        '{spaceId:$space, parentId:$parent, status:"current",
          title:"Dojo API — Lite: Feature Backlog",
          body:{representation:"storage", value:$body}}')"
```

The XHTML uses `info`, `toc`, `status` and `expand` macros — all standard, no app required.

## Jira — CSV import

**Settings → System → External System Import → CSV.** Suggested field mapping:

| CSV column | Jira field |
| --- | --- |
| Key | Issue key (or leave unmapped to auto-generate) |
| Type | Issue Type |
| Epic | Epic Link / Parent |
| Title | Summary |
| User Story | Description |
| Acceptance Criteria | Description (append) or a custom field |
| Priority | Priority |
| Story Points | Story point estimate |
| Dependencies | Linked Issues → "depends on" |
| Labels | Labels |
| Status | Status |

Priority values are Jira's defaults (`Highest`/`High`/`Medium`/`Low`). Multi-line cells are RFC 4180 quoted — enable multi-line support in the importer if prompted.

## Regenerating

`dojo-api-backlog.csv` is the source of truth. The `.confluence.xhtml` and `.md` files are generated from it — edit the CSV, then regenerate rather than editing the derived files.
