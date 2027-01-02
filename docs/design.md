# EDGE<span class="y">kit</span> design

EDGEkit is the Edgemodders editor: a build of Code - OSS, the open-source core of VS Code, with Edgemodders branding and every EDGE tool built in. A modder installs one app and gets REDcode's editors, the REDnode HUD theme, EDGEdeck's mod manager, EDGEmat, EDGEwave and Redscript IDE, with no extension hunting, and Claude Code on the first start. REDagent's editor view joins when it exists (its phase C6, not started).

**Status (2026-10-24): EDGEkit 1.140.1, the first release, was published on 2026-10-22.** K0 was decided on 2026-10-15 and K1 done on 2026-10-18. K2 was done on 2026-12-05, when the user reviewed the onboarding and Welcome text. K3 was done on 2026-10-21. K4 is under way: the release workflow, updates and the first release are done; extension pack 0.3.0 (with EDGEmat and EDGEwave) is built and not yet published, and a real **Restart to Update** from an installed release has not been seen yet. Claude Code for EDGE (below) is built for the next release. K5 has not started. The roadmap table is on the [docs home](index.html).

## What EDGEkit is, and is not

| It is | It is not |
|---|---|
| A packaging of Code - OSS: branding in `product.json`, icons, a default theme, bundled extensions, Open VSX as the extension registry. The VSCodium pattern | A deep fork of the VS Code workbench. Every EDGE feature stays an extension, so it also works in ordinary VS Code |
| The home of REDcode's planned phase C7 Brand, which moves here | The home of the extensions themselves: they stay in REDcode, REDagent and the other tool repos |
| MIT, like Code - OSS | A place for GPL code: REDbridge stays a separate process, as REDcode's license model requires |

REDcode's design ([Decision 1: how much of VS Code to fork](https://edgemodders.github.io/REDcode/design.html)) chose this: extensions first, a minimal branded fork at the end, because nothing in the extensions changes between the two.

## Facts that shape the design

