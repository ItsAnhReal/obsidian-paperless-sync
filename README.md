<div align="center">

# 📄 Paperless Sync

**Your paperwork, inside your second brain.**

An [Obsidian](https://obsidian.md) plugin that turns every document in your [Paperless-ngx](https://docs.paperless-ngx.com) archive into a note: metadata as properties, a link back to the original, and room for your own thoughts.

[![Obsidian](https://img.shields.io/badge/Obsidian-1.13.2%2B-7c3aed?logo=obsidian&logoColor=white)](https://obsidian.md)
[![Paperless-ngx](https://img.shields.io/badge/Paperless--ngx-compatible-17541f)](https://docs.paperless-ngx.com)
[![Desktop only](https://img.shields.io/badge/platform-desktop-informational)](#-setup)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

---

Paperless-ngx is great at storing, scanning and searching documents. Obsidian is great at connecting ideas. **Paperless Sync connects the two**: the lease agreement sits next to your moving checklist, the doctor's report links to your health notes, and every invoice from 2024 is one query away.

The PDFs stay in Paperless-ngx. Your vault only gets small, tidy notes like this one:

```yaml
---
paperless_id: 2
paperless_title: "Electricity bill March 2024"
paperless_url: https://paperless.example.com/documents/2/details
paperless_correspondent: City Power
paperless_document_type: Invoice
paperless_tags:
  - Inbox
  - Home
paperless_created: 2024-03-15
paperless_added: 2024-03-16
paperless_modified: 2024-03-18
paperless_field_amount: EUR84.50
---
[Open in Paperless](https://paperless.example.com/documents/2/details)

Write anything you like below. The plugin never touches it.
```

## ✨ What you get

|  |  |
| --- | --- |
| 🗂️ **One note per document** | Title, correspondent, type, tags, dates, ASN, storage path and custom fields as real Obsidian properties. |
| 🔎 **Search from Obsidian** | Search the full text of Paperless-ngx from the command palette and open the note or insert a link to it. Documents without a note get one on the spot. |
| 🏷️ **Choose what syncs** | Sync only documents with certain tags, or skip documents tagged `private`. |
| 💬 **Paperless-ngx notes** | Optionally keep the notes you write on a document in Paperless-ngx in its Obsidian note. |
| 🔗 **Links, not copies** | Each note links to the original in Paperless-ngx. Turn on *link metadata* and correspondents and document types become `[[links]]` with their own backlinks. |
| 🔍 **Query your paperwork** | Filter and sort with Bases, Dataview or plain search, like any other note. |
| ✍️ **Your notes stay yours** | Only the `paperless_*` properties are managed. Text you write and properties you add are never overwritten. |
| 🔐 **Text only when you say so** | Document text stays in Paperless-ngx by default. Bring it in for tagged documents only, or for all of them. |
| 🚚 **Move and rename freely** | Notes are matched by `paperless_id`, not by path. Reorganize your vault however you want. |
| 🛡️ **Read-only and safe** | Only `GET` requests. Nothing in Paperless-ngx is ever changed, and no note is ever deleted. |
| 🤫 **Quiet by design** | A sync that finds nothing new writes nothing, so iCloud, Obsidian Sync and git stay calm. |
| ⏱️ **Set and forget** | Syncs at startup and on an interval you choose. |

## 🔍 A taste of what's possible

All invoices, newest first, with the amount from a custom field:

````markdown
```dataview
TABLE paperless_correspondent AS "From", paperless_created AS "Date", paperless_field_amount AS "Amount"
FROM "Paperless"
WHERE paperless_document_type = "Invoice"
SORT paperless_created DESC
```
````

Everything still waiting in your inbox:

````markdown
```dataview
LIST FROM "Paperless" WHERE contains(paperless_tags, "Inbox")
```
````

The same works without any plugin in a **Base**: filter on `paperless_document_type` or `paperless_tags` and add the columns you want.

## 🧭 How it works

```mermaid
flowchart LR
    P[("Paperless-ngx")] -- "read-only API" --> S["Paperless Sync<br/>(Obsidian desktop)"]
    S -- "create / update properties" --> V["📁 Your vault<br/>Paperless/"]
    V -- "iCloud, Obsidian Sync, Syncthing…" --> M["📱 Phone & other devices"]
```

- **New document** → a new note is created from your file name and note templates.
- **Changed document** → only the `paperless_*` properties are updated, plus the document text section if you [opted the document in](#-document-text-for-selected-documents).
- **Deleted document** → the note stays and gets `paperless_missing: true`. If the document comes back, the flag goes away. **Show notes of removed documents** lists these notes and can move them into an archive folder.

## 🚀 Setup

> [!NOTE]
> Paperless Sync runs on **Obsidian 1.13.2 or newer on desktop** (macOS, Windows, Linux). The notes are ordinary Markdown files, so they still reach your phone with the rest of your vault.

1. **Install** the plugin and enable it.
2. **Get a token:** in Paperless-ngx, open **My Profile** and copy the API token.
3. **Connect:** in Obsidian, open **Settings → Paperless Sync** and enter your server address, for example `https://paperless.example.com`.
4. **Store the token:** under **API token**, create a secret that holds it.
5. Click **Test connection**, then **Sync now**. 🎉

> [!TIP]
> Use a dedicated Paperless-ngx user with **View** permission for documents, tags, correspondents, document types, storage paths and custom fields. If one of the lists other than documents isn't readable, the sync still runs and leaves those properties as they are.

> [!IMPORTANT]
> The token lives in Obsidian's secret storage on your device. It is never written to the vault and never synced. Enter it on each device that should sync.

## ⚙️ Settings

<details>
<summary><b>All settings</b></summary>

| Setting | What it does |
| --- | --- |
| Server address | Address of your Paperless-ngx instance. |
| API token | The secret that holds your API token. |
| Folder | Where new notes are created. Default: `Paperless`. |
| File name | Template for new notes. Default: `{{created}} {{title}}`. Use `/` for subfolders. |
| Note text | Template for the text of new notes. |
| Rename notes when the title changes | When a document gets a new title, renames its note to match the file name template. Only notes that still have the name the plugin gave them are renamed, inside their folder; links are updated. Off by default. |
| Link correspondents and document types | Writes them as `[[links]]`, so each can have its own note with backlinks. |
| Document text | Which documents get their text in a collapsed section of their note: none (default), only those with the document text tag, or all. |
| Document text tag | The tag that selects documents when **Document text** is set to tagged documents only, for example `obs-sync`. |
| Include Paperless-ngx notes | Keeps the notes written on each document in Paperless-ngx in a collapsed section of its note. Off by default; turning it off removes the sections again. |
| Include custom fields | Adds custom fields as `paperless_field_<name>` properties. |
| Only documents with these tags | Comma separated tags. If set, only documents with one of them get a note. |
| Skip documents with these tags | Comma separated tags. Documents with one of them get no note, and existing notes are no longer updated. |
| Sync automatically on this device | Syncs at startup and at the interval. Stored per device. On by default. |
| Sync interval | Minutes between automatic syncs. `0` syncs at startup only. |
| Address for links | Base address for document links, if it differs from the server address. |
| Extra properties | One `key: template` per line, added to every note and kept up to date, for example `source: paperless` or `source_link: {{url}}`. Same variables as the file name plus `{{url}}`; never the document text. Keys starting with `paperless_` are ignored. |
| Folder for removed documents | Where notes of removed documents are moved. Default: `Removed` inside the notes folder. |

</details>

<details>
<summary><b>Template variables</b></summary>

File name and note text: `{{title}}`, `{{id}}`, `{{created}}`, `{{created_year}}`, `{{created_month}}`, `{{correspondent}}`, `{{document_type}}`, `{{storage_path}}`, `{{asn}}`.

Note text only: `{{url}}` and `{{content}}` (the document's full text).

Example: `{{created_year}}/{{correspondent}}/{{created}} {{title}}` sorts notes into folders by year and sender.

</details>

## ⌨️ Commands

| Command | What it does |
| --- | --- |
| Sync now | Syncs all documents. |
| Sync this note | Syncs only the document of the open note. |
| Open document in Paperless-ngx | Opens the document of the open note in your browser. |
| Search documents | Searches the full text of Paperless-ngx and opens the note of the document you pick, creating it if needed. |
| Insert link to document | Like search, but inserts a link to the note at the cursor. |
| Show notes of removed documents | Lists notes whose document is gone from Paperless-ngx and moves them into the folder for removed documents. Links to them are updated. |

Give the ones you use often a hotkey under **Settings → Hotkeys**.

## 📝 Document text in your notes

Most paperwork doesn't belong in a vault that is synced to the cloud or read by other tools. So document text stays out unless you choose otherwise under **Document text**:

- **Do not sync** (default): no document text reaches the vault.
- **Only documents with the tag below**: set **Document text tag**, for example to `obs-sync`, and give that tag to the documents you want in Paperless-ngx.
- **All documents**: every note gets its document's text.

Those notes get a collapsed section at the end:

```markdown
%% paperless-content start 2024-03-16T09:30:00.000000+01:00 %%
> [!quote]- Document text
> Your payment for March 2024 is EUR 84.50.
%% paperless-content end %%
```

- The section is replaced when the document changes in Paperless-ngx, so edits inside it are lost. Write your own notes above or below it.
- Text is only downloaded for documents that qualify, and only again after they changed. The start line remembers which version the section holds.
- When a document no longer qualifies, for example because you removed its tag, the next sync removes the section from its note. Switching to **Do not sync** removes all sections.
- In the tagged mode, note texts are left as they are while the tag field is empty or the API user may not read tags.

## 🏷️ Choosing what syncs

By default every document gets a note. Use **Only documents with these tags** to sync a selection, for example `Steuer, Wohnung`, and **Skip documents with these tags** to keep some out, for example `private`. A document with a skipped tag is never synced, even if it also has an included tag. Search hides skipped documents too.

Notes that already exist for a skipped document stay where they are. They are no longer updated and are not flagged as removed. If a filter names a tag that doesn't exist in Paperless-ngx, the sync result says so. If the API user may not read tags, the sync stops instead of guessing.

## 💬 Paperless-ngx notes

Turn on **Include Paperless-ngx notes** and the notes written on a document in Paperless-ngx appear in a collapsed section of its note, oldest first, with date and author:

```markdown
%% paperless-notes start %%
> [!note]- Paperless notes
> **2024-03-15, anh**
> Paid the deposit.
%% paperless-notes end %%
```

It is updated on every sync and removed when the document has no notes left. Turning the setting off removes the sections from all notes on the next sync.

## 💡 Good to know

**Several devices, one vault?** Turn on **Sync automatically on this device** on one device only, for example the computer that is always on. The others get the notes through your vault sync. If two devices create a note for the same new document at the same moment, you may get a duplicate. The sync result names it, and you can delete one of the two.

**Limitations**

- File names are set when a note is created. If a title changes later, `paperless_title` is updated but the file keeps its name.
- `{{content}}` in the note template is filled in once, when the note is created. Use the **Document text** setting for text that stays up to date.
- Links in the note text, such as the default `[Open in Paperless]({{url}})`, are not rewritten when the server address changes. `paperless_url` always has the current link.
- Document links in custom fields are written as document IDs.

## 🔒 Privacy

The plugin talks to exactly one server: the Paperless-ngx instance you configure. It reads document metadata and, if you turn it on, document text. It contacts no other service and collects no telemetry.

## 🛠️ Development

```bash
npm install
npm run dev        # build in watch mode
npm run validate   # lint, test and build
npm run mock       # mock Paperless-ngx API on http://127.0.0.1:8765, token "dev-token"
```

Copy `main.js` and `manifest.json` to `<vault>/.obsidian/plugins/paperless-sync/` to try a build. The mock server serves `dev/mock-data.json` and rereads it on every request, so you can edit documents while Obsidian is running.

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to get started.

## 📜 License

[MIT](LICENSE). Not affiliated with Obsidian or Paperless-ngx, just a fan of both.
