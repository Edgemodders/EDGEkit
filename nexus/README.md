# EDGEkit on Nexus Mods

The source of EDGEkit's Nexus Mods page lives here, so updates are edits in the repo, not in Nexus's text box.

| File | What it is |
|---|---|
| `description.bbcode` | The page's description, in Nexus's BBCode. Paste the whole file into the description field (the editor's source mode, or switch to BBCode) |
| `README.md` | This page: the other fields of the Nexus form, and how to update |
| `nexus.json` | The page (35192), its internal mod id and main file, how a release uploads (`upload`), and the hash of the description last pulled. Made by `node ../EDGErepo/tools/nexus/nexus.mjs pull` |

## The Nexus form

| Field | Value |
|---|---|
| Mod name | EDGEkit |
| Version | The release version, from `version.json` (1.140.1 is the first, released on GitHub on 2026-10-22; 1.140.2 on 2026-10-26; 1.140.3 on 2026-11-01; 1.140.4 and 1.140.5 on 2026-11-04; 1.140.6 on 2026-11-12) |
| Category | Utilities, or Modders Resources and Tutorials (check the list for Cyberpunk 2077 when creating the page) |
| Brief overview | One editor for Cyberpunk 2077 modding, with every EDGE tool built in: game files, mods, materials, sounds, saves, quests, quickhacks, props and maps. A build of Code - OSS for Windows, with a HUD theme. (255 characters at most; changed by hand on Nexus, as its API does not take it. The owner kept the one on Nexus, 2026-12-18) |
| Author | Edgemodders |
| Language | English |
| Primary image | The one on Nexus stays (the owner, 2026-12-18: the page is fine as it is, EDGEkit not being a game mod). `docs/assets/brand/nexus-social.png` (1280 x 640) is ready if it is ever replaced by hand. The banner (`docs/assets/brand/nexus-banner.png`) is at the top of the description, loaded from `main`: a change to it shows on Nexus as soon as it is pushed |
| Requirements | None to install EDGEkit itself. In the requirements section: REDnode for the in-game features, once it has a Nexus page |
| Permissions | MIT: open source, free to modify and redistribute with the license notice. Bundled third-party parts keep their own licenses (listed in the app's third-party notices) |
| Tags | Utility, modders resource, tools |

The page is a private draft on Nexus (owner's decision, 2026-10-13) and is published only when EDGEkit and its extensions are complete. Before publishing, replace the STATUS box with download and install steps. Releases upload the installer and set the version themselves (below).

## Updating the page

The release workflow keeps the page, as REDnode's does, with the Nexus tool shared in [EDGErepo](https://github.com/Edgemodders/EDGErepo): the workflow clones it at the tag `v1`, and the commands below need it checked out beside this repo (`../EDGErepo`). Change it there. With **Make a release** and **Update Nexus Mods** ticked, after the GitHub release and the update manifest it:

| Step | What |
|---|---|
| The file | Zips `EDGEkitSetup-<version>.exe` with a README.txt into `EDGEkit-<version>.zip` (`tools/nexus-zip.mjs`; Nexus checks every upload as an archive) and uploads it as the main file's new version, the old one archived. Mod manager download off: EDGEkit is not a game mod |
| The changelog | The short summary in the `<!-- nexus` comment under the version's heading in `CHANGELOG.md` (one change a line, `New:`, `Changed:`, `Fixed:` ..., at most 120 characters), then a Full changelog link (`tools/nexus-notes.mjs`; EDGErepo's README, "Nexus changelogs") |
| The description | Pushes `description.bbcode`, only when the live one is the one last pulled or the one the previous release pushed |

Before building, it checks the page and stops if the description was changed on Nexus since (pictures added by hand, say). Then:

1. `node ../EDGErepo/tools/nexus/nexus.mjs pull`: the live description into `description.bbcode`, and the ids and hash into `nexus.json`.
2. Merge with `git diff`: keep what was added on Nexus, and the repo's newer text. Commit, push, and run the release again.

| Command | What |
|---|---|
| `node ../EDGErepo/tools/nexus/nexus.mjs status` | The page's version, the main file's versions, and whether the description changed on Nexus |
| `node ../EDGErepo/tools/nexus/nexus.mjs check --version <v>` | What a release would do, and whether it may. Read only |
| `node ../EDGErepo/tools/nexus/nexus.mjs release --version <v> --zip build/release/EDGEkit-<v>.zip --notes <file>` | What the workflow runs. If its Nexus step fails after the release: download the release's installer into `build/release`, run `node tools/nexus-zip.mjs` and `node tools/nexus-notes.mjs --out <file>`, then this. It skips what is already done |

The key: on the dev PC `%APPDATA%\Edgemodders\nexus-key.txt`, encrypted for the owner's Windows user (see EDGErepo's `tools/nexus/api.mjs`); in CI the organization's `NEXUS_KEY` secret.

The first pull (2026-10-26) found the page at 1.140.1, its main file uploaded by hand, and screenshots added on Nexus; they are in `description.bbcode` now.

**Nothing about a paid service** (the owner, 2026-12-17; REDcode's `CLAUDE.md` has the rule): no names, prices or keys, and no feature that needs one, in the description, the changelog summaries or the images. Leave such a feature off the page whole. `node tools/nexus-words.mjs nexus/description.bbcode` checks the text, and a release run that updates Nexus stops on it (a copy of REDcode's, the one list for every Edgemodders repo: copy it again when it changes there, never edit it here); look at the images yourself. The wiki, the docs and the README still say what a feature needs.

Keep these in step with the repo's status (README, docs/index.md):

| Where in the description | Update when |
|---|---|
| The STATUS box near the top | Each phase that changes what a user can do, and each release. Since 1.140.1 it points at the GitHub release; replace that with install steps for the Nexus file once the installer is uploaded here |
| "What you get" | A bundled extension changes, for example REDagent's editor panel (its phase C6) lands |
| The roadmap list | Each phase; the current phase is marked in cyan (`[color=#19f3ff]Next[/color]`) |
| "The EDGE platform" | A tool's status changes in its own repo |

## BBCode used

Nexus's BBCode has no tables or Markdown, so the page uses only: `[b]`, `[i]`, `[size=2..5]`, `[color=#hex]`, `[center]`, `[quote]`, `[line]`, `[list]` with `[*]`, `[url=...]` and `[img]`. Images are linked from this repo's `main` branch on GitHub, so they must stay at their paths. The colours are the house palette: yellow `#fcee0a` for headings, cyan `#19f3ff` for highlights.

Check the tags balance before pasting:

```
node tools/check-bbcode.mjs nexus/description.bbcode
```