| Fact | Consequence |
|---|---|
| The Microsoft Marketplace may be used only by Microsoft's own VS Code products | EDGEkit points its extension gallery at [Open VSX](https://open-vsx.org/), as VSCodium and other forks do. The user read the current terms on 2026-10-15 (sources in the K0 decisions) |
| Some Microsoft extensions (for example C# Dev Kit, Pylance, Remote Development, Live Share) are licensed for Microsoft's products only | EDGEkit does not bundle or advertise them. Modders who need them use VS Code with the EDGE extensions instead |
| "Visual Studio Code" and its logo are Microsoft trademarks | EDGEkit uses its own name and icon everywhere: window titles, installer, file associations, data folders. "Built on Code - OSS" is a plain description. Extensions listed on the Marketplace may say "*Name* for Visual Studio Code", the standard convention (K0 decisions) |
| The Redscript IDE extension (`jac3km4.redscript-ide-vscode`) is on the Marketplace only, not on Open VSX (REDcode C0, 2026-10-11). It, its language server (`jac3km4/redscript-ide`) and the compiler are all MIT (checked 2026-10-13) | EDGEkit may bundle it, with its copyright and license notice. Its newest VSIX on GitHub (0.2.2) is older than its source (0.3.4), so EDGEkit builds it from source. The user is telling its author and asking about Open VSX |
| Code - OSS builds need its own toolchain: the Node version in its `.nvmrc`, Python, and Visual Studio's C++ build tools for native modules, and many GB of disk | K1 proves the build on this PC first, unbranded, and records exact versions in [Dev setup](dev-setup.md) |
| Code - OSS releases about weekly (1.136 to 1.142 in six weeks, checked 2026-10-15) | EDGEkit pins an upstream release tag in `upstream.json` and moves it on purpose every few releases, as VSCodium does, with a rebuild and a smoke test |

## How it is built

Nothing from upstream is committed. The scripts fetch it, change it and build it in the checkout folder, outside the repo or in `build/`, which git ignores.

| Step | Script | What it does |
|---|---|---|
| 1. Fetch | `tools/fetch-vscode.ps1` | Clones `microsoft/vscode` at the tag in `upstream.json`, shallow, into the checkout folder (`local.json`, else `build/vscode`; no spaces in its path) |
| 2. Brand | `tools/brand.mjs` | Merges `product/product.json` into upstream's `product.json`: names, ids, data folders, URLs, Open VSX; also copies EDGEkit's icons, Welcome walkthrough and onboarding images over upstream's (K2) |
| 3. Bundle | `tools/bundle.mjs` | Downloads each EDGE extension in `extensions.json` at its pinned version from Open VSX, and builds Redscript IDE from its source; with `--local`, builds each sibling repo with its own script instead (for example REDcode's `npm run redcode:package`). Puts them in the app as built-in extensions through upstream's `builtInExtensions` list in `product.json` ("Bundled extensions") |
| 4. No Copilot | `tools/remove-copilot.mjs` | Downloads VSCodium's two Copilot removal patches (MIT) from its release on the same Code - OSS version (`upstream.json` `vscodium`), adjusts the one line an earlier VSCodium patch changes, and applies them. Before `npm ci`, because they change the dependencies |
| 5. Build | `tools/build.ps1` | Runs the steps above, installs upstream's dependencies and runs its Windows build and installer tasks |

K1 runs the scripts and fixes what upstream's build needs. Fetch, brand, the Copilot removal and `npm ci` have run, and the app and installer built (2026-10-16). The app starts and opens a folder (2026-10-18). `build.ps1` ran end to end on 2026-10-18 (Dev setup), after two fixes: upstream's Windows 11 context-menu package turned off (in `tools/patch-upstream.mjs`, as VSCodium does), and the installer app ids written as `{% raw %}{{GUID}{% endraw %}`.

## Bundled extensions

The list is `extensions.json`. Sources are the sibling repos, built by their own scripts.

**Tracking:** `node tools/extensions-status.mjs` prints, for every extension in the list, its version in its repo, on the Microsoft Marketplace and on Open VSX. It also scans the Edgemodders organization and names any extension the list lacks, so a new one in development is not missed. It only reads.

**Separate repos, not a monorepo** (agreed with the user on 2026-10-13). The extensions stay in their own repos, and EDGEkit fetches them finished:

| Why | |
|---|---|
| Licenses | REDbridge is GPL-3.0 and must stay a separate program; one repo would blur that boundary and EDGEkit's MIT license |
| They ship without EDGEkit too | REDcode's extensions and the theme also go to Open VSX for VS Code and VSCodium users, with their own versions, releases and docs |
| Build weight | EDGEkit's build pulls in all of Code - OSS; extension work stays quick without it |
| Parallel work | Separate repos keep sessions working in different tools from tripping over each other |
| Each extension has its own repo | REDcode's repo holds REDcode and the HUD theme; EDGEdeck, EDGEwave, EDGEmat and the other EDGE extensions live in their own repos. EDGEkit takes each one's released VSIX, never its source |

| Where EDGEkit gets them | How |
|---|---|
| Every build (K3, 2026-10-21) | `tools/bundle.mjs` downloads the version pinned in `extensions.json` (`version`) from **Open VSX**: the Windows x64 file where an extension has one, else the universal one, checked against Open VSX's SHA-256 and kept in `build/downloads`. Open VSX is where the built-in extensions update from afterwards, so a release ships exactly what modders' updates bring; the extension repos' publish workflows put every release there. Each EDGEkit release says which versions it holds and can be rebuilt. Not GitHub releases, as first planned: REDcode's does not carry the theme's VSIX. Not the VS Code Marketplace: its terms limit its extensions to Microsoft's products (the user asked, 2026-10-21) |
| Testing unreleased extension work | `tools/bundle.mjs --local` (or `"localExtensions": true` in `local.json`) builds each sibling repo with its own script and takes the newest VSIX, as K1 to K2 did |
| Third-party (Redscript IDE) | Built from its source at a pinned commit (`"from": "source"`, `commit`), in `build/src`. Its repo's tags stop at 0.2.2, so the pin is the 0.4.1 commit (`d6c38ab`, from 1.143.3; built from source in the scratchpad on 2026-12-13, `npm ci` and `npm run package`, LICENSE in the VSIX; the 0.4.0 commit `4d835f5` from 1.140.6; the 0.3.4 commit before, whose lock file was out of step and needed `npm install`). From 0.4.0 the default `npm ci` builds it. Open VSX can replace the build once it is there |
| Claude Code | **Not shipped: installed from Open VSX on EDGEkit's first start.** Its license is Anthropic's own ("All rights reserved", checked on Open VSX 2026-10-21) and grants no right to redistribute, so EDGEkit may not put its files in the installer. `product.json`'s `edgekitFirstRunExtensions` lists it, and EDGEkit's own `product/extensions/edgekitFirstRun.ts` installs each listed extension once (the user, 2026-10-21; EDGEchat needs it). One the modder uninstalls stays uninstalled; offline, it tries again at the next start. Then EDGEkit offers to set up EDGEchat ("Claude Code for EDGE", below) |
| Licenses | `bundle.mjs` writes each built-in extension's license and third-party notices into `ThirdPartyNotices-EDGEkit.txt` in the checkout, and `patch-upstream.mjs` adds it to the files upstream's packaging ships beside its own `ThirdPartyNotices.txt`. Not in a `licenses/` folder: the installer takes that for Microsoft's license translations (`LICENSE-deu.rtf`), and its build failed (2026-10-21) |

Git submodules would also pin exact commits, but every update takes commits in two repos; pinned release versions are simpler.

| Extension | Pinned (2026-12-20, for 1.143.4) | Notes |
|---|---|---|
| REDcode for Cyberpunk 2077 (`edgemodders.redcode-cyberpunk`, renamed from `edgemodders.redcode` in 0.8.0: the Marketplace already had a "redcode") | 0.10.20, Windows x64 | Built in. EDGEanim and EDGEfx need 0.10.20 or later. Local: REDcode, `npm run redcode:package` |
| REDnode HUD theme (`edgemodders.rednode-hud-theme`) | 0.3.1 | Built in, the default theme. Local: REDcode, `npm run theme:package` |
| EDGEdeck (`edgemodders.edgedeck`) | 0.37.0, Windows x64 | Built in. The mod manager. Renamed from REDdeck (`edgemodders.reddeck`) on 2026-10-17, with no old names kept. 0.33.0 or later is required (EDGEdeck's security fix of 2026-11-21: its PowerShell forwarder for `nxm://` links could be broken out of; the link is now one argument to the editor's exe), and the installer's Nexus links box writes the same command as its `forwarderCommand` (`patch-upstream.mjs`). Local: EDGEdeck, `npm run package` |
| EDGEmat (`edgemodders.edgemat`) | 0.5.0, Windows x64 | Built in. The material editor, with its MCP server inside the VSIX from 0.3.1. Local: EDGEmat, `npm run edgemat:package` |
| EDGEwave (`edgemodders.edgewave`) | 0.5.0 | Built in. The sound studio. Needs REDcode (`extensionDependencies`). Local: EDGEwave, `npm run package` (the VSIX lands in the repo's root) |
| REDsave (`edgemodders.redsave`) | 0.2.0 | Built in from 1.140.4 (the user, 2026-11-04). The save game manager, universal (no platform build). Local: REDsave, `npm run package` (the VSIX lands in the repo's root) |
| EDGEquest (`edgemodders.edgequest`) | 0.1.1 | Built in from 1.140.5 (the user, 2026-11-04; EDGEquest's ask, issue #7). The quest maker, universal. Works with REDcode (game folder, REDbridge, pack and install), with no `extensionDependencies`; EDGEwave and REDnode are optional. No network calls of its own. Local: EDGEquest, `npm run edgequest:package` at the repo root (`dist/`) |
| EDGEhack (`edgemodders.edgehack`) | 0.1.5 | Built in from 1.140.6 (the user, 2026-11-12). The mod editor for the game's quickhacks (TweakXL files), universal. Needs REDcode (`extensionDependencies`). On Open VSX, npm and Nexus, and on the Marketplace since 0.1.2 (it had refused 0.1.1 and 0.1.2 at first; the Marketplace pack lists it from 0.7.1). Local: EDGEhack, `npm run package` (the VSIX lands in the repo's root) |
| EDGEfab (`edgemodders.edgefab`) | 0.2.1, Windows x64 | Built in from 1.143.1 (the user, 2026-11-19). The asset maker: a textured 3D model to a prop (materials through edgemat-core, levels of detail, REDbridge for game files). Works with REDcode and EDGEmat, with no `extensionDependencies`. Models and pictures from words use the modder's own Tripo and OpenAI keys; EDGEkit ships none. On the Marketplace, Open VSX, npm (its core and MCP server) and Nexus. Local: EDGEfab, a workspace repo, `npm run edgefab:package` at its root (`dist/`) |
| EDGEmap (`edgemodders.edgemap`) | 0.2.0 | Built in from 1.143.3 (the user, 2026-12-10). The map maker: a new city map for the game from models, markers, districts and gangs, baked into a mod. Universal, MIT, no `extensionDependencies`, no startup activation (its session checked, 2026-12-10). Its MCP server is not inside the VSIX in 0.2.x. Local: EDGEmap, `npm run package` (the VSIX lands in the repo's root) |
| EDGEanim (`edgemodders.edgeanim`) | 0.1.0, Windows x64 | Built in from 1.143.4 (the owner, 2026-12-20). The animation maker, in the REDcode repo (`extensions/edgeanim`): animations on a body in 3D with a timeline, from scratch, a GLB, the game's own or words. Needs REDcode 0.10.20 (`extensionDependencies`, and its own check). No MCP server of its own: Claude reaches it through REDcode's `anim_*` tools. Making animations from words uses the modder's own key. Not the in-game pack of the same name (`packs/edgeanim`, tags `edgeanim-v*`); the extension's tags are `edgeanim-vscode-v*`. Its name stays off EDGEkit's Nexus page (`tools/nexus-words.mjs`). Local: REDcode, `npm run edgeanim:package` (`dist/`) |
| EDGEfx (`edgemodders.edgefx`) | 0.1.0 | Built in from 1.143.4 (the owner, 2026-12-20). The effects editor: the game's sparks, fire and smoke, copied or new, changed in plain terms and played in the running game. Universal, MIT. Needs REDcode (`extensionDependencies`); its Game Tab needs REDcode 0.10.20. Its MCP server is inside the VSIX. Pictures drawn from words use the modder's own key. Local: EDGEfx, `npm run package` (the VSIX lands in the repo's root) |
| Redscript IDE (`jac3km4.redscript-ide-vscode`) | 0.4.1, commit `d6c38ab` | Built in, from its source (MIT). The extension downloads its language server (`redscript-ide.exe`, MIT) from GitHub on first use; shipping it beside the extension, with `redscript.idePath` pointing there, so it works offline, is left for later |
| Claude Code (`anthropic.claude-code`) | Latest, at first start | Installed from Open VSX on the first start, not shipped (above) |
| REDagent's editor view (id to be decided; `edgemodders.redagent` is a placeholder) | - | Not started. REDagent today is a REDnode package that runs in the game (C5 passed in game). C6 adds a view in the editor's activity bar; whether that is its own extension or part of REDcode is REDagent's decision. The in-game part is not an editor extension, so EDGEkit does not bundle it |

**No Copilot chat or Agents window** (the user, 2026-10-21: EDGEkit uses the Claude Code extension). `patch-upstream.mjs` turns upstream's own switch, `chat.disableAIFeatures`, on by default: it hides the chat UI, inline suggestions and Copilot's sign-in, keeps the Agents window from opening (`chatSetupHidden` is in its precondition) and leaves the agent host off. It stays a setting. Upstream also skips its onboarding when AI features are hidden, so that took EDGEkit's onboarding away (found by the user, 2026-10-21); EDGEkit's has no AI step, so `patch-upstream.mjs` turns that check off.

**The Edgemodders Discord** (the owner, 2026-12-31): the invite `https://discord.gg/63qP3Erw43`, the same as on the Nexus page, is on the Welcome page's Learn more step (a **Join the Discord** button beside the docs and the site; `product/welcome/edgekitWalkthrough.ts`) and on the onboarding's first page, a line under the sign-in buttons ("Questions, or a mod to show? Join the Edgemodders Discord."; `patch-upstream.mjs`, "Onboarding: the Edgemodders Discord"). Like the other links there, it opens in the web browser after EDGEkit's "open the external website?"; no domain is added to the trusted list. The line's link has the link colour of the GitHub terms below it ("Onboarding: the Discord link's colour"; the first build drew it in the browser's default blue). Checked by script on 2026-12-31 in a scratch copy of build-only run 53030106571 (bc08de3), 2 of 2, pictures looked at: the onboarding's line with its link, and the Learn more step's **Join the Discord**.

**The tools' top header** (the owner, 2026-12-21). An extension's side bar has a top header with its name. VS Code lets an extension with one view put buttons there (its view's buttons move up), but gives an extension with several views only the **...** menu. The menu for that header exists, `viewContainer/title`, behind the proposed API `contribViewContainerTitle`, which builds from the Marketplace refuse. EDGEkit allows it for the EDGE tools: `product.json`'s `extensionEnabledApiProposals` lists each EDGE extension with that proposal, and the editor takes it from there (`extensionsProposedApi.ts`: a product.json entry wins over what the extension declares). Upstream allows that menu only in the Debug view's header ("this proposed extension point is currently only for the debug view container", `menusExtensionPoint.ts`; found by testing, 2026-12-21), so `patch-upstream.mjs` also lets an extension add to the header of a view container it contributes itself, and only there: every container its `when` names must be its own (`viewContainer == workbench.view.extension.<its container id>`). The tools do not declare it in their own `package.json`, so what they publish to the Marketplace and Open VSX stays as it is; in VS Code and VSCodium the entry is ignored, with an error in the log. The first use: a book in each tool's top header to its wiki front page, beside the books on single views that open each view's page. A tool with a single view keeps its book where it is, or it would show twice (VS Code merges the two headers). `check-build.mjs` checks the list is in the app and that upstream still has the proposal.

Tested 2026-12-22 on the browser build of 6b5845e (the same workbench code as the app; the app build of the same commit passed `check-build`), with a test extension whose side bar has two views: a tool on the list gets its book in its own header, with no error; an extension not on the list gets nothing, and the console says the menu is a proposed one; a tool on the list that names another container (the Explorer) gets nothing, and the console says so. 6 of 6. `vsce package` takes a `package.json` with the entry. Not tried: an upload to the Marketplace with it, and how VS Code shows the ignored entry to a user (an error in the log at least). The owner's EK8 on the desktop app: the book in EDGEfx's top header seen on 2026-12-22 (after a reload); on 2026-12-28 EDGEweb's script, in a scratch profile of that installed build with copies of the owner's EDGEfx 0.1.1, EDGEdirector 0.0.68 and EDGEdeck 0.37.0, clicked EDGEfx's and EDGEdirector's books (each opened its wiki front page, in the web browser after EDGEkit's "open the external website?", since those copies predate the tools' change to open books in the editor's own browser) and found EDGEdeck's single book once, where it was. On 2026-12-29 EDGEweb judged 8.7, the look, from that run's pictures: yes (the top header's book has the same shape, size and colour as the books on the single views below it, and sits in line with the buttons beside it). **EK8 passed** (8.1 to 8.3 the owner, 8.4 to 8.7 EDGEweb's run, test build 6b5845e); listed in `nextRelease.byRun` on the dashboard until the release.

What a tool adds (no `enabledApiProposals`):

```json
"commands": [{ "command": "redcode.openWiki", "title": "Open the REDcode Wiki", "icon": "$(book)" }],
"menus": { "viewContainer/title": [{ "command": "redcode.openWiki", "when": "viewContainer == workbench.view.extension.redcode", "group": "navigation" }] }
```

with the command opening its wiki front page. `workbench.view.extension.` and the container id from its own `viewsContainers`; a single-view tool leaves it out.

**Pointing at a button** (EDGEguide's G3; the owner's G0 decision, 2026-11-25, "`edgekit.pointAt` asked of EDGEkit in G3"; built 2026-12-27, when the owner asked through EDGEchat to continue EDGEguide's roadmap). EDGEguide's tours name a button ("the rocket button at the top of the Mods view"), but an extension cannot draw on the workbench, and no command opens a view's ... menu. So EDGEkit's workbench has the command `edgekit.pointAt({ view, command?, text? })` (`product/views/edgekitPointAt.ts`, copied in by `brand.mjs`, imported from `workbench.common.main.ts` by `patch-upstream.mjs`, so the browser build has it too). It opens the view without taking the focus, finds the button by the command's title (from the workbench's own command list, so `%nls%` titles work) in the view's header, or in its part's title bar when the view is alone in its container, and draws a pulsing ring round it in the theme's focus colour with the note beside it, below or above, in the hover colours. A command in the view's ... menu gets the ring on the ... button and "Choose "*title*" in this menu." With no command, the ring goes round the view's header. The note goes when the modder presses the button, presses Escape or its ×, after 10 minutes, or when the next call comes; a call with no view only takes it away. While it shows, the view's header buttons stay visible (`actions-always-visible`), and a toolbar drawn again is searched again. It answers `button`, `menu`, `view`, or nothing when it found no place, and then draws nothing. The note is set as text, never HTML. Any extension can call it, as any can show a notification. EDGEguide 0.0.12 calls it for a step whose button is at the top of a view, when the command exists (so not in VS Code, where the Steps panel does it alone), and with no view at every step change and when a tour ends. `check-build.mjs` checks the command is in the workbench. The modder still presses the button: the ring never presses it. Not built: opening the ... menu with the item marked (a context menu closes when it loses the focus), and buttons inside a webview.

Typechecked on 2026-12-27 against the 1.143.1 sources (its import graph, 272 files, upstream's strict settings: no errors). **Tested by script the same day, 12 of 12**, in the app of build-only run 52062966828 (its `EDGEkit-app` artifact, started from a scratch folder with its own user data and extensions, scratch EDGEdeck and REDsave folders, no first-run installs) with EDGEguide 0.0.12, tours started through EDGEguide's `tools/call.mjs`: no ring for a step without a button; EDGEmap's New Map in the Maps view's own header, with the header's buttons kept showing; Open the Hong Kong Starter as the ring on that header's ... button with "Choose ..."; a second view's Refresh; Escape takes it away and the header is as it was; back on the step it returns; pressing Refresh takes it away; EDGEdeck (one view, so the side bar's top bar): Show conflicts on the ... button and Deploy (not pressed); a new tour moves it to REDsave's Run Game (not pressed); Close takes it away. Not seen by a person yet. **The owner's test, EK9** (the owner's yes, 2026-12-29; steps 9.1 to 9.7 on the Current Tests page): install that run's installer (`E:\Modding\EDGEkit-build\k5\installer-52062966828`) over the 6b5845e test build, with EDGEguide 0.0.12 set up; ask two how-to questions about EDGEdeck in their own Claude Code chat; the ring at Deploy, the look (9.3), Next and Back, Escape, the ... menu with "Choose ...", Close. **EDGEweb's run, 2026-12-30** (that build in a scratch copy, EDGEguide 0.0.12, a scripted MCP client): 9.2 and 9.4 to 9.7 as expected. Left for the owner: 9.1 (installing), 9.2 and 9.6 asked in their own chat, 9.3 (the look). The ring did not pulse there: Windows' animations are off on this PC, and the pulse follows the system's reduced motion (`IAccessibilityService.isMotionReduced`), as built; 9.2's words say so.

## Release pipeline

Agreed with the user on 2026-10-15: watch the extension repos, pull released extensions into the bundle, publish the extension pack, and build the editor with the extensions inside.

### How the extensions reach modders

**Built in, then updated from Open VSX.** EDGEkit ships the released VSIX files as built-in extensions, so the first start works with no network, which is EDGEkit's promise ("nothing to hunt for"). Between EDGEkit releases, a newer version on Open VSX replaces the built-in one, so a fix in EDGEdeck reaches modders without waiting for EDGEkit.

| | Built in (chosen) | The pack installed by the installer (fallback) |
|---|---|---|
| First start | Everything works, even offline | Needs the network during install; if Open VSX is down, the modder starts with a bare editor |
| Redscript IDE | Included (its language server downloads on first use, for now) | Missing: not on Open VSX |
| Updates | From Open VSX, automatically (below) | From Open VSX as each extension publishes |
| Build | Downloads the pinned released VSIX files | Nothing to download |

**Built-in extensions do update from the gallery, when the product lists them.** Read in upstream's source at 1.140.0 on 2026-10-15 (`extensionsWorkbenchService.ts`, `extensionsScannerService.ts`):

| Rule in upstream | What it means for EDGEkit |
|---|---|
| In a build whose `quality` is `stable`, a built-in extension is never offered an update | Without the next rule, a bundled extension would update only with an EDGEkit release |
| Unless its id is in `product.json`'s `builtInExtensionsEnabledWithAutoUpdates`. Then it is checked and updated always, whatever the modder's auto-update setting says: upstream marks it `forceAutoUpdate` ("Extensions marked for auto-update are always auto-updated", `extensionsWorkbenchService.ts`), with no delay after a release. Seen on 2026-12-24 in EDGEweb's runs: a scratch profile with auto-update off took EDGEanim 0.1.1 when its Extensions view opened. Whether a modder can hold a built-in one back by installing a specific version in the Extensions view is not checked | Microsoft uses this for Copilot Chat in 1.140.0. `tools/brand.mjs` fills the list with every EDGE extension in `extensions.json`, replacing upstream's entry |
| Code - OSS's own `product.json` sets no `quality` | `product/product.json` sets `quality` to `stable`; the update service needs it too |

Redscript IDE stays off the list: it is not on Open VSX, so it updates with EDGEkit releases. K3 tested this in the built app on 2026-10-21: with EDGEmat 0.3.0 built in and 0.3.1 on Open VSX, a fresh profile updated it to 0.3.1 at start, with no prompt.

On the first start, upstream asks before Claude Code installs: "Do you trust the publisher Anthropic?" (its first extension from that publisher; the EDGE extensions are built in, so they never ask). EDGEkit keeps the question: it is the modder's consent to a third-party extension. The dialog says Anthropic is "not verified" although Open VSX marks the extension verified (checked 2026-10-21); Open VSX's VS Code-style API seems not to pass that on (unverified). From 1.140.2 the install waits until the onboarding closes: on a fresh profile the question opened behind the onboarding and held the keyboard focus, so Escape there cancelled the install (found 2026-10-23).

**Claude Code for EDGE** (the user's call, 2026-10-23, asked by EDGEchat in [#5](https://github.com/Edgemodders/EDGEkit/issues/5); changed 2026-10-26). [EDGEchat](https://github.com/Edgemodders/EDGEchat) is the EDGE plugin for Claude Code: modding skills and the EDGE MCP servers. Once Claude Code is installed, `edgekitFirstRun.ts` asks once: "Set up Claude Code for EDGE?" Any answer, or closing the question, counts; a modder who already has the plugin installed, or turned off, is not asked. The command **EDGEkit: Set Up Claude Code for EDGE** does the same at any time, and the Welcome page links to it.

| Point | What EDGEkit does |
|---|---|
| The install | EDGEkit opens Claude Code's own install link, `edgekit://anthropic.claude-code/install-plugin?plugin=edge&marketplace=Edgemodders/EDGEchat`, as trusted (the modder chose Set Up in EDGEkit, so upstream's "Allow this extension to open this URI?" is skipped). Claude Code opens its chat with its plugin dialog on EDGEchat: it adds the marketplace once the modder confirms, and the modder picks the scope and installs. The link is Claude Code's URI handler, read in its 2.1.310 extension (2026-10-26); the names are in `product.json`'s `edgekitClaudePlugin` |
| What follows | EDGEkit watches Claude Code's `plugins/installed_plugins.json` (Claude Code's own file; in `%CLAUDE_CONFIG_DIR%` when set, else `%USERPROFILE%\.claude`) for up to 10 minutes. Once the plugin is there, it opens a new Claude Code session, which loads it, with `/edge:setup` in the prompt box (Claude Code's `/open?prompt=` link), and says to press Enter. `/edge:setup` checks the servers and names each missing setting. Already installed: Set Up opens that session straight away |
| When it cannot | If Claude Code does not take the link (not installed, or an older one), EDGEkit shows the two commands for Claude Code's chat instead, with a Copy button: `/plugin marketplace add Edgemodders/EDGEchat`, then `/plugin install edge@edgemodders` |
| Why not the settings file | Until 2026-10-26 EDGEkit wrote `extraKnownMarketplaces` and `enabledPlugins` into Claude Code's user settings. The 1.140.2 test on the dev PC (signed in, Claude Code 2.1.310) showed that this adds the marketplace but installs nothing: `enabledPlugins` only turns on a plugin that is installed (Claude Code's docs, "Choose an install scope") |
| Updates | Claude Code turns auto-update off by default for third-party marketplaces such as EDGEchat's, so a modder stays on the version first installed until they update it (`/plugins`, Marketplaces). Told to EDGEchat; not EDGEkit's to change |
| Tested | 2026-10-23, the settings-file version: the question showed once Claude Code had installed. 2026-10-26, 1.140.2 on the dev PC: the settings-file version left the plugin not installed (above). 2026-10-26, the 1.140.2 rebuild on the dev PC (signed in, Claude Code 2.1.310): **passed**, the user: the question after the onboarding, Claude Code's plugin dialog, the install, then the session with `/edge:setup` |

**Show me (where it lives decided 2026-10-26; not built).** EDGEchat asked in [#6](https://github.com/Edgemodders/EDGEkit/issues/6) (2026-10-26) for a local "show me" MCP server, so that Claude Code can open an EDGE tool's view, select an item, point at a button and run the tool's command while the modder watches. Claude Code's VS Code extension gives the model no tools for the editor's UI, so this needs something inside the editor. What the editor allows, read in upstream's API at 1.140.0 on 2026-10-26:

| Tool | Who can do it | Note |
|---|---|---|
| `ui_open` | Any extension | Every view has a built-in `<view id>.focus` command (`edgedeck.mods.focus`, `redcode.project.focus`); EDGEdeck's page has `edgedeck.openPage`; files open with `vscode.open` |
| `ui_select` | Only the extension that owns the view | A tree view's `reveal` is on the object its owner made; no command selects another extension's item. So each EDGE extension adds one small command, for example `edgedeck.ui.reveal({ id })` |
| `ui_hint` | An extension: a notification, or inside its own webview. **EDGEkit's app:** an outline on any toolbar button | No extension API points at another view's button. EDGEkit's own workbench code can find a toolbar action by its command id and outline it with a hover note (EDGEkit only; elsewhere the hint falls back to a notification) |
| `ui_run` | Any extension | `executeCommand` with the commands EDGE extensions already have (`redcode.packAndInstall`, `edgedeck.deploy`, `edgedeck.undo`, ...), from an allow-list; those that change files or the game folder ask first (`anthropic/requiresUserInteraction`) |
| `ui_state` | Partly | Open editors and the active one are public; which view is visible and what is selected in it only its owner knows, so the same small command per extension answers it |

The server itself is an HTTP server on `127.0.0.1`, which runs in the extension host (Node), not in the workbench. So it is **an extension** (the user, 2026-10-26), **EDGEguide** (`edgemodders.edgeguide`; the user, 2026-10-26), in its own repo, [Edgemodders/EDGEguide](https://github.com/Edgemodders/EDGEguide) (extensions stay in their own repos), in the pack and built into EDGEkit, so it also works in VS Code. Plus, in each EDGE extension, a `ui.reveal`/`ui.state` command (asks of those repos), and in EDGEkit's app the button outline. The alternative, the server inside EDGEkit's app, would need EDGEkit's own patches to the main process and would not reach modders in VS Code. The repo was created on 2026-10-26, with design draft 0.1 ([EDGEguide design](https://edgemodders.github.io/EDGEguide/design.html)), written from this session; EDGEchat's first release does not need it.

The extension pack (`edgemodders.edgekit`) is for modders in VS Code and VSCodium. EDGEkit itself does not need it.

### When EDGEkit releases

Agreed with the user on 2026-10-15. Extensions release often and update themselves inside EDGEkit, so modders should not have to install a new EDGEkit every few days. **A full EDGEkit release happens only when the editor itself changes:**

| Reason for a release | Why the extensions' own updates cannot cover it |
|---|---|
| A newer upstream release (K5, every month or so) | The editor is in the installer |
| A security fix in upstream | The same, and sooner |
| EDGEkit's own changes: branding, the welcome page, the update service, `product.json` | The same |
| A new EDGE extension joins the bundle | Existing installs only gain an extension they do not have through a release (or by installing it themselves) |
| Redscript IDE or its language server changes | Not on the auto-update list (see above) |
| An extension needs a newer editor than EDGEkit has (its `engines.vscode`) | Open VSX will not offer that version to an older EDGEkit; a newer upstream release is needed first |

The pinned extension versions are raised only when a release is being prepared, to the latest released ones, so a fresh install starts current and has little to update.

### The steps

| Step | What | Details |
|---|---|---|
| 1. Watch | Built 2026-10-15: `.github/workflows/watch.yml` runs `tools/watch.mjs` daily (and by hand). It keeps one open issue labelled `watch` with the status of every EDGE extension, and flags what needs EDGEkit: an extension in development, one that needs a newer editor than the pinned upstream, a failed registry lookup. When an extension is newly published, it opens or updates one pull request (branch `watch/pack`) that adds it to `extensions.json` and to `pack/members.json`, with a new pack version and changelog line. Merging it and releasing the pack (Pack workflow, Make a release) stay the user's | Release naming differs between repos: REDcode tags `v0.7.0` for REDcode and `theme-v0.3.1` for the theme; EDGEdeck's release asset was `reddeck-0.26.0.vsix` (as REDdeck) while its local build is `edgedeck-win32-x64-*`. So each entry in `extensions.json` gets a release tag pattern and an asset pattern. Can start before K1: it does not need the editor build |
| 2. Pack | A workflow publishes the EDGEkit extension pack to the Marketplace and Open VSX | Two secrets in EDGEkit's repo: a Marketplace token (an Azure DevOps token, which expires within a year, so renew it) and an Open VSX token. EDGEdeck's `verify-tokens.yml` is a model. The pack has its own version, raised when its members change, and lists only extensions published on that registry (on Open VSX it leaves out Redscript IDE). Can ship as soon as REDcode is published |
| 3. Build | A release workflow builds the editor with the pinned extensions inside and makes the installer | Proven on this PC first (K1 to K3); CI copies a build that works rather than debugging a long Code - OSS build in CI. GitHub's hosted Windows runners build it: the first run on `windows-2022` (2026-10-22) took 17 minutes and 8.9 GB of disk. A check (`tools/check-build.mjs`) proves that the app holds every pinned extension at its pinned version. The installer carries the third-party notices, Redscript IDE's and its language server's included |
| 4. Release | The tagged release publishes the installer on GitHub and writes the update manifest on the docs site ("Updates"). The release workflow (`.github/workflows/release.yml`, written 2026-10-21, REDnode's mechanism: Run workflow builds and keeps the installer, "Make a release" ticked also publishes) runs `tools/release.mjs` for both | EDGEkit's version: upstream major and minor, then EDGEkit's release number (`1.140.1`; decided 2026-10-21, "Updates"). Before the build, the pins in `extensions.json` are raised to the latest released versions (a pull request the user merges). Releases are rare, for the reasons above |
| 5. Wiki | Right after a release with Make a release ticked, in the same piece of work, the session that released brings EDGEweb's pages about EDGEkit up to that version (the Edgemodders convention, EDGEkit #9) | In the sibling checkout `../EDGEweb`: the section `docs/wiki/edgekit/`, EDGEkit's rows on the shared wiki pages (`wiki/index.md`, `glossary.md`, `first-hour.md`, `faq.md`, `library.md`), its card on `docs/index.html` and its section on `docs/platform.html`. The version's CHANGELOG section is the list of what changed. Set each changed page's `reviewed` date, follow EDGEweb's `CLAUDE.md` (Wiki) for front matter, terms and screenshots, pull first, and commit and push to `main` as `CyberbuildsAI`. The wiki describes what modders can install, so it changes with the release, never before. A prose step for the session: the workflow cannot do it. The pack's releases change the pack page (`wiki/edgekit/install-pack.md`) the same way. First done for 1.143.2 on 2026-11-26 (1.143.1 had been missed) |

Claude Code as a modding assistant: [EDGEchat](https://github.com/Edgemodders/EDGEchat) (repo created 2026-10-16 as EDGEplugin, renamed 2026-10-17; the plugin is `edge`, its marketplace `edgemodders`) is a Claude Code plugin with the modding knowledge as skills and the EDGE MCP servers (REDnode's, REDcode's, EDGEdeck's, EDGEmat's). EDGEkit installs Claude Code on the first start and sets up the plugin with one click ("Claude Code for EDGE", above); its Welcome page links to that, and its docs will say how (EDGEchat's P4).

## Phases

Phases are numbered K0 to K5, so they do not clash with the other repos' phases. Each ends with a test on this PC.

| Phase | Builds | The test proves |
|---|---|---|
| **K0 Decide** | The K0 decisions below, answered with the user. The current Marketplace and trademark terms, read directly. Which upstream release to pin | The plan and `upstream.json` are agreed |
| **K1 Build** | Code - OSS built from source on this PC, unbranded, with the drafts in `tools/` made to work. Exact tool versions in Dev setup | An unbranded build starts, opens a folder, and installs an extension from Open VSX. Checked 2026-10-18: it starts, opens a folder and signs in to GitHub. Plain Code - OSS has no extension gallery, so the Open VSX install waited for EDGEkit's `product.json`: the branded build installed the REDnode HUD theme 0.3.1 from Open VSX, with `extensions.verifySignature` off in the dev build's settings (since decided: off by default, "Decided after K0"). **Done 2026-10-18** |
| **K2 Brand** | `product.json` branding, icons (app, installer, file types) made from `tools/brand`, the REDnode HUD theme as default, a welcome page. The empty-editor watermark (`src/vs/workbench/browser/parts/editor/media/letterpress-*.svg`, upstream's mark) replaced with EDGEkit's, in light, dark and high-contrast versions made from `tools/brand`. No startup mark: upstream's window first shows an outline of the layout in the theme's colours while the workbench loads (`showSplash`), and EDGEkit leaves that as it is. A mark there was built and then dropped (2026-10-18, the user's call): it flashed for a moment on every launch, and with the one-time onboarding and the Welcome tab it was too much. The text lines the user drafts go to the onboarding or the Welcome tab instead. No separate splash window either. The Windows file details and the installer's publisher, **done 2026-10-18** (`tools/patch-upstream.mjs`): `EDGEkit.exe` says Edgemodders with an Edgemodders MIT copyright (set in `build/lib/electron.ts`); the installer is `EDGEkitSetup.exe`, publisher Edgemodders, linking to edgemodders.ai and EDGEkit's issues and releases, and says "Updating EDGEkit…" in its 13 languages. Upstream also strips the signatures of the native modules and helper programs and stamps "Microsoft Corporation" on all of them (`patchWin32DependenciesTask`), for its own signing; EDGEkit skips that, so each keeps the details its maker built in (most are Microsoft's, some other projects'), rather than claiming them as Edgemodders'. The REDnode HUD theme as the default, **done 2026-10-18**, ahead of K3: it is the first built-in EDGE extension, through upstream's `builtInExtensions` list (`"builtIn": true` in `extensions.json`; `bundle.mjs` copies its VSIX into the checkout with its checksum and Open VSX identity, `brand.mjs` lists it), and `patch-upstream.mjs` makes it the default of `workbench.colorTheme` and `workbench.preferredDarkColorTheme`. K3 adds the other EDGE extensions the same way. The icons and installer images, **done 2026-10-18**: `tools/brand/icons.html` draws them in the HUD style and `tools/brand/icons.ps1` renders them (headless Chrome, ImageMagick) into `product/win32` and `product/workbench`, which `brand.mjs` copies over upstream's. The app icon has a simpler mark at 32 px and under; the 27 file-type icons use text labels (`JS`, `PY`) instead of other projects' logos; the installer's side and corner images come at Inno Setup's 7 scales; the Start menu tile has the HUD background and the name EDGEkit; the in-app logo (`code-icon.svg`: title bar, Welcome page) is the simple mark. Possible later: EDGEkit's own icons and associations for modding files (`.reds`, `.xl`), which upstream does not associate. The empty-editor watermark, **done 2026-10-18**: `letterpress-*.svg` is the EK mark without its tile, in colour and faint on dark themes and one colour on light and high-contrast ones, at upstream's opacities. The trademark sweep, **done 2026-10-18**. The name: `tools/remove-branding.mjs` applies VSCodium's branding patch (`00-brand-remove-branding.patch`: "VS Code" and "Visual Studio Code" become EDGEkit in 95 files, in messages and in text outside them such as the editor playground and the terminal's shell integration), less its Welcome page changes, which wait for EDGEkit's own; then it renames the name in every translated message the patch misses (177 lines in 79 files, mostly features new in 1.140: the Agents window, the agent host, the chat pet). Names in code stay (theme ids, product checks, the "VS Code API"). The logos: the Agents window's own mark and its "open in the editor" button (the VS Code logo), and the icons of the pages the browser shows after a GitHub or Microsoft sign-in, are EDGEkit's (`brand.mjs`); the icon font's two VS Code glyphs show the window glyph; chat's progress indicator never draws upstream's logo; the Agents window's easter egg, fish shaped like upstream's logo, is off (`patch-upstream.mjs`). Left for the Welcome tab: two walkthrough images show the VS Code logo (`welcomeGettingStarted/common/media/learn.svg`, `menuBar.svg`). Left as they are: the chat pet (upstream's mascot, not its logo, shown only after `/vscode-pet`); the issue reporter's "VS Code Version" rows (the base version, which they report); the editor playground's links to Microsoft's docs ("Emmet in VS Code"); and the name in telemetry comments, logs and model prompts, which users do not see. The onboarding's keymap choice "VS Code" goes with the onboarding. Checked in the rebuilt app (2026-10-18): no "VS Code" left in its translated messages (`nls.messages.json`, 253 EDGEkit). The onboarding and Welcome page, **drafted 2026-10-18, reviewed by the user on 2026-12-05**. Upstream's one-time onboarding overlay (`src/vs/workbench/contrib/welcomeOnboarding`) stays (the user's call), made EDGEkit's: its first step is a plain GitHub sign-in, saying a GitHub account is what publishing mods on EDGEmods needs (EDGEmods: a mod site and extension, in another session), with GitHub's terms instead of Copilot's and no Copilot setup after it; the Google, Apple and GitHub Enterprise buttons are not shown. Its theme cards (`onboardingThemes` in `product/product.json`) start with REDnode HUD, with a HUD preview (`product/onboarding`), and its keymap choice "VS Code" is "Default". The Welcome page's first walkthrough is EDGEkit's own, "Get started with EDGEkit" (`product/welcome/edgekitWalkthrough.ts` and its images, which `brand.mjs` copies in): sign in with GitHub, install the EDGEkit pack, set REDcode's game folder, the HUD theme, open a mod, the docs. Upstream's desktop setup walkthrough (Copilot, a theme picker, Microsoft's videos) and the chat "Generate New Workspace" entry are hidden, not deleted, so the build's unused-code check passes; "Learn the Fundamentals" stays. The page's subtitle is "The Edgemodders editor for Cyberpunk 2077 mods" (upstream: "Editing evolved"). All in `patch-upstream.mjs` | The installed app says EDGEkit everywhere and never VS Code, from its first window; its data lives in its own folders, beside an installed VS Code without touching it |
| **K3 Bundle** | The EDGE extensions shipped as built-in extensions, from their released VSIX files at pinned versions (upstream's `builtInExtensions` list, if it fits), Redscript IDE with its language server, and a third-party notices file with every bundled project's license | A fresh install has REDcode, the theme, EDGEdeck, Redscript IDE and the other published EDGE extensions, with no network; an older built-in EDGEdeck updates itself from Open VSX |
| **K4 Release** | The release pipeline in GitHub Actions: the daily watch and its status issue (may start earlier), the extension pack published to both registries (may ship earlier), and a Windows installer built on a pinned upstream tag and pinned extension versions downloaded from Open VSX (first planned from each extension repo's GitHub releases; "Bundled extensions" says why not). EDGEkit's version scheme; updates through GitHub releases and the update service | A tagged release produces an installer anyone can download and install, and an older install updates itself to it. A new EDGE extension in the organization shows in the status issue within a day |
| **K5 Track upstream** | A routine for moving to a newer upstream release every month or so, or sooner for a security fix, preferring one VSCodium has already shipped: bump the tag, rebuild, smoke test, release. **The first move, started 2026-11-18:** 1.140.0 to 1.143.1 (upstream was at 1.147.0 that day; VSCodium's latest, 1.143.17232, is built on 1.143.1). Tried on a second checkout (`EDGEKIT_VSCODE`, read by `tools/checkout.mjs` and `checkout.ps1`): VSCodium's Copilot removal and branding patches apply (117 files, 207 more message lines); 54 of the 55 edits in `patch-upstream.mjs` applied unchanged, and the uninstall step's Nexus links edit moved past upstream's new Copilot shim uninstall (the shim, `copilot.exe` on the PATH, comes only from Microsoft's pipeline, so EDGEkit's build has none). New in 1.143's onboarding: a Continue with Microsoft button, inside the block EDGEkit hides. Build and smoke test: not yet | A move to a newer release ships within a week of starting it, by checklist |

## K0 decisions

Answered with the user on 2026-10-15.

| Question | Decision |
|---|---|
| The product name in the app | **EDGEkit.** It is the window title, the installer name and the data folder (`.edgekit`), as `product/product.json` already says |
| Does "REDcode" stay a name? | **EDGEkit is the editor plus its extensions.** REDcode stays the name of its own extension. For VS Code users there is an EDGEkit extension pack, below |
| Platforms | **Windows x64 only for now.** Linux can come later. **A Linux build for a test, designed 2026-12-15** (the owner, [#11](https://github.com/Edgemodders/EDGEkit/issues/11)): "Linux (proposed)" below |
| Code signing | **A certificate later.** Early releases are unsigned, and the download page says how to get past the SmartScreen warning |
| AI in the editor | **Claude Code runs in EDGEkit, from Open VSX.** Checked 2026-10-15: `Anthropic/claude-code` 2.1.300 is on Open VSX with a win32-x64 build. Its license is Anthropic's own, so EDGEkit does not bundle it; modders install it from the Extensions view (since 2026-10-21, EDGEkit installs it from Open VSX on the first start: "Bundled extensions"). REDagent stays the built-in assistant (its editor view, REDagent's C6, has not started; today REDagent runs in the game as a REDnode package). **No Copilot** (the user, 2026-10-15): EDGEkit ships none of it and does not point modders to it |
| Updates | **Code - OSS's update service, pointed at EDGEkit's GitHub releases.** How it works is below |
| Trademarks | **Read by the user on 2026-10-15.** Extension listings on the Marketplace, and docs about them, use "*Name* for Visual Studio Code", the standard convention: for example "EDGEkit for Visual Studio Code" for the extension pack. No Microsoft icons, logos or brand names that imply a connection to Microsoft or its endorsement. The EDGEkit app keeps its own name and icon everywhere. Sources: the [Marketplace Terms of Use](https://aka.ms/vsmarketplace-ToU) (PDF), [Microsoft's trademark guidelines](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks), the [VS Code brand guidelines](https://code.visualstudio.com/brand), upstream's [Differences between the repository and Visual Studio Code](https://github.com/microsoft/vscode/wiki/Differences-between-the-repository-and-Visual-Studio-Code), and the [Open VSX registry FAQ](https://www.eclipse.org/legal/open-vsx-registry-faq/) |
| Upstream release | **1.140.0** (2026-09-30), in `upstream.json`. VSCodium's latest release (1.140.06880) is built on it, so its patches are a known-good reference while K1 gets the first build working. **Moved to 1.143.1 in K5 (2026-11-18)**, the release VSCodium 1.143.17232 is built on (K5, below) |

Left open after K0, both settled in K1:

| Question | Notes |
|---|---|
| How to leave Copilot out | Decided: no Copilot (K0 decisions). Checked 2026-10-15: upstream's build puts it in the app (`build/gulpfile.vscode.ts` compiles `extensions/copilot` and packs the `@github/copilot-sdk` runtime), so a plain Code - OSS build has it. VSCodium removes it with two patches: `52-ext-copilot-remove-it.json` (deletes `extensions/copilot` and Copilot's agent code) and `53-ext-copilot-remove-it.patch` (takes it out of the build, `package.json` and the lockfiles). EDGEkit takes both (MIT) from VSCodium's release built on 1.140.0 (`1.140.06880`) with `tools/remove-copilot.mjs`, which downloads them rather than committing them. They change the dependencies, so they apply before `npm ci`. **Moved into K1** (2026-10-16): plain upstream's local build stops at packaging, `[prepareBuiltInCopilotRipgrepShim] Copilot SDK directory not found` (upstream's CI builds Copilot separately), so K1 builds without Copilot. The patches also remove the Copilot and Claude agents in upstream's agent host (`src/vs/platform/agentHost/node/copilot` and `claude`); Claude Code comes from Open VSX instead |
| User or system installer | Code - OSS can build both. The user installer needs no admin rights and is what VS Code offers first. **Settled in K1:** the user installer (`vscode-win32-x64-user-setup`, platform `win32-x64-user` in the update manifest) |

Decided after K0:

| Question | Decision |
|---|---|
| Extension signature checks | **Off by default, as in other Open VSX clients** (the user, 2026-10-18, after checking popular editors that use Open VSX: they all ship with it off). Found in K1: installing from Open VSX failed with "Signature verification was not executed". The app checks a gallery extension's signature with Microsoft's `vsce-sign`, which is closed source and not part of Code - OSS, so the check cannot run. The check is all or nothing: it covers every extension installed from the gallery, not only the EDGE ones. Downloads still come from Open VSX over HTTPS. `tools/patch-upstream.mjs` sets the default of `extensions.verifySignature` to `false`, and the fallback the command line uses. Unlike VSCodium's patch (`00-extension-disable-signature-verification.patch`), the setting still tells the truth: it shows as off, and turning it on makes installs fail as before. Checked on the rebuild (2026-10-18): with empty settings, the command line installs the HUD theme from Open VSX |

## The EDGEkit extension pack

For modders who stay in VS Code or VSCodium: one extension, `edgemodders.edgekit` (display name EDGEkit), that installs every EDGE extension.

| | |
|---|---|
| What it is | An extension pack: a `package.json` with an `extensionPack` list and no code. Installing it installs every extension in the list; uninstalling it offers to remove them |
| What it lists | Every extension in `extensions.json` that is published on the registry: REDcode, the REDnode HUD theme, EDGEdeck and Redscript IDE first; EDGEmat and EDGEwave from pack 0.3.0; REDsave from pack 0.4.0; EDGEquest from pack 0.5.0; EDGEhack from pack 0.6.0 on Open VSX and 0.7.1 on the Marketplace; EDGEfab from pack 0.7.0; EDGEmap from pack 0.8.0; EDGEanim and EDGEfx from pack 0.9.0; REDagent and later EDGE extensions as each one is published |
| Where it lives | In this repo, because it belongs to EDGEkit and not to any one extension: `pack/` (manifest, README, changelog, and `members.json`, what the current pack version lists on each registry), `tools/pack.mjs` (builds one pack per registry from `members.json`, failing if a member is not published there; `--list` compares) and `.github/workflows/pack.yml` (Run workflow builds both packs as the run's artifact; with Make a release ticked it publishes with the organisation's `VSCE_PAT` and `OVSX_PAT` and the GitHub release tags `pack-v<version>`; a pushed tag did it until 2026-10-22). The app's Release workflow, ticked, starts it with Make a release when the pack's version is not tagged yet, so the pack goes out with each EDGEkit release (2026-11-03). The watch keeps `members.json` current |
| Not in the app | The EDGEkit app does not include the pack: its extensions are already built in |
| What it needs | VS Code installs pack members from the Microsoft Marketplace, and VSCodium from Open VSX, so each member must be published to both. A pack should list only published extensions: a missing one may stop the whole pack installing (unverified). `tools/extensions-status.mjs` shows which are ready. Checked 2026-10-15: REDdeck (now EDGEdeck) and the theme are on both; REDcode is being published; Redscript IDE is on the Marketplace only, so VSCodium users would not get it |
| When | REDcode reached both registries on 2026-10-15 (0.8.2, as `edgemodders.redcode-cyberpunk`). Pack 0.1.0 is built: on the Marketplace it lists REDcode, the theme, REDdeck (`edgemodders.reddeck`, now EDGEdeck) and Redscript IDE; on Open VSX the first three. **Published 2026-10-16** as a preview on both registries (release `pack-v0.1.0`). Pack 0.2.0 (`pack-v0.2.0`, 2026-10-17) lists EDGEdeck (`edgemodders.edgedeck`) in place of REDdeck on both registries. Pack 0.3.0 (2026-10-21, built, not yet published) adds EDGEmat and EDGEwave on both registries. A new member means a new pack version, which the watch proposes |

## Updates

Code - OSS has an update service built in, switched off because upstream's `product.json` has no `updateUrl`. EDGEkit switches it on and points it at a static JSON manifest that links to the installer in the GitHub release (agreed with the user, 2026-10-21). Read in upstream's source at 1.140.0 on 2026-10-21 (`src/vs/platform/update`):

| Part | Upstream, as read |
|---|---|
| `product.json` | `updateUrl` (where to ask) and `quality` (`stable`) switch it on; `downloadUrl` and `releaseNotesUrl` feed the notification's links |
| The check | `createUpdateURL` asks `{updateUrl}/api/update/{platform}/{quality}/{commit}`, platform `win32-x64-user` for the user installer, plus `?bg=true&u=none` |
| The answer | JSON with `url` (the installer), `version` (a build id, which also names the downloaded file), `productVersion` (shown to the user) and `sha256hash`; anything without `url`, `version` and `productVersion` means "nothing new" |
| The install | `updateService.win32.ts` downloads the installer beside the app's data, checks the SHA-256, and runs it quietly on restart (or in the background, `update.enableWindowsBackgroundUpdates`), with `inno_updater.exe`, which the build already ships |
| Deciding "newer" | **The app does not compare versions.** Microsoft's server answers "nothing new" when the commit in the URL is current. A static file always answers with the latest release, so without a check the app would offer the same version again and again |
| Before a restart | While an update waits (every 5 minutes) and before it installs on quit, `doIsLatestVersion` asks again and takes any answer but HTTP 204 as "a newer one exists": with a static file it would cancel the waiting update on every quit |
| Background checks | 30 seconds after start, then hourly (`update.mode`, default on). A failed background check is only logged; an error shows only for **Help > Check for Updates** |
| The commit | The build takes it from `BUILD_SOURCEVERSION`, else from git (`build/lib/getVersion.ts`). In the checkout git gives the upstream tag's commit, which every EDGEkit release on it would share; caches are keyed by it and About shows it |

EDGEkit's way, VSCodium's in outline. **Built 2026-10-21** (`037046b`):

| Part | What EDGEkit does |
|---|---|
| The manifest | One static file per platform, `docs/update/latest-win32-x64-user.json`, on the docs site: `{ "url": "https://github.com/Edgemodders/EDGEkit/releases/download/v1.140.1/EDGEkitSetup-1.140.1.exe", "version": "<the build's commit>", "productVersion": "1.140.1", "sha256hash": "...", "timestamp": ... }`. `version` is the commit, as Microsoft's server sends: the app names the download by it. `updateUrl` is `https://edgemodders.github.io/EDGEkit/update`. It is `{}` (nothing new) until the first release. Not a release asset under `releases/latest/download`, as first planned: the extension pack's releases share this repo, and `pack-v0.2.0` holds the "Latest" mark |
| Patch 1, the URL | `createUpdateURL` asks `{updateUrl}/latest-{platform}.json` (`patch-upstream.mjs`) |
| Patch 2, the checks | The first check counts an answer only when its `productVersion` is newer than the app's; the check before a restart only when newer than the waiting update (`isNewerVersion`, `patch-upstream.mjs`) |
| The version | **Decided 2026-10-21 (the user):** the upstream release's major and minor, then EDGEkit's release number on it, from 1: `1.140.1`, `1.140.2`, then `1.141.1` on the next upstream minor. In `version.json`; `brand.mjs` writes it into the checkout's `package.json`, where the build takes the app's, the installer's and the Windows file details' version. Dev builds before the first release are `1.140.0`. An extension asking for an upstream patch version EDGEkit's number has passed (say `^1.140.3` on EDGEkit 1.140.5, built on upstream 1.140.0) would install though the API may lack it; unlikely, as extensions ask for a minor |
| The commit | `build.ps1` sets `BUILD_SOURCEVERSION` to this repo's commit, as VSCodium sets its own |
| Its own folders | Upstream keeps the downloaded installer in `%TEMP%\vscode-stable-user-x64`, an installed VS Code's folder too: the first test (2026-10-21) tried to delete VS Code's waiting update there, stopped only because it was in use, and wrote its `update-metadata.json` over VS Code's. EDGEkit's is `edgekit-stable-user-x64` (`patch-upstream.mjs`). Likewise the shared storage in the home folder is `.edgekit-shared` (`sharedDataFolderName`), not `.vscode-oss-shared`, which every Code - OSS build shares |
| No background install | Upstream installs a downloaded update beside the running app (`update.enableWindowsBackgroundUpdates`, on by default) and `inno_updater` swaps it in on restart. In 1.140 that works only in the versioned layout (`win32VersionedUpdate`: the app's files in a folder named after the commit), which needs **Microsoft's own Electron build** from its Azure feed: stock Electron, which Code - OSS downloads, does not find its files there, and the build's last step failed on its ICU data. Without the versioned layout, the installer puts the update in `_`, and the `inno_updater` 0.26 of 1.140 never finishes it ("New executable not found: new_EDGEkit.exe"; both found 2026-10-21). VSCodium also leaves the versioned layout off. So EDGEkit turns background installs off by default (`patch-upstream.mjs`) |
| Applying it | The update downloads in the background and waits. **Restart to Update** quits the app and runs the installer over it (`/silent`), which starts EDGEkit again: upstream's way for a system install. A plain quit leaves it waiting; the next start offers the restart again. A modder who turns background installs on gets an update that never finishes |
| A release | `tools/release.mjs`, run by the release workflow (or by hand on a PC): checks the build is this pushed commit at `version.json`'s version, newer than the manifest's, with a `CHANGELOG.md` section; makes the GitHub release `v<version>` with `EDGEkitSetup-<version>.exe`, marked Latest; writes the manifest. Committing the manifest switches the update on. The pack's releases are no longer marked Latest (`pack.yml`), so `downloadUrl` (`releases/latest`) opens EDGEkit's |
| The test | `tools/update-test.mjs` serves the last build as an update on `127.0.0.1:8123`; an older build pointed there (`local.json`) finds it (dev setup, "Testing an update") |
| Unsigned installers | The app runs the installer itself, with no download mark from a browser, so SmartScreen should not stop it (unverified) |

The other services in `product.json`: the extension gallery is Open VSX (set); telemetry is off (set); Settings Sync uses Microsoft's servers and stays off.

## Remote control (proposed)

**Decided by the owner on 2026-12-19 ([Decisions](#remote-control-decisions)); R0, the server, under way on the `remote` branch.** Designed first (the user: "design first", 2026-12-13). EDGEmods asked in [#10](https://github.com/Edgemodders/EDGEkit/issues/10) (2026-12-09, with the owner's additions of 2026-12-10) for a **Remote control** mode: EDGEkit in a browser on another device, with every EDGE tool still running on the PC, reached through a Cloudflare quick tunnel and paired the way EDGEmobile pairs a phone. What the player sees, EDGEmobile's parts and EDGEmods' test of a plain Code - OSS server (S0) are in the issue and in [EDGEmods' editor design](https://edgemodders.github.io/EDGEmods/editor.html#remote-control-every-edge-tool-from-another-device-proposed). This section is EDGEkit's part: the answers to the issue's three questions, what EDGEkit found in its own checkout, the phases and the decisions left to the owner.

### The pieces

| Piece | What it is | Whose |
|---|---|---|
| The server | Code - OSS's server with its browser workbench (`vscode-reh-web-win32-x64`), built in the same checkout and run as the app, with every EDGEkit patch and the same built-in extensions | EDGEkit |
| The agent | A small program of its own with the tray icon ([question 2](#question-2-the-tray-icon)). It starts and owns the server, the gatekeeper and `cloudflared`, and they stop when it stops (EDGEmobile's keeper). EDGEkit's installer installs it; it can also be installed alone | EDGEkit |
| The gatekeeper, tunnel keeper and pairing | EDGEmobile's, built and tested on a real phone: `edgemobile/server/web.mjs`, `phones.mjs`, `tunnel.mjs`, `keeper.mjs` (MIT) | EDGEkit's copy of EDGEmobile's (question 3) |
| The commands | **Start Remote Control**, **Stop Remote Control** and **Show the QR Code**, in the Command Palette and a menu. EDGEkit's own workbench code, as `edgekitFirstRun.ts`, which starts the host and talks to it | EDGEkit |
| The loader | A fixed origin, for example `remote.edgemodders.ai`, that keeps a device's key, apart from EDGEmobile's | EDGEweb (the domains) |
| The front door, My PCs, the password | EDGEmods' slices S3, S4 and S5 (below) | EDGEmods and EDGEkit |

### Question 1: do the patch scripts apply to the server build?

Mostly, yes. Read in the patched 1.143.1 checkout (`E:\Modding\EDGEkit-build\k5\vscode`) on 2026-12-13. Not built yet.

| Script | On the server build |
|---|---|
| `brand.mjs` | Applies: the server reads the same `product.json`. Its names are already EDGEkit's: `serverApplicationName` `edgekit-server`, `serverDataFolderName` `.edgekit-server` |
| `bundle.mjs` | Applies: the server's build (`build/gulpfile.reh.ts`) packs the extensions in `product.json`'s `builtInExtensions`, the list `bundle.mjs` fills. So the server gets the same pinned EDGE extensions as built-ins |
| `remove-branding.mjs` | Applies: the browser workbench is built from the same messages |
| `remove-copilot.mjs` | Probably applies. VSCodium builds its own servers with these patches. `gulpfile.reh.ts` names Copilot once; whether VSCodium's patch covers that line is unverified until the first build |
| `patch-upstream.mjs`, the workbench edits | Apply: the onboarding, the Welcome page, the default theme, the AI features off and the Agents window's easter egg are all in `src/vs/workbench` and `src/vs/sessions`, which the browser workbench compiles too |
| `patch-upstream.mjs`, `extensions.verifySignature` off | Applies, and is needed: the server installs and updates extensions itself (`platform/extensionManagement/node`) |
| `patch-upstream.mjs`, the rest | Not used by the server, so harmless: the installer (`code.iss`), the Windows build and file details, the update service (`electron-main`), the Start menu tile |

What the server build needs beyond the scripts:

| Need | Why |
|---|---|
| **The webview origin** | Upstream's browser workbench loads every webview from Microsoft's CDN (`https://{{uuid}}.vscode-cdn.net/...`): `product.json`'s `webviewContentExternalBaseUrlTemplate`, which `brand.mjs` keeps from upstream (it names an upstream Insiders commit), else the same CDN with the app's own commit (`environmentService.ts`). EDGEkit's commits are not on that CDN, and every webview the EDGE tools open (EDGEdeck's page, EDGEmat, EDGEfab) would ask Microsoft's servers. EDGEmods' S0 test worked through it. EDGEkit must serve them from the PC. **Decided: a second origin, and how (2026-12-19):** `remote/webviews.mjs` serves upstream's page with its origin check changed to the one workbench address that may frame it, since a tunnel has no subdomains for upstream's check, and tells the browser the same (`frame-ancestors`). The server takes that origin from a header only `remote/gate.mjs` sets, and without one the webviews stay empty, never the CDN. The choices were: a second origin (a second quick tunnel, only for webviews; a quick tunnel has no `{{uuid}}` subdomains, so webviews would share that origin with each other but not with the workbench), or the workbench's own origin, as code-server does (simpler, but a webview could then reach the workbench). Unverified which works in the loader's frame |
| **Its own data and extensions folders** | Issue #10 proposes the desktop app's `--extensions-dir`. Two processes updating one folder, with a running extension host holding its files on Windows, could leave an update half done (unverified). Proposed instead: the server's own folders under `.edgekit-server`, with the EDGE extensions as its built-ins and the same updates from Open VSX |
| **Settings that point at the PC** | EDGEdeck's library, REDcode's game folder and REDbridge. EDGEmods' S0 found EDGEdeck on an empty library, offering a deploy that would take the player's mods out of the game. Proposed: at each start, the host copies a short list of keys from the desktop user's settings into the server's Machine settings. Each EDGE extension names its keys |
| **Not twice** | In the browser, the onboarding and the Claude Code first-run install stay off: the desktop app did them. Claude Code itself in a browser-served EDGEkit is unverified |
| **Restart to Update** | The installer replaces the app folder, server included, while the host may be running it. The host must stop first: the desktop app asks it to stop before the update and starts it again afterwards, and the installer also waits on a mutex the host holds (`AppMutex` takes a list; unverified with the silent install) |
| **Size** | The server brings its own Node runtime and native modules (the desktop app's are built for Electron, not Node). Measured at the first build. Shipped inside the installer, it always matches the app, with nothing more to download and check |

### Question 2: the tray icon

**Decided by the owner on 2026-12-19: a program of its own** ("push towards the agent tray build and install, but by itself and automatic through EDGEkit", said to EDGEmods and confirmed here).

| | |
|---|---|
| Installed | By EDGEkit's installer, with nothing extra to do. Also alone, for a player without EDGEkit |
| Off until turned on | Nothing listens, no tunnel opens and nothing starts with Windows until the player turns Remote control on: a paired device controls the whole PC |
| Keeps running | With EDGEkit closed, and while EDGEkit updates |
| To settle in R1 | What it is written in (it needs a tray icon and one small window for Allow and Deny; the server brings its own Node for the rest), its name, its own link scheme (`edgekit://` works only with EDGEkit installed), its own updates when installed alone, and that EDGEkit's installer never replaces it while it runs |

The proposal before that, kept for the reasons: **a second process, from the same `EDGEkit.exe`.** Started as `EDGEkit.exe --remote-host`, it branches at the top of the app's entry point before upstream's start-up, takes its own single-instance lock (its own folder under `%APPDATA%\EDGEkit`) and uses Electron's own `Tray` for the icon and its menu (Open link, Show the QR code, Connected devices with Disconnect, Stop remote control).

| | A second process (proposed) | A patch to the desktop app's main process | A separate small program |
|---|---|---|---|
| Keeps running when the window closes | Yes | Only by changing upstream's lifecycle: on Windows the app quits when its last window closes | Yes |
| A crash | Takes only one side down | Takes the editor and remote control down together | Takes only one side down |
| To build and ship | One branch in the entry point; Electron already has `Tray` | Patches in the main process | A new program to build, ship and, later, sign (EK4) |

The **Allow and Deny** question belongs to the host, as a small window of its own, so it works with the editor closed. While the editor is open, its Command Palette commands only talk to the host. Unverified: that a branch before upstream's start-up works with its ESM bootstrap, and that a second lock on another folder keeps the two apart.

### Question 3: shared with EDGEmobile, or copied?

**Copied** (2026-12-19). The owner agreed to share it if EDGEmobile did; EDGEmobile had answered on 2026-12-13 ([EDGEmobile#3](https://github.com/Edgemodders/EDGEmobile/issues/3)): copy it, with the commit noted. The files are self-contained, the two tools' pairing rules will differ (EDGEkit has a password) and neither tool is released. Its conditions, which EDGEkit keeps: the pairing rules copied with the code and EDGEkit's own security check; a loader origin of its own; the pinned `cloudflared`. EDGEmobile opens an issue here for each security fix to those files. A shared module can come once both are stable.

The proposal was: **shared**, one module for the tunnel keeper (`cloudflared` at a pinned version and SHA-256, start, ready check, stop), pairing (the one-time key, the pairing code, signed challenges, public keys only, slower tries) and the gatekeeper's core (the session check in front of HTTP and WebSockets). Each tool keeps what sits behind the gatekeeper, its session length, its texts and its loader's origin.

| | Why |
|---|---|
| Why shared | Security code in two copies needs two fixes. EDGEkit learned this in 1.143.2: its installer had a copy of EDGEdeck's `nxm` link forwarder, so EDGEdeck's security fix needed an EDGEkit release of its own |
| Where | EDGErepo, pinned by tag, as the Nexus tool is (`v1`); EDGEkit's build clones it at the tag |
| Who | EDGEmobile's session moves its tested code out (about 740 lines in four files); EDGEkit uses it. EDGEmobile was asked the same in [EDGEmobile#3](https://github.com/Edgemodders/EDGEmobile/issues/3) and has not answered that question yet |
| If not before EDGEmobile's first release | EDGEkit copies it, with a note of the commit copied, and moves to the shared module later |

### EDGEmods' slices S3 to S5

| Slice | EDGEkit's part |
|---|---|
| **S3, Open my EDGEkit** | Built as `edgekit-remote://open` (see "R3 as built"). First proposed: a link EDGEkit registers, `edgekit://remote/open` (EDGEkit's link scheme is `edgekit`; its own workbench code takes the `remote` part). Any web page can open such a link, so EDGEkit asks at the PC before it starts anything, and sends nothing back to the page. **A link works only on a computer with EDGEkit installed.** From the PC's own browser, EDGEkit opens `http://127.0.0.1:<port>` with a one-time key. From another device the link does nothing, so there My PCs (S4) is the way in. To confirm with EDGEmods |
| **S4, My PCs** | The host makes a key of its own, registers the PC once with the player's EDGEmods sign-in, and reports each new tunnel address signed with that key. EDGEmobile asked that an entry also work with no account, and that a phone read its PC's entry with its pairing key (EDGEmobile#3); EDGEkit needs the same design |
| **S5, the password** | EDGEkit's. The rules EDGEmods proposes fit: off by default, a scrypt hash on the PC only, at least 12 characters, waits after wrong tries and shut after 20 in a day, a tray notice for each sign-in, 12-hour sessions. Recommended: the authenticator code (TOTP) required, as a paired device needs Allow at the PC and a password alone does not. The owner's call |

Also from the issue, unchanged: a paired device controls the whole PC (a terminal, every file, deploys), so sessions run out after 12 hours, a notice shows when a device connects, and **Disconnect** and **Stop** are one click away. Cloudflare can read the traffic at its edge, and the first-time text says so. EDGEdeck in the browser and in the desktop window could deploy to the same game folder at once: EDGEdeck's session checks whether it refuses a second deploy.

### Phases

Each ends with a test, and the phases that let anything in from outside end with a security check before they ship.

| Phase | Builds | The test proves |
|---|---|---|
| **R0 Server** | The server built in EDGEkit's checkout and in the release workflow, with every patch; the webview origin; its own folders; the settings copy; its size measured | On the PC, in a browser at `127.0.0.1` with the token: EDGEkit's name and theme, the EDGE extensions on the player's real library and game, no Copilot, no request to Microsoft's CDN |
| **R1 Agent and pairing** | The agent with its tray icon, its install through EDGEkit's installer, the gatekeeper, tunnel and pairing copied from EDGEmobile, the commands, sessions and notices | From a laptop and a tablet: pairing with Allow, back by key after a tunnel restart, Disconnect, Stop |
| **R2 Lifecycle** | Restart to Update with the host running; the host after the window closes; the firewall | An update finishes with remote control on, and remote control comes back after it |
| **R3** | The `edgekit-remote://open` link (S3; first proposed as `edgekit://remote/open`, changed 2027-01-01 so it works with EDGEkit Remote installed alone) | Open my EDGEkit on edgemods.ai, in the PC's own browser |
| **R4** | My PCs (S4), with EDGEmods | A paired device finds the PC from outside the home with no scan |
| **R5** | The password and authenticator code (S5) | A device never paired gets in with the password and code, and the limits hold |

### R0 as built

On the `remote` branch, 2026-12-19. `tools/build.ps1 -Server` builds it, the Release workflow's "server" box runs that alone (build only), and `node remote/agent.mjs <server folder> --local` starts it on this PC (from R1; `{"t":"local"}` on its input gives a link). About 106 MB zipped and 341 MB unpacked, so it goes inside the installer (today's download is 153 MB).

| Part | File | As built |
|---|---|---|
| The server | upstream's `vscode-reh-web-win32-x64` | Every EDGEkit patch and pinned extension. A token of its own at each start, in a file, not on the command line. Listens on 127.0.0.1 only, telemetry off, its data in `~/.edgekit-server` |
| The front | replaced in R1 by the gatekeeper, `remote/gate.mjs` | What the browser talks to |
| The webviews | `remote/webviews.mjs` | From the PC, on an address with a name of its own |
| The settings | `remote/settings.mjs` | 17 settings that say where things are (the game, EDGEdeck's library, REDbridge and the like), copied from the desktop EDGEkit at each start. No other setting and no key |

| Found by building and testing it | What EDGEkit does |
|---|---|
| A browser shares cookies between the ports of one name, and the server's token is in a cookie a page can read: on 127.0.0.1 for both, an extension's webview could have taken it | The workbench is 127.0.0.1 and the webviews localhost; with tunnels, two host names. The test checks it |
| Upstream's server build leaves out the browser parts of 19 of its own extensions, so TypeScript and JavaScript help failed to start | `tools/server-web-parts.mjs` adds them, and `check-server.mjs` fails without them |
| Upstream starts light in a browser | REDnode HUD, as on the desktop |
| The build translates TypeScript without checking it, so a type error in a patch passed | The workflow type-checks the workbench, for the app too. It found one: unreachable code in an onboarding edit, fixed |
| A folder opens in Restricted Mode without asking (upstream's default, on the desktop too), and the EDGE tools stay off until it is trusted | EDGEkit asks the first time a folder opens, on the desktop too (the owner's yes, 2026-12-19) |

Tested by script (`tools/server-test.mjs`, a headless Chrome, scratch folders), 13 of 13: the name and theme, the folder, the nine EDGE tools, EDGEdeck's page on the copied library, no Copilot, every extension starting, no request to Microsoft's servers, nothing without the token. **Not tested yet:** the player's real library and game, REDcode with REDbridge, another browser than Chrome, and Claude Code in the browser.

### R1 as built

On the `remote` branch, 2026-12-19, not finished: the parts are built and tested on the dev PC with a stand-in for the tunnel, then on 2026-12-20 once through two real tunnels, at the owner's OK, for a minute, on scratch folders. The name is **EDGEkit Remote**, its program `EDGEkitRemote.exe`, its link scheme `edgekit-remote` (names proposed; the owner's to change).

| Part | File | As built |
|---|---|---|
| The tray program | `remote/tray/Tray.cs` | C# on .NET Framework 4.8, which Windows 10 and 11 have, so it is one file of about 180 KB, built with Windows' own compiler (`tools/build-tray.mjs`). On and off, the QR code and Copy the link, Allow and Deny, the devices with Disconnect and Remove, a notice for each device that connects. It starts the agent in a Windows job, which ends everything with it, however it ends. Closed while off, it ends. It refuses to turn on when started as administrator |
| The agent | `remote/agent.mjs` | Owns the server, the gatekeeper, the tunnels and pairing. Run by the server's own `node.exe`; talks to the tray program in lines of JSON, and stops when that goes |
| The gatekeeper | `remote/gate.mjs` | The only thing a browser or a tunnel reaches. Without a session every page is "Not found." It adds the server's token itself, whatever the browser sends |
| Pairing | `remote/devices.mjs` | EDGEmobile's `phones.mjs` at ca17369, for plain requests: the one-time key and Allow for a new device, a signed challenge naming the address for a known one |
| The tunnels | `remote/tunnel.mjs` | EDGEmobile's pinned `cloudflared` and ready check; two quick tunnels, one for the workbench and one for the webviews. No keeper: the job does that |
| The connecting page | `remote/loader` | For `remote.edgemodders.ai`: keeps the device's key, which no page can read, and talks only to `*.trycloudflare.com`. **Not put up yet** |

How a device gets in:

| Step | What |
|---|---|
| 1 | The QR code opens `https://remote.edgemodders.ai/#<tunnel>.<one-time key>`. The key works once, for 60 seconds |
| 2 | After a click on **Connect**, the page signs a challenge that names this PC's address. A new device waits for Allow, with the same six digits on both screens. Deny has the focus, and Allow can be pressed after 1.5 seconds |
| 3 | It gets a ticket (one use, 30 seconds) and opens the PC's address, which trades the ticket for a session: a cookie no page can read, for that address only, for 12 hours |
| 4 | Disconnect ends the session and its live connections at once. Remove also forgets the device. A new tunnel address ends every session of the old one |

A link (`edgekit-remote://`) only opens the window. It never turns anything on and never allows a device.

| Test, all on the dev PC | Result, 2026-12-19 |
|---|---|
| `tools/gate-test.mjs`: who must not get in, and what the review found (also in the workflow) | 67 of 67 |
| `tools/server-test.mjs`: the whole path in a headless Chrome, with a self-signed stand-in for Cloudflare and `remote.edgemodders.ai` | 26 of 26 |
| `tools/server-test.mjs ... real`: the same through two real Cloudflare tunnels, with only the connecting page played on the PC; as a stranger over the internet too | 29 of 29 (2026-12-20): on in 12 s, the editor open 12 s later, the address dead once off |
| `tools/server-test.mjs ... local`: opened on the PC, no tunnel | 14 of 14 |
| `tools/tray-test.mjs`: the tray program's real buttons, on a hidden desktop; the QR code is read back from the picture | 17 of 17 |
| A security review by a reader who did not write it | No way in found for a stranger. 14 findings, below |

Built whole by the Release workflow's "server" box at 64da4a2 (2026-12-19; artifact `EDGEkitRemote`, 111 MB zipped, 351 MB unpacked): the browser and tray tests above pass on its editor, with the repo's agent and a test build of the tray program; its own tray program opens turned off, reads no option and ends when closed. Turn on was not pressed in that one, as it opens a real tunnel.

**The security review** (2026-12-19, by a reader who did not write the code, who ran attacks against the gate, the real server and Chrome):

| Found | Now |
|---|---|
| One odd request to the webviews' address, with no sign-in, stopped everything | Addresses are compared, never parsed, and nothing a stranger sends can throw |
| On this PC, another program's port on 127.0.0.1 was sent the session and the server's token (a browser shares cookies between ports) | Two random names under `.localhost`, new at each start |
| Another program could take `localhost` on IPv6 and become the webviews' address | Both loopback addresses are taken, or it does not start |
| A website could open the editor on a device already allowed, hold its window, and send messages into the extensions' pages | The connecting page waits for a click, and the editor's window cannot be held by the site that opened it |
| Every webview had one origin, so a bad page in one could act as another | On this PC each has its own again. **Through the tunnels still open:** a quick tunnel has no subdomains. The owner accepted it for the preview with a warning in the window (2026-12-20) |
| A stranger could fill the list of challenges, so nobody could connect | A challenge proves itself, and there is no list |
| A device that only read files was never announced or listed | Every sign-in gives a notice and is listed, this PC's browser too |
| A link could have set the tray program's test options | Only a test build has them. The released one reads no argument |
| A link clicked inside the editor could make the PC contact a stranger's network share, as a file, a folder, a workspace or a payload | No link may carry one. A folder on a share still opens from inside the editor |
| Smaller ones: a device list that cannot be saved, downloads that outlived Disconnect, answers that never ended, odd codes and long names, files on network shares, the player's own `cloudflared` settings | Fixed |

Checked again the same day by the same reviewer, against the fixed code: 11 of the 14 confirmed closed; what was left of the shares and of holding requests open, and three small new ones, were fixed after that and have checks of their own, not seen by the reviewer. Known and left as they are:

| Left | Why |
|---|---|
| Through a tunnel, every tool's page shares one origin | A quick tunnel has no subdomains. A tunnel with a wildcard address of its own would remove it |
| Someone who knows the tunnel's address can crowd it with requests | A quick tunnel carries a limited number at once. Off and on gives a new address |
| On this PC, a page of an extension that works together with another program there could get the session | The page must be told which address frames it |

**A firewall that blocks programs by default** (the owner's does) stops `cloudflared` the first time, and the window says so: allow it, then turn it on again. One rule for each place and version.

**Not done yet:** the connecting page on its address; a phone or another PC; other browsers; the tray icon itself and its notices seen by a person (the hidden desktop has no taskbar); the link scheme's registration; its install by EDGEkit's installer; sign-ins that come back from another site (the session cookie does not go with them; GitHub's one-time code does not need it); the commands in the Command Palette; the PC asleep or offline.

### R3 as built

Asked by EDGEmods' session with the owner's yes in its chat (2027-01-01; plan on [#10](https://github.com/Edgemodders/EDGEkit/issues/10#issuecomment-8273140107)): **Open my EDGEkit** on edgemods.ai/editor opens the player's own EDGEkit, served by EDGEkit Remote, in the PC's own browser. On the `remote` branch, 2027-01-01.

| Part | As built |
|---|---|
| The link | `edgekit-remote://open`, EDGEkit Remote's own scheme, so it works with EDGEkit Remote installed alone. Compared whole (case aside, a closing `/` allowed); nothing in it is read. A released build reads no other argument; any other text only opens the window, as before |
| Reaching the running one | A second start with the link sets the event `Local\EDGEkitRemoteOpen` and ends; without it, `Local\EDGEkitRemoteShow` as before |
| The question | "Open EDGEkit in this PC's browser? A web page asked for it. Allow only if you just chose Open my EDGEkit. It opens on this PC only: no other device can get in this way." Deny has the focus, Escape and closing deny, Allow can be pressed after 1.5 s. A second link while it shows only brings it forward |
| After Allow | Off: the agent starts with `--local` (no tunnel, no device code: **Connect a device** stays hidden), and once on, its `{ t: 'local' }` one-time address opens in the default browser. Already on: only the address opens. Starting as administrator is still refused |
| What it never does | Send anything back to the page, open a tunnel, allow a device, set an option |

| Test | Result, 2027-01-01 |
|---|---|
| `tools/tray-test.mjs` with the new steps (a test build writes the address to a file instead of opening the PC's browser, `EDGEKIT_REMOTE_TEST_OPENED`): the question first with Deny focused and Allow waiting, nothing running; Deny starts nothing; Allow starts it on this PC only, no device code, the one-time address answers (HTTP 200); Turn off leaves nothing | 22 of 22 (the first run stopped at an older step with no answer from the hidden desktop's helper, a stray tray program left behind and stopped; the second run passed whole) |

The test now refuses a work folder that exists without its mark (the owner's folder rule).

**The first release: this PC only** (the owner, 2027-01-01: EDGEkit Remote goes in the release after 1.143.5, with only Open my EDGEkit on this PC until R1's test from another device has passed). The tray program is built without `TUNNELS`: its button is **Open in this PC's browser** (no question: the PC itself pressed it), with no Turn on, no device code, no Cloudflare text and no preview warning; Open my EDGEkit's link asks as above. Test builds have the tunnels (`build-tray.mjs test`); `test-here` is the released window with the test options, and `tray-test.mjs --here-only` tests it: 11 of 11 (2027-01-01), beside 22 of 22 with the tunnels.

**In EDGEkit's installer** (R1's install steps, for this):

| Part | As built |
|---|---|
| The build | `build.ps1 -WithRemote`: after the app, the server (`vscode-reh-web-win32-x64-min`, the extensions' browser parts, `check-server.mjs`) and the released tray program go into the app's `remote` folder, before the installer is made. The Release workflow builds that way on the `remote` branch and tests the gatekeeper |
| What the installer adds | The `remote` folder with the rest of the app; `edgekit-remote://` under the user's own classes (`HKCU\Software\Classes\edgekit-remote`, its command `"{app}\remote\EDGEkitRemote.exe" "%1"`), removed on uninstall; **EDGEkit Remote** in the Start menu. Only when the build has it (`HasEdgekitRemote`, which also sees `{app}\_\remote` while a Restart to Update stages the files) |
| A running EDGEkit Remote | An install by hand and the uninstaller end it first, only when its lock `Local\EDGEkitRemote` says one runs (`taskkill /F /T /IM EDGEkitRemote.exe`; its job ends the server). The first build filtered `taskkill` by user name, which looks up every process's owner: on the dev PC that hung the installer for minutes with nothing to end (the owner's EK10, 2027-01-01; the installer was cancelled before it copied anything, and EDGEkit stayed as it was). A Restart to Update stages the new files while EDGEkit runs and leaves it alone: an update with it running is R2's to make smooth |
| What stays after uninstalling | `~/.edgekit-server`, as `%APPDATA%\EDGEkit` and `~/.edgekit` stay |
| `check-build.mjs` | The tray program, the agent, the server and its notices are in the app's `remote` folder, and the tray program is not a test build |

Nothing starts with Windows, and EDGEkit Remote stays off until the player opens it.

**The owner's test, EK10, passed on 2027-01-02**, all of 10.1 to 10.7, on the fixed build 0ced685 (run 53161153728): the install with EDGEkit Remote (Help, About 0ced685; EDGEkit Remote in the Start menu), the link by Windows+R (Deny started nothing; Allow opened EDGEkit in the browser with the EDGE tools), the look in the browser, Turn off from the Start menu, and Open my EDGEkit on EDGEmods' test page on this PC (`http://localhost:8800/editor`, EDGEmods ef418ab with the link on). The first build's installer had hung at its `taskkill` and was cancelled part way, which left EDGEkit broken (its `out` and `extensions` folders already removed) until the fixed build's install.

**A link's first start: only the question** (the owner, 2027-01-02, after the test: "only the question with no main window behind it so people aren't confused what to click on"). When the link starts EDGEkit Remote, it shows the question alone; Deny then ends the program, Allow opens the browser and leaves only the tray icon, with a notice that it is on and where to turn it off. A link to a running EDGEkit Remote only asks, as before; the Start menu still opens its window.

**Built by the build-only run 53090771852** (2027-01-01, 5170e80, the `remote` branch with `main` merged: the ring, the Discord links, the raised pins): 24 minutes; `check-build` passed with EDGEkit Remote in the app and the tray program not a test build; the gatekeeper 67 of 67. The installer is 233 MB (161 MB without EDGEkit Remote); the app's `remote` folder 356 MB unpacked. Against that build's own server: `tray-test.mjs --here-only` 11 of 11 and with the tunnels 22 of 22 (test builds of the tray program), and `server-test.mjs ... local` 14 of 14 in a headless Chrome (EDGEkit's name and HUD theme, the trust question, the PC's folder, the EDGE tools, no Copilot, EDGEdeck's page from the second address, no request to Microsoft, every extension starting, nothing left after Off). The released tray program itself was not run on the dev PC: it reads no test options, so it would use the real `~/.edgekit-server` and copy the real desktop settings. Not tested: the installer's own steps (the link's registration, the Start menu entry, ending a running EDGEkit Remote), which need an install. `server-test.mjs`, like the other tests, now clears only inside a work folder of its own. **Not done yet for R3:** a release carrying it (the one after 1.143.5, from `main` once 1.143.5 is out and this branch is merged), EDGEkit Remote's installer on its own, and the owner's hand test: on the PC's own browser, edgemods.ai/editor › Open my EDGEkit › Allow at the PC › EDGEkit in the tab with the EDGE tools.

### Remote control: decisions

Decided by the owner on 2026-12-19 ("I agree with your recommendations").

| Decision | Decided |
|---|---|
| The tray | The agent, a program of its own, installed by EDGEkit's installer or alone, off until turned on (question 2) |
| The server inside the installer, or downloaded on first use | Inside: 106 MB zipped, measured in R0 |
| Shared or copied | Copied: the owner agreed to share if EDGEmobile did, and it asked for a copy (question 3) |
| The webview origin | A second address, from the PC, never Microsoft's servers; the workbench's own origin only if that fails |
| An authenticator code (TOTP) with the password | Required |
| The loader's origin | `remote.edgemodders.ai`; EDGEweb sets it up for R1 |


## Linux (proposed)

**L1 and L2 built 2026-12-15, on the `linux` branch; installed and started on GitHub's Ubuntu 22.04 runner, not on a real desktop yet** (the owner: "yes ... design first", then "start L1 with those recommendations", then "start L2", 2026-12-15). REDbridge's session asked in [#11](https://github.com/Edgemodders/EDGEkit/issues/11) (2026-12-14, at the owner's ask) for a Linux build of the EDGEkit app. The owner wants to test it on the Linux laptop (Pop!_OS 22.04, Flatpak Steam, game 2.51 under Proton) before REDbridge's `linux-native` branch merges into its main. **Nothing is released:** this is a build for a test, kept on a `linux` branch, and Windows stays the only released platform until the owner says otherwise. What REDbridge has ready (a self-contained `REDbridge-<version>-linux-x64.zip`, what works natively and what does not) is in the issue and in [REDbridge's Linux notes](https://github.com/Edgemodders/REDbridge/blob/linux-native/docs/linux.md).

Packaging (the owner's decision, 2026-12-14, in the issue): `.tar.gz`, `.deb` and `.rpm`, from upstream's Linux build tasks on an Ubuntu runner. AppImage optional. Flatpak only later, if people ask: its sandbox gets in the way of the Steam library, starting REDbridge, Node and `npx`, `protontricks`, and writing into the Proton prefix.

### What upstream gives

Read in the 1.143.1 checkout (`E:\Modding\EDGEkit-build\k5\vscode`) on 2026-12-15, before the first build. What the builds then found is after this table.

| Part | Upstream |
|---|---|
| The app | `vscode-linux-x64-min` builds `VSCode-linux-x64` beside the checkout (the same as `VSCode-win32-x64`), named by `applicationName` (`edgekit`) |
| `.deb` | `vscode-linux-x64-prepare-deb`, then `vscode-linux-x64-build-deb` (`fakeroot dpkg-deb`), into `.build/linux/deb/amd64/deb` |
| `.rpm` | `vscode-linux-x64-prepare-rpm`, then `vscode-linux-x64-build-rpm` (`rpmbuild`), into `.build/linux/rpm/x86_64` |
| `.tar.gz` | No task. Microsoft's pipeline tars `VSCode-linux-x64` itself; EDGEkit's script does the same |
| Desktop files | `resources/linux/code.desktop` (the app) and `code-url-handler.desktop`, whose `MimeType=x-scheme-handler/@@URLPROTOCOL@@` becomes `x-scheme-handler/edgekit` from `product.json`'s `urlProtocol`. So `edgekit://` links (Claude Code's plugin link, EDGEdeck's) work with no change |
| Icon | `resources/linux/code.png`, installed as `/usr/share/pixmaps/<linuxIconName>.png` (`edgekit.png`); the `.rpm` also takes `resources/linux/rpm/code.xpm` |
| Updates | `updateService.linux.ts` asks `{updateUrl}/latest-linux-x64.json` with EDGEkit's patch, and on Linux only says an update exists and opens the download page: it never installs one. The file is `{}` (nothing new) until there is a Linux release; without it, the check failed with a 404 (the L2 run) |

Found by building it on GitHub's `ubuntu-22.04` runner (2026-12-15, five runs):

| Found | What EDGEkit does |
|---|---|
| Linux's `tar` is GNU tar and reads no zip, so it cannot unpack a VSIX | `bundle.mjs` unpacks with `unzip` on Linux |
| Ubuntu 22.04's GCC 11 cannot compile native modules against Electron 43's V8 headers (`native-keymap`) | `build-linux.mjs` loads upstream's own Linux toolchain, as its CI does (`build/azure-pipelines/linux/setup-env.sh`): a glibc 2.28 sysroot, Chromium's clang and Electron's libc++. It needs `npm ci` in the checkout's `build` folder first, and writes `~/.gyp/include.gypi`, so run the script on a runner, or on a computer where that is fine |
| The `.deb` and `.rpm` steps look for `bin/edgekit-tunnel`, upstream's command-line tool in Rust, which Microsoft's CI builds apart | `patch-upstream.mjs` takes it out of the packages; EDGEkit has none on Windows either |
| The `edgekit` command stops when the shell sets a `NODE_OPTIONS` that EDGEkit's Node does not take ("--openssl-legacy-provider is not allowed in NODE_OPTIONS", the owner's laptop, 2026-12-15). Upstream's macOS launcher puts the setting aside and its terminal puts it back; its Linux launcher does neither | `patch-upstream.mjs` does both on Linux (659513a), and `smoke-linux.mjs` checks the command with that setting. In the build of [run 49680526051](https://github.com/Edgemodders/EDGEkit/actions/runs/49680526051), not in the one the owner's test started on |
| The packages' library dependencies: one list differs from upstream's reference, by three glibc symbol versions it no longer needs (2.5 and 2.27). The newest glibc asked for is upstream's, so Pop!_OS 22.04 (glibc 2.35) has it | `patch-upstream.mjs` prints the difference instead of stopping |

What upstream's Linux files say that EDGEkit cannot ship:

| File | What it says | EDGEkit's |
|---|---|---|
| `debian/control.template`, `rpm/code.spec.template` | Maintainer and vendor Microsoft Corporation, homepage code.visualstudio.com, "Visual Studio Code is a new choice of tool...", `Provides: visual-studio-@@NAME@@` | Edgemodders, edgemodders.ai, EDGEkit's own description, no `Provides` |
| `debian/postinst.template` | Adds **Microsoft's apt repository** (`packages.microsoft.com`, `vscode.list`) unless the user says no | Removed: EDGEkit updates through its own releases, and a Microsoft repository would offer Microsoft's VS Code |
| `debian/postrm.template` | On uninstall, deletes `vscode.sources` and Microsoft's signing key, whoever put them there: removing EDGEkit would have stopped an installed VS Code's updates | Removed (found in L2) |
| `debian/templates.template` | The install's two questions (Microsoft's repository, the Copilot command) | Not in the package: its scripts ask nothing |
| `copilot-link.sh`, in the `.deb` scripts and the `.rpm` spec | Links `/usr/bin/copilot` to the Copilot shim | Removed: EDGEkit has no Copilot. VSCodium's Copilot patch leaves it in |
| `product.json`'s `linuxDesktopName` | `com.visualstudio.CodeOSS`: the name of the desktop files and the window's id, the same for every Code - OSS build | `ai.edgemodders.edgekit` |
| `code.desktop`, `code-url-handler.desktop`, `code.appdata.xml` | "Code Editing. Redefined.", `Keywords=vscode`, "Visual Studio Code. Code editing. Redefined." | EDGEkit's own line ("The Edgemodders editor for Cyberpunk 2077 mods", the Welcome page's subtitle) and keywords |

`patch-upstream.mjs` already edits files by exact text and fails loudly when upstream moves. These edits join it, as a "Linux packaging" group. Its Windows edits (`code.iss`, `electron.ts`, the Windows update service) are in the same checkout on Linux and apply unchanged: they are source files, built only for Windows.

### What EDGEkit changes

| Ask in #11 | EDGEkit's part (proposed) |
|---|---|
| 1. A build script | **`tools/build-linux.mjs`**, a Node script: fetch (git, as `fetch-vscode.ps1`), bundle, brand, remove Copilot, remove branding, patch, `npm ci`, then `vscode-linux-x64-min`, the `.deb` and `.rpm` tasks and the `.tar.gz`. No nvm-windows, signtool or Inno Setup. `build.ps1` stays as it is: it is proven, and the Windows release depends on it. `checkout.mjs` learns the platform (`VSCode-linux-x64`); `run.mjs` starts `edgekit` there; `check-build.mjs` checks the Linux app and its three packages (`--platform linux`). `release.mjs` is not changed: no Linux release yet |
| 1. The workflow | **An `ubuntu` job in the `linux` branch's `release.yml`.** A workflow started by hand must exist on `main` to be run, so a new workflow file only on the branch could not be started; Release can be started on the `linux` branch (Actions, Release, Use workflow from: linux). The `ubuntu` job (`ubuntu-22.04`, the same as REDbridge's Linux job and the owner's Pop!_OS 22.04) builds and uploads `EDGEkit-linux-x64.tar.gz`, the `.deb` and the `.rpm` as the run's artifacts. Make a release ticked on any branch but `main` stops the whole run at its first step, so the `linux` branch can never release, on Windows or Linux |
| 2. Branding | `product/linux`: `edgekit.png` (512 px) and `edgekit.xpm`, rendered by `tools/brand/icons.ps1` with the others; `brand.mjs` copies them over `resources/linux`. `linuxIconName` is already `edgekit`. The desktop and package text above. `urlProtocol` needs nothing (above) |
| 3. Bundling per platform | `bundle.mjs` takes the target from the platform (`linux-x64` or `win32-x64`), then universal, as today. **Four of the built-in extensions are on Open VSX for `win32-x64` only** (checked 2026-12-15): REDcode 0.10.18, EDGEdeck 0.37.0, EDGEmat 0.3.4 and EDGEfab 0.2.1; their workflows package with `--target win32-x64`. Until each publishes a `linux-x64` build, the Linux build leaves them out and says so, and `check-build` lists them as missing on Linux (it fails on Windows, as now). For the owner's test before then: `bundle.mjs --vsix <id>=<file>` takes a VSIX from a branch's CI artifact for one extension |
| 4. First run | **Claude Code is on Open VSX for `linux-x64`** (2.1.347, checked 2026-12-15), so the first-run install works unchanged. `edgekitFirstRun.ts` already finds Claude Code's folder through the editor's home folder (`~/.claude`), not a Windows path. EDGEchat's offer is the same as on Windows |
| 5. Nexus `nxm://` links | The `.deb` and `.rpm` never take the links on their own. The Windows installer asks once, with the box unticked when another program has them; on Linux nothing asks during install. A `MimeType=x-scheme-handler/nxm` line in an installed desktop file would make EDGEkit the default wherever no other program has the links. So the packages ship `edgekit-nxm.desktop` in the app's folder, not in `/usr/share/applications`, and EDGEdeck's **Handle Nexus download links** copies it to `~/.local/share/applications` and runs `xdg-mime default`, after asking. A desktop file's `%u` cannot sit inside a longer argument (the Desktop Entry spec), so its `Exec` is a small script in the app's `bin` that passes the link as one argument, `--open-url -- "edgekit://edgemodders.edgedeck/nxm?url=<link, encoded>"`, as EDGEdeck's Windows forwarder does since its security fix. The script must quote the link (the 1.143.2 lesson). EDGEdeck's session writes the copy and the question; EDGEkit ships the files |

### What the extensions need

These are requests to the extensions' own repos (extensions stay in their own repos), filed as issues there with the owner's OK on 2026-12-15: [REDcode#54](https://github.com/Edgemodders/REDcode/issues/54), [EDGEdeck#21](https://github.com/Edgemodders/EDGEdeck/issues/21), [EDGEmat#27](https://github.com/Edgemodders/EDGEmat/issues/27), [EDGEfab#14](https://github.com/Edgemodders/EDGEfab/issues/14), [EDGEwave#18](https://github.com/Edgemodders/EDGEwave/issues/18) and [EDGEchat#9](https://github.com/Edgemodders/EDGEchat/issues/9). The `nxm` file names in EDGEdeck's issue are proposals, to agree before either side builds them. The survey behind them is REDbridge's, made by reading code on 2026-12-14; EDGEkit added the Open VSX targets.

| Repo | Asks |
|---|---|
| REDcode | A `linux-x64` build on Open VSX. On Linux, take REDbridge's `-linux-x64.zip` and the executable `REDbridge` (not `REDbridge.exe`), set its exec bit after unzipping, no PowerShell fallback (`bridgeUpdater.ts`, `bridgeClient.ts`). `redcode.bridgePath` takes a folder holding `REDbridge`. The files it shares with REDnode in the game (hot swap, game display, the library) go inside the game's Proton prefix (`steamapps/compatdata/1091500/pfx/drive_c/users/steamuser/...`); keys stay in REDbridge's desktop keyring. The Game view stays Windows-only |
| EDGEdeck | A `linux-x64` build on Open VSX. REDbridge as REDcode (`bridgeInstall.ts`, `bridgeClient.ts`, `edgedeck.bridgePath`). The game through Steam's `libraryfolders.vdf` (`~/.local/share/Steam`, `~/.steam/steam`, Flatpak Steam's `~/.var/app/com.valvesoftware.Steam/.local/share/Steam`), not the registry. A Linux 7-Zip (`7zip-bin`'s) or `7z` on the PATH. The game's version read from its PE file in JavaScript, not PowerShell; the running check with `pgrep`; hard links compared by device, not drive letter. A check for the Steam launch option `WINEDLLOVERRIDES="winmm,version=n,b" %command%` and `vcrun2022` in the prefix, which no tool can set: show the steps. The `nxm` links on Linux (above) |
| EDGEmat, EDGEfab | A `linux-x64` build on Open VSX, and REDbridge found as `REDbridge` on Linux |
| EDGEwave | REDbridge found as `REDbridge` on Linux (it is universal already) |
| EDGEanim, EDGEfx (from EDGEkit 1.143.4) | EDGEanim is published for `win32-x64` only, so a Linux build leaves it out until it has a `linux-x64` build beside REDcode's (REDcode#54). EDGEfx is universal but needs REDcode, so it starts on Linux once REDcode does |
| EDGEchat | Its MCP servers start with `cmd /c npx ...` and `scripts/edgedeck-mcp.cmd`: POSIX launchers on Linux, and a check for Node.js, which nothing installs |

### Phases

Numbered L0 to L4, so they do not clash with K0 to K5 or R0 to R5.

| Phase | Builds | The test proves |
|---|---|---|
| **L0 Design** | This section; the extensions' issues | The owner agrees the plan |
| **L1 Build** | The `linux` branch: `build-linux.mjs`, the platform in `checkout.mjs`, `run.mjs`, `check-build.mjs` and `bundle.mjs`, the `ubuntu` job | A build-only run on the `linux` branch uploads the three packages; the Windows job still passes. **Done 2026-12-15**: [run 49613745971](https://github.com/Edgemodders/EDGEkit/actions/runs/49613745971) at 0bf5a2a, both jobs passed (Linux in 14.5 minutes), the artifact `EDGEkit-linux-x64` kept for 30 days. REDcode, EDGEdeck, EDGEmat and EDGEfab are left out (no Linux build yet), so EDGEwave and EDGEhack, which need REDcode, do not start in it |
| **L2 Brand** | `product/linux` icons; the Linux packaging edits in `patch-upstream.mjs` (text, no Microsoft repository, no Copilot link) | The packages say EDGEkit and Edgemodders, and the `.deb` adds no apt source (`dpkg-deb -I` and its scripts read). **Done 2026-12-15**: [run 49664811444](https://github.com/Edgemodders/EDGEkit/actions/runs/49664811444) at 66390a8, both jobs passed. Two checks now run on every Linux build: `tools/check-linux-packages.mjs` reads the finished `.deb` and `.rpm`, and `tools/smoke-linux.mjs` installs the `.deb` on the runner, starts EDGEkit on a virtual screen, takes a picture (artifact `linux-smoke`) and uninstalls it. Seen there: no apt source or key added or removed, the onboarding in the HUD theme, the extension host started |
| **L3 The owner's test** | Part 1, EDGEkit alone: ready since L2 (steps below). Part 2, with REDbridge and the game: the `.deb` on the Linux laptop, with REDcode's and EDGEdeck's Linux VSIX (released, or from their branches with `--vsix`) and `bridgePath` set to an unzipped `REDbridge-zip-linux` artifact | It installs and starts, opens a folder, signs in to GitHub, installs Claude Code, follows an `edgekit://` link, and REDcode and EDGEdeck reach REDbridge and the game. Then REDbridge's `linux-native` merges |
| **L4 Release** | Only if the owner decides: the `linux` branch into `main`, `release.mjs` and the manifest for `linux-x64`, the Linux files on GitHub and Nexus, the wiki | Not planned yet |

### The owner's test, part 1: EDGEkit alone

Partly run (dashboard EK7): 7.1 passed on 2026-12-15, 7.2 to 7.9 left. On the Linux laptop (Pop!_OS 22.04), with the `.deb` from run 49664811444 (artifact `EDGEkit-linux-x64`, kept until 2027-01-14). REDcode, EDGEdeck, EDGEmat and EDGEfab are not in this build, so EDGEwave and EDGEhack, which need REDcode, do not start.

| # | Do | Should see |
|---|---|---|
| 7.1 | Unzip the artifact. In a terminal in that folder: `sudo apt install ./edgekit_*_amd64.deb` | It installs and asks nothing about a repository |
| 7.2 | `ls /etc/apt/sources.list.d` | Nothing new for EDGEkit or Microsoft |
| 7.3 | Open EDGEkit from the applications menu | The EK icon in the menu and the dock; "Welcome to EDGEkit" in the dark HUD theme |
| 7.4 | Look: does the Welcome text fit inside its box? | Yes |
| 7.5 | Continue with GitHub, and follow the code it shows | Signed in |
| 7.6 | Finish the onboarding, then say yes to Claude Code's publisher question | Claude Code installs, and its icon appears |
| 7.7 | "Set up Claude Code for EDGE?": No, Thanks (EDGEchat's servers do not start on Linux yet, EDGEchat#9) | The question closes |
| 7.8 | In a terminal: `xdg-open 'edgekit://anthropic.claude-code/open?prompt=hello'` | EDGEkit comes forward, may ask to open the link, then shows a Claude Code session with "hello" in its box |
| 7.9 | Open a folder, change and save a file, close EDGEkit and open it again | The folder and the file are as left |

### Decisions for the owner

Decided 2026-12-15 (the owner: "start L1 with those recommendations"), as proposed:

| Decision | Decided |
|---|---|
| A Node build script or a shell one | Node (`build-linux.mjs`), like the other tools, so it can later build Windows too |
| Extensions with no Linux build yet | Left out and listed, with `--vsix` for the test |
| AppImage | Not in L1: `.deb` and `.rpm` cover the laptop (Pop!_OS takes the `.deb`) and the `.tar.gz` covers the rest |
| `nxm` links | Never taken by the package; EDGEdeck asks (above) |
