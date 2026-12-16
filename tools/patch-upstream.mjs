// EDGEkit's small edits to the Code - OSS checkout, each one exact text replaced by other text.
//
//   node tools/patch-upstream.mjs
//
// Safe to run again: an edit already made is skipped. When upstream moves, an edit whose
// text is gone fails loudly, naming the edit to look at. Larger changes taken from VSCodium
// (Copilot's removal) stay in their own scripts.
//
// Each edit names a file, or a folder and a file name pattern (dir, match). It replaces the text once,
// or every copy with all: true. The text to replace can be a pattern, for one too long to quote.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkout } from './checkout.mjs';

const APPX = '/* EDGEkit: no appx */ false && ';
const STABLE = "(quality === 'stable' || quality === 'insider')";
// What the Linux packages and menus say EDGEkit is (the Welcome page's subtitle, then one sentence).
const LINUX_SUMMARY = 'The Edgemodders editor for Cyberpunk 2077 mods';
const LINUX_DESCRIPTION = 'EDGEkit is a build of Code - OSS, the open-source code editor, with the EDGE modding tools for Cyberpunk 2077 built in.';

const edits = [
  {
    // A stable-quality build packages a Windows 11 context-menu appx with Microsoft's
    // explorer-command DLL and a CLSID from product.json's win32ContextMenu, neither of which
    // EDGEkit has: packaging fails with "Cannot read properties of undefined (reading 'x64')"
    // (found in K1, 2026-10-18). As VSCodium's patches/windows/71-build-disable-appx.patch.
    // The installer's classic context menu stays.
    name: 'No Windows 11 context-menu appx (app)',
    file: 'build/gulpfile.vscode.ts',
    from: `if ${STABLE} {\n\t\t\t\tresult = es.merge(result, gulp.src('.build/win32/appx/**'`,
    to: `if (${APPX}${STABLE}) {\n\t\t\t\tresult = es.merge(result, gulp.src('.build/win32/appx/**'`,
  },
  {
    name: 'No Windows 11 context-menu appx (installer)',
    file: 'build/gulpfile.vscode.win32.ts',
    from: `if ${STABLE} {\n\t\t\tdefinitions['AppxPackage'] =`,
    to: `if (${APPX}${STABLE}) {\n\t\t\tdefinitions['AppxPackage'] =`,
  },
  {
    // Extension signatures are checked with Microsoft's vsce-sign, which is closed source and
    // not in Code - OSS, so every Open VSX install fails with "Signature verification was not
    // executed" (found in K1, 2026-10-18). Decided 2026-10-18 (design, "Decided after K0"): off by
    // default, as in other Open VSX clients. Unlike VSCodium's patch, the setting still says
    // what happens: it shows as off.
    name: 'Signature check off by default (the setting)',
    file: 'src/vs/workbench/contrib/extensions/browser/extensions.contribution.ts',
    from: 'extensions are verified to be signed before getting installed."),\n\t\t\t\tdefault: true,',
    to: 'extensions are verified to be signed before getting installed."),\n\t\t\t\tdefault: false,',
  },
  {
    // Where no settings are loaded (the command line), this fallback decides.
    name: 'Signature check off by default (the fallback)',
    file: 'src/vs/platform/extensionManagement/node/extensionManagementService.ts',
    from: 'verifySignature = isBoolean(value) ? value : true;',
    to: 'verifySignature = isBoolean(value) ? value : false;',
  },
  {
    // K2: the REDnode HUD theme (built in by bundle.mjs) is the default colour theme, also when
    // "follow the system's dark mode" is on. Upstream's "Dark 2026" stays its own default
    // elsewhere (its theme migration and picker), so only the settings' defaults change.
    name: 'Default theme: REDnode HUD',
    file: 'src/vs/workbench/services/themes/common/themeConfiguration.ts',
    from: 'default: isWeb ? ThemeSettingDefaults.COLOR_THEME_LIGHT : ThemeSettingDefaults.COLOR_THEME_DARK,',
    to: "default: isWeb ? ThemeSettingDefaults.COLOR_THEME_LIGHT : 'REDnode HUD',",
  },
  {
    name: 'Default dark theme: REDnode HUD',
    file: 'src/vs/workbench/services/themes/common/themeConfiguration.ts',
    from: "'Specifies the color theme when system color mode is dark and {0} is enabled.', formatSettingAsLink(ThemeSettings.DETECT_COLOR_SCHEME)),\n\tdefault: ThemeSettingDefaults.COLOR_THEME_DARK,",
    to: "'Specifies the color theme when system color mode is dark and {0} is enabled.', formatSettingAsLink(ThemeSettings.DETECT_COLOR_SCHEME)),\n\tdefault: 'REDnode HUD',",
  },
  {
    // K2: the Start menu tile (its logo is EDGEkit's, from tools/brand/icons.ps1).
    name: 'Start menu tile: the HUD background',
    file: 'resources/win32/VisualElementsManifest.xml',
    from: 'BackgroundColor="#2D2D30"',
    to: 'BackgroundColor="#08090D"',
  },
  {
    name: 'Start menu tile: EDGEkit',
    file: 'resources/win32/VisualElementsManifest.xml',
    from: 'ShortDisplayName="Code - OSS"',
    to: 'ShortDisplayName="EDGEkit"',
  },
  {
    // K2: EDGEkit.exe's own version details (Electron's packaging stamps the main executable).
    name: 'EDGEkit.exe details: Edgemodders',
    file: 'build/lib/electron.ts',
    from: "companyName: 'Microsoft Corporation',\n\tcopyright: 'Copyright (C) 2026 Microsoft. All rights reserved',",
    to: "companyName: 'Edgemodders',\n\tcopyright: `Copyright (C) ${new Date().getFullYear()} Edgemodders. MIT License`,",
  },
  {
    // Upstream strips the signatures of the native modules and helper programs it ships and
    // stamps "Microsoft Corporation" on all of them, for Microsoft's own signing. EDGEkit leaves
    // each one with the details its maker built in: they are Microsoft's (@vscode/*, the sign-in
    // runtime, OpenConsole) or other projects' (kerberos, @parcel/watcher), not Edgemodders'.
    name: 'Dependencies keep their own file details',
    file: 'build/gulpfile.vscode.ts',
    from: "\treturn async () => {\n\t\tconst versionedResourcesFolder = util.getVersionedResourcesFolder('win32', commit!);\n\t\tconst deps = (await Promise.all([",
    to: "\treturn async () => {\n\t\tif (/* EDGEkit: dependencies keep their own file details */ true) { return; }\n\t\tconst versionedResourcesFolder = util.getVersionedResourcesFolder('win32', commit!);\n\t\tconst deps = (await Promise.all([",
  },
  {
    // K2: the installer's publisher and links (Windows shows them in Installed apps).
    name: 'Installer: publisher and links',
    file: 'build/win32/code.iss',
    from: 'AppPublisher=Microsoft Corporation\nAppPublisherURL=https://code.visualstudio.com/\nAppSupportURL=https://code.visualstudio.com/\nAppUpdatesURL=https://code.visualstudio.com/',
    to: 'AppPublisher=Edgemodders\nAppPublisherURL=https://edgemodders.ai/\nAppSupportURL=https://github.com/Edgemodders/EDGEkit/issues\nAppUpdatesURL=https://github.com/Edgemodders/EDGEkit/releases',
  },
  {
    name: 'Installer: EDGEkitSetup.exe',
    file: 'build/win32/code.iss',
    from: 'OutputBaseFilename=VSCodeSetup',
    to: 'OutputBaseFilename=EDGEkitSetup',
  },
  {
    // On the Select Additional Tasks page the checkboxes' left edge was cut off (the user, 1.140.2 on the dev PC,
    // 2026-10-26). Inno Setup 6.4.1's TNewCheckListBox leaves room for the old checkbox bitmap (13 px) and draws a
    // wider themed checkbox (about 20 px at 150%) leftwards from there, so its left edge fell outside the list
    // (NewCheckListBox.pas, DrawItem). Its Offset, the space beside each checkbox (default 4), makes the room.
    // Moving the list did not help (the first try): the list clips its own items. Upstream's script has no
    // InitializeWizard of its own. The Finished page's "Launch EDGEkit" box is the same kind of list (RunList) and
    // was cut off too (the user, 1.140.2, 2026-11-01).
    name: 'Installer: room for the task checkboxes',
    file: 'build/win32/code.iss',
    from: '[Code]\n',
    to: '[Code]\n' +
      '// EDGEkit: room for the checkboxes (the tasks, and Launch on the Finished page), whose left edge Windows 11 drew\n' +
      '// outside the list at some display scales.\n' +
      'procedure InitializeWizard();\n' +
      'begin\n' +
      '  WizardForm.TasksList.Offset := ScaleX(8);\n' +
      '  WizardForm.RunList.Offset := ScaleX(8);\n' +
      'end;\n\n',
  },
  {
    // A box on the Select Additional Tasks page hands Nexus Mods download links (the site's "Mod manager download"
    // button, nxm://) to EDGEdeck (the user, 2026-11-01). Offered once per install: on a first install, and on the
    // first update by hand from a version that never offered it (1.140.2 and older; the user, 2026-11-01). After
    // that an update leaves the links wherever the user put them. Unticked when another program (Vortex, Mod
    // Organizer) has them.
    name: 'Installer: the Nexus links task',
    file: 'build/win32/code.iss',
    from: 'Name: "addtopath"; Description: "{cm:AddToPath}"; GroupDescription: "{cm:Other}"\n',
    to: 'Name: "addtopath"; Description: "{cm:AddToPath}"; GroupDescription: "{cm:Other}"\n' +
      'Name: "nexuslinks"; Description: "Send Nexus Mods download links (Mod manager download) to EDGEdeck"; GroupDescription: "{cm:Other}"; Check: OfferNexusLinks\n',
  },
  {
    // The command is EDGEdeck's (forwarderCommand in EDGEdeck's src/nxm.ts, its linkCommand since 0.33.0) for
    // EDGEkit.exe and edgekit://, product.json's urlProtocol: the exe with --open-url, the link one quoted argument.
    // EDGEdeck compares the exact string when it starts and rewrites it if the two differ. EDGEkit 1.140.3 to
    // 1.143.1 wrote EDGEdeck's old PowerShell forwarder, which a crafted link could break out of to run its own
    // code (EDGEdeck 0.33.0's security fix, 2026-11-21); every install, silent ones included, now replaces that one
    // when it names this EDGEkit. EDGEkit itself registers edgekit:// when it starts; the installer never has.
    name: 'Installer: the Nexus links code',
    file: 'build/win32/code.iss',
    from: 'procedure CurStepChanged(CurStep: TSetupStep);\n',
    to: [
      '// EDGEkit: Nexus Mods download links (nxm://) to EDGEdeck, the nexuslinks task.',
      'var',
      '  FirstInstall, NexusTaskSet: Boolean;',
      '  FirstInstallDir: String;',
      '',
      '// Kept per folder: after the install, EDGEkit.exe is there, and the answer must stay what it was.',
      'function IsFirstInstall(): Boolean;',
      'begin',
      '  if FirstInstallDir <> WizardDirValue() then begin',
      '    FirstInstallDir := WizardDirValue();',
      "    FirstInstall := not FileExists(AddBackslash(FirstInstallDir) + '{#ExeBasename}.exe');",
      '  end;',
      '  Result := FirstInstall;',
      'end;',
      '',
      '// Whether this install offers the box: no install has offered it yet (recorded in the uninstall key by',
      '// RegisterPreviousData), and this one is a first install or run by hand. A silent update (Restart to Update)',
      '// offers nothing and records nothing, so the next update by hand still offers it. Kept: the answer must not',
      '// change once this install records it.',
      'var',
      '  NexusOfferKnown, NexusOffer: Boolean;',
      '',
      'function OfferNexusLinks(): Boolean;',
      'begin',
      '  if not NexusOfferKnown then begin',
      '    NexusOfferKnown := True;',
      "    NexusOffer := (GetPreviousData('NexusLinksOffered', '') = '') and (IsFirstInstall() or not WizardSilent());",
      '  end;',
      '  Result := NexusOffer;',
      'end;',
      '',
      'procedure RegisterPreviousData(PreviousDataKey: Integer);',
      'begin',
      "  if OfferNexusLinks() or (GetPreviousData('NexusLinksOffered', '') <> '') then",
      "    SetPreviousData(PreviousDataKey, 'NexusLinksOffered', 'yes');",
      'end;',
      '',
      '// Another program (Vortex, Mod Organizer) has the links.',
      'function NexusLinksTaken(): Boolean;',
      'var',
      '  Cmd: String;',
      'begin',
      "  Result := RegQueryStringValue(HKCR, 'nxm\\shell\\open\\command', '', Cmd) and (Cmd <> '') and (Pos('edgemodders.edgedeck', Cmd) = 0);",
      'end;',
      '',
      '// No shell: Windows starts EDGEkit.exe with the link as one quoted argument (EDGEdeck 0.33.0).',
      'function NexusForwarder(): String;',
      'begin',
      "  Result := '\"' + ExpandConstant('{app}\\{#ExeBasename}.exe') + '\" --open-url -- \"edgekit://edgemodders.edgedeck/nxm?url=%1\"';",
      'end;',
      '',
      '// The PowerShell forwarder EDGEkit 1.140.3 to 1.143.1 wrote, when it opens this EDGEkit: replaced on any install.',
      'procedure ReplaceOldNexusForwarder();',
      'var',
      '  Cmd: String;',
      'begin',
      "  if RegQueryStringValue(HKCU, 'Software\\Classes\\nxm\\shell\\open\\command', '', Cmd)",
      "    and (Pos('powershell.exe', Lowercase(Cmd)) > 0) and (Pos('edgemodders.edgedeck', Cmd) > 0)",
      "    and (Pos(Lowercase(ExpandConstant('{app}\\{#ExeBasename}.exe')), Lowercase(Cmd)) > 0) then begin",
      "    RegWriteStringValue(HKCU, 'Software\\Classes\\nxm\\shell\\open\\command', '', NexusForwarder());",
      "    Log('Replaced the old PowerShell forwarder for Nexus Mods download links: ' + NexusForwarder());",
      '  end;',
      'end;',
      '',
      'procedure CurPageChanged(CurPageID: Integer);',
      'var',
      '  i: Integer;',
      'begin',
      '  if (CurPageID = wpSelectTasks) and not NexusTaskSet then begin',
      '    NexusTaskSet := True;',
      '    if NexusLinksTaken() then',
      '      for i := 0 to WizardForm.TasksList.Items.Count - 1 do',
      "        if Pos('Nexus Mods download links', WizardForm.TasksList.ItemCaption[i]) > 0 then",
      '          WizardForm.TasksList.Checked[i] := False;',
      '  end;',
      'end;',
      '',
      '// A silent first install never takes the links from another program.',
      'procedure SetNexusLinks();',
      'begin',
      '  ReplaceOldNexusForwarder();',
      '  if not WizardIsTaskSelected(\'nexuslinks\') or (WizardSilent() and NexusLinksTaken()) then exit;',
      "  RegWriteStringValue(HKCU, 'Software\\Classes\\nxm', '', 'URL:Nexus Mods link');",
      "  RegWriteStringValue(HKCU, 'Software\\Classes\\nxm', 'URL Protocol', '');",
      "  RegWriteStringValue(HKCU, 'Software\\Classes\\nxm\\shell\\open\\command', '', NexusForwarder());",
      "  Log('Nexus Mods download links now go to EDGEdeck: ' + NexusForwarder());",
      'end;',
      '',
      '// On uninstall: only while the links still go to this EDGEkit.',
      'procedure RemoveNexusLinks();',
      'var',
      '  Cmd: String;',
      'begin',
      "  if RegQueryStringValue(HKCU, 'Software\\Classes\\nxm\\shell\\open\\command', '', Cmd)",
      "    and (Pos(Lowercase(ExpandConstant('{app}\\{#ExeBasename}.exe')), Lowercase(Cmd)) > 0) then",
      "    RegDeleteKeyIncludingSubkeys(HKCU, 'Software\\Classes\\nxm');",
      'end;',
      '',
      'procedure CurStepChanged(CurStep: TSetupStep);',
      '',
    ].join('\n'),
  },
  {
    name: 'Installer: the Nexus links, set after the install',
    file: 'build/win32/code.iss',
    from: '  if CurStep = ssPostInstall then\n  begin\n    LogContextMenuInstallState();\n',
    to: '  if CurStep = ssPostInstall then\n  begin\n    SetNexusLinks(); // EDGEkit\n    LogContextMenuInstallState();\n',
  },
  {
    name: 'Installer: the Nexus links, removed on uninstall',
    file: 'build/win32/code.iss',
    // Upstream 1.143 put its Copilot shim's uninstall here; EDGEkit's build has no shim (it comes only from
    // Microsoft's pipeline, build/azure-pipelines/copilot-shim), so CopilotShim is never defined.
    from: '#ifdef CopilotShim\n  CopilotUninstall();\n#endif\n  if not RegQueryStringValue({#EnvironmentRootKey}',
    to: '#ifdef CopilotShim\n  CopilotUninstall();\n#endif\n  RemoveNexusLinks(); // EDGEkit\n  if not RegQueryStringValue({#EnvironmentRootKey}',
  },
  {
    // EDGEkit has no system installer to send people to.
    name: 'Installer: the administrator warning',
    file: 'build/win32/code.iss',
    from: "This User Installer is not meant to be run as an Administrator. If you would like to install VS Code for all users in this system, download the System Installer instead from https://code.visualstudio.com. Are you sure you want to continue?",
    to: "This User Installer is not meant to be run as an Administrator. Are you sure you want to continue?",
  },
  {
    // "Updating Visual Studio Code..." in every language, as VSCodium's branding patch does.
    name: 'Installer messages: EDGEkit',
    dir: 'build/win32/i18n',
    match: /^messages\..+\.isl$/,
    all: true,
    from: 'Visual Studio Code',
    to: 'EDGEkit',
  },
  {
    // K2, the trademark sweep: the icon font's VS Code logos ($(vscode), $(vscode-insiders)) show
    // as the plain window glyph instead, wherever upstream or an extension uses them.
    name: 'No VS Code logo glyph',
    file: 'src/vs/base/common/codiconsLibrary.ts',
    from: "\tvscode: register('vscode', 0xec29),\n\tvscodeInsiders: register('vscode-insiders', 0xec2a),",
    to: "\tvscode: register('vscode', 0xeb7f), // EDGEkit: the window glyph, not upstream's logo\n\tvscodeInsiders: register('vscode-insiders', 0xeb7f),",
  },
  {
    // Chat's working indicator draws upstream's logo (an experimental setting, off in stable builds);
    // EDGEkit always uses the setting's own no-icon variant.
    name: 'No VS Code logo in chat progress',
    file: 'src/vs/workbench/contrib/chat/browser/widget/chatWorkingLogo.ts',
    from: 'const noIcon = animation === ChatProgressAnimation.DrawMonochromeNoIcon;',
    to: 'const noIcon = /* EDGEkit: never upstream\'s logo */ true;',
  },
  {
    // The Agents window's easter egg swims fish shaped like upstream's logo; EDGEkit leaves it off.
    name: 'No logo fish (the setting)',
    file: 'src/vs/sessions/contrib/aquarium/browser/aquarium.contribution.ts',
    from: "\t\t\ttype: 'boolean',\n\t\t\tdefault: true,\n\t\t\tdescription: localize('sessions.developerJoy.enabled',",
    to: "\t\t\ttype: 'boolean',\n\t\t\tdefault: false,\n\t\t\tdescription: localize('sessions.developerJoy.enabled',",
  },
  {
    name: 'No logo fish (the switch)',
    file: 'src/vs/sessions/contrib/aquarium/browser/aquariumOverlay.ts',
    from: '\t\treturn this.configurationService.getValue<boolean>(SESSIONS_DEVELOPER_JOY_ENABLED_SETTING) === true;',
    to: '\t\treturn false; // EDGEkit: the fish are upstream\'s logo',
  },
  {
    // The page the browser shows after a Microsoft account sign-in (brand.mjs copies EDGEkit's
    // favicon.ico beside it).
    name: 'Microsoft sign-in page: EDGEkit',
    file: 'extensions/microsoft-authentication/media/index.html',
    from: '\t<a class="branding" href="https://code.visualstudio.com/">\n\t\tVisual Studio Code\n\t</a>',
    to: '\t<a class="branding" href="https://edgemodders.ai/">\n\t\tEDGEkit\n\t</a>',
  },
  {
    name: 'Microsoft sign-in page: no inlined VS Code logo',
    file: 'extensions/microsoft-authentication/media/auth.css',
    from: /background-image: url\('data:image\/png;base64,[A-Za-z0-9+/=]+'\);/,
    to: "background-image: url('favicon.ico');",
  },
  {
    // K2, the Welcome page: EDGEkit's walkthrough (product/welcome/edgekitWalkthrough.ts, which
    // brand.mjs copies in) comes first. Upstream's desktop setup walkthrough (Copilot, a theme
    // picker, Microsoft's videos) is hidden, not deleted: its Copilot steps stay in use, so the
    // build's unused-code check still passes.
    name: 'Welcome: EDGEkit walkthrough (the import)',
    file: 'src/vs/workbench/contrib/welcomeGettingStarted/common/gettingStartedContent.ts',
    from: "import notebookProfileContent from './media/notebookProfile.js';\n",
    to: "import notebookProfileContent from './media/notebookProfile.js';\nimport { edgekitWalkthrough } from './edgekitWalkthrough.js'; // EDGEkit\n",
  },
  {
    name: 'Welcome: EDGEkit walkthrough first',
    file: 'src/vs/workbench/contrib/welcomeGettingStarted/common/gettingStartedContent.ts',
    from: "export const walkthroughs: GettingStartedWalkthroughContent = [\n\t{\n\t\tid: 'Setup',",
    to: "export const walkthroughs: GettingStartedWalkthroughContent = [\n\tedgekitWalkthrough, // EDGEkit: its own setup walkthrough, first\n\t{\n\t\tid: 'Setup',",
  },
  {
    name: "Welcome: upstream's setup walkthrough hidden",
    file: 'src/vs/workbench/contrib/welcomeGettingStarted/common/gettingStartedContent.ts',
    from: "\t\ticon: setupIcon,\n\t\twhen: '!isWeb',",
    to: "\t\ticon: setupIcon,\n\t\twhen: 'false', // EDGEkit: replaced by EDGEkitSetup",
  },
  {
    name: 'Welcome: no "Generate New Workspace" chat entry',
    file: 'src/vs/workbench/contrib/welcomeGettingStarted/common/gettingStartedContent.ts',
    from: "\t\twhen: '!isWeb && !chatSetupHidden && !chatSetupDisabledInWorkspace',\n\t\tcontent: {\n\t\t\ttype: 'startEntry',\n\t\t\tcommand: 'command:welcome.newWorkspaceChat',",
    to: "\t\twhen: 'false', // EDGEkit: no Copilot\n\t\tcontent: {\n\t\t\ttype: 'startEntry',\n\t\t\tcommand: 'command:welcome.newWorkspaceChat',",
  },
  {
    name: "Welcome: EDGEkit's subtitle",
    file: 'src/vs/workbench/contrib/welcomeGettingStarted/browser/gettingStarted.ts',
    from: "comment: ['Shown as subtitle on the Welcome page.'] }, \"Editing evolved\"))",
    to: "comment: ['Shown as subtitle on the Welcome page.'] }, \"The Edgemodders editor for Cyberpunk 2077 mods\"))",
  },
  {
    // K2, the onboarding's first step: a plain GitHub sign-in, not Copilot's (decided 2026-10-18).
    // A GitHub account is what EDGEmods publishing needs. The Google, Apple and GitHub Enterprise
    // buttons are built but never shown, and Copilot's terms are replaced with GitHub's.
    name: 'Onboarding: why sign in',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "localize('onboarding.signIn.heroSubtitle', \"Sign in to use GitHub Copilot.\")",
    to: "localize('onboarding.signIn.heroSubtitle', \"Sign in with GitHub to publish your mods on EDGEmods and to work with your repositories.\")",
  },
  {
    name: 'Onboarding: the footer sign-in button',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "localize('onboarding.sessions.signInNudge', \"Sign in to use GitHub Copilot\")",
    to: "localize('onboarding.sessions.signInNudge', \"Sign in with GitHub\")",
  },
  {
    name: 'Onboarding: GitHub only (the start)',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "\t\tconst googleBtn = this._registerStepFocusable(this._createSignInButton(actions, 'google',",
    to: "\t\tif (/* EDGEkit: GitHub sign-in only */ (false as boolean)) {\n\t\tconst googleBtn = this._registerStepFocusable(this._createSignInButton(actions, 'google',",
  },
  {
    name: 'Onboarding: GitHub only (the end)',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "\t\t\tvoid this._handleEnterpriseSignIn();\n\t\t}));\n\t}",
    to: "\t\t\tvoid this._handleEnterpriseSignIn();\n\t\t}));\n\t\t}\n\t}",
  },
  {
    name: 'Onboarding: a plain GitHub sign-in',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "\t\t\t\textraAuthorizeParameters: { get_started_with: 'copilot-vscode' },\n\t\t\t\tprovider: socialProvider,\n",
    to: "\t\t\t\tprovider: socialProvider, // EDGEkit: not Copilot's sign-up\n",
  },
  {
    name: 'Onboarding: no Copilot setup after signing in',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "\t\t\t\t// Run chat setup in the background (sign-up, extension install, entitlement resolution)\n\t\t\t\tthis.commandService.executeCommand('workbench.action.chat.triggerSetup', undefined, {\n\t\t\t\t\tdisableChatViewReveal: true,\n\t\t\t\t\tsetupStrategy: ChatSetupStrategy.DefaultSetup,\n\t\t\t\t});\n",
    to: "\t\t\t\t// EDGEkit: no Copilot setup after signing in\n",
  },
  {
    name: "Onboarding: GitHub's terms, not Copilot's",
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "\t\t// GitHub Copilot disclaimer\n\t\tconst copilotDisclaimer = append(disclaimerCol, $('.onboarding-a-signin-disclaimer'));\n",
    to: "\t\t// EDGEkit: GitHub's own terms. Copilot's disclaimer below is built but not shown.\n" +
      "\t\tconst githubDisclaimer = append(disclaimerCol, $('.onboarding-a-signin-disclaimer'));\n" +
      "\t\tgithubDisclaimer.append(localize('onboarding.signIn.edgekit.disclaimer.prefix', \"By signing in, you agree to GitHub's \"));\n" +
      "\t\tthis._createInlineLink(githubDisclaimer, localize('onboarding.signIn.edgekit.disclaimer.terms', \"Terms of Service\"), 'https://docs.github.com/site-policy/github-terms/github-terms-of-service');\n" +
      "\t\tgithubDisclaimer.append(localize('onboarding.signIn.edgekit.disclaimer.middle', \" and \"));\n" +
      "\t\tthis._createInlineLink(githubDisclaimer, localize('onboarding.signIn.edgekit.disclaimer.privacy', \"Privacy Statement\"), 'https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement');\n" +
      "\t\tgithubDisclaimer.append(localize('onboarding.signIn.edgekit.disclaimer.suffix', \". EDGEkit itself collects no data.\"));\n" +
      "\t\tconst copilotDisclaimer = $('.onboarding-a-signin-disclaimer');\n",
  },
  {
    // Updates (design, "Updates"): upstream asks Microsoft's server, {updateUrl}/api/update/{platform}/{quality}/{commit},
    // which answers "nothing new" when the commit is current. EDGEkit's answer is a static file per platform on
    // its docs site (tools/release.mjs writes it), so the app asks for that file and decides itself
    // what is newer, by EDGEkit's version (version.json). As VSCodium's update patch, in outline.
    name: 'Updates: a static manifest per platform',
    file: 'src/vs/platform/update/electron-main/abstractUpdateService.ts',
    from: "\tconst url = new URL(`${baseUpdateUrl}/api/update/${platform}/${quality}/${commit}`);\n\n\tif (options?.background) {\n\t\turl.searchParams.set('bg', 'true');\n\t}\n\n\turl.searchParams.set('u', options?.internalOrg ?? 'none');\n\n\treturn url.toString();\n}\n",
    to: "\t// EDGEkit: a static manifest per platform (design, \"Updates\"); the app decides what is newer (isNewerVersion).\n" +
      '\treturn `${baseUpdateUrl}/latest-${platform}.json`;\n}\n\n' +
      '// EDGEkit: true when version a (such as 1.140.2) is newer than version b, comparing the numbers in turn.\n' +
      'export function isNewerVersion(a: string, b: string): boolean {\n' +
      '\tconst x = a.split(\'.\').map(n => parseInt(n, 10) || 0);\n' +
      '\tconst y = b.split(\'.\').map(n => parseInt(n, 10) || 0);\n' +
      '\tfor (let i = 0; i < Math.max(x.length, y.length); i++) {\n' +
      '\t\tif ((x[i] ?? 0) !== (y[i] ?? 0)) {\n' +
      '\t\t\treturn (x[i] ?? 0) > (y[i] ?? 0);\n' +
      '\t\t}\n' +
      '\t}\n' +
      '\treturn false;\n' +
      '}\n',
  },
  {
    name: 'Updates: read the manifest before a restart (import)',
    file: 'src/vs/platform/update/electron-main/abstractUpdateService.ts',
    from: "import { IRequestService } from '../../request/common/request.js';",
    to: "import { asJson, IRequestService } from '../../request/common/request.js';",
  },
  {
    // Before installing on quit, and every 5 minutes while an update waits, upstream asks again and takes
    // any answer but 204 as "a newer update exists": with a static file it would cancel the waiting update
    // on every quit. The manifest is news only when it names a version newer than the waiting one.
    name: 'Updates: read the manifest before a restart',
    file: 'src/vs/platform/update/electron-main/abstractUpdateService.ts',
    from: "\t\t\tconst statusCode = context.res.statusCode;\n\t\t\tthis.logService.trace('update#isLatestVersion() - response', { statusCode });\n\t\t\t// The update server replies with 204 (No Content) when no update is available.\n\t\t\treturn statusCode === 204;\n",
    to: "\t\t\t// EDGEkit: the static manifest always names the newest release; it is news only when newer than the waiting update, or this app.\n" +
      '\t\t\tconst latest = await asJson<IUpdate>(context);\n' +
      '\t\t\tconst current = this.state.type === StateType.Ready ? this.state.update.productVersion ?? this.productService.version : this.productService.version;\n' +
      "\t\t\tthis.logService.trace('update#isLatestVersion() - response', { latest: latest?.productVersion, current });\n" +
      '\t\t\treturn !latest?.productVersion || !isNewerVersion(latest.productVersion, current);\n',
  },
  {
    // The downloaded installer and its flags live in a temp folder named vscode-<quality>-<target>-<arch>, the
    // same as an installed VS Code's: EDGEkit's first update test (2026-10-21) tried to delete VS Code's
    // waiting update there, stopped only because it was in use. EDGEkit's folder is named after the app.
    name: "Updates: EDGEkit's own download folder",
    file: 'src/vs/platform/update/electron-main/updateService.win32.ts',
    from: '\t\treturn path.join(tmpdir(), `vscode-${this.productService.quality}-${this.productService.target}-${process.arch}`);\n',
    to: '\t\treturn path.join(tmpdir(), `${this.productService.applicationName}-${this.productService.quality}-${this.productService.target}-${process.arch}`); // EDGEkit: not VS Code\'s folder\n',
  },
  {
    // A background update installs beside the running app, and inno_updater swaps it in on restart. In 1.140
    // that only works in the versioned layout (win32VersionedUpdate), which needs Microsoft's own Electron
    // build: stock Electron cannot find its files there (found 2026-10-21, design "Updates"). Without it the
    // update waits forever. Off, Restart to Update quits and runs the installer over the closed app, as for
    // a system install. The download still happens in the background.
    name: 'Updates: no background install',
    file: 'src/vs/platform/update/common/update.config.contribution.ts',
    from: "\t\t'update.enableWindowsBackgroundUpdates': {\n\t\t\ttype: 'boolean',\n\t\t\tdefault: true,",
    to: "\t\t'update.enableWindowsBackgroundUpdates': {\n\t\t\ttype: 'boolean',\n\t\t\tdefault: false, // EDGEkit: needs Microsoft's Electron (design, \"Updates\")",
  },
  {
    // The build starts the app once with a temporary profile to make its Node.js compile cache, then deletes
    // the profile at once. With EDGEkit's built-in extensions starting, Windows had not let go of the
    // extension host's log yet: EBUSY, and the build failed after the cache was made (K3, 2026-10-21).
    name: 'Compile cache: retry deleting the temporary profile',
    file: 'build/lib/nodeCompileCache.ts',
    from: '\t} finally {\n\t\tawait fs.promises.rm(portableDirectory, { recursive: true, force: true });\n\t}\n',
    to: '\t} finally {\n\t\tawait fs.promises.rm(portableDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); // EDGEkit: Windows lets go of log files late\n\t}\n',
  },
  {
    // The pty host sometimes stops before it finishes a cache write, which leaves the write's temporary file
    // (<entry>.<6 random characters>, such as e8662407.UTZlN0) beside the entries, and upstream's check failed
    // the build on it: three of four builds on the dev PC, 2026-10-23 and 2026-10-26. It is no cache entry,
    // so it is removed before the check.
    name: 'Compile cache: remove unfinished cache writes',
    file: 'build/lib/nodeCompileCache.ts',
    from: '\t\tconst cacheEntries = await fs.promises.readdir(cacheDirectory, { withFileTypes: true });\n',
    to: '\t\tfor (const entry of await fs.promises.readdir(cacheDirectory, { withFileTypes: true })) { // EDGEkit: an unfinished write leaves its temporary file\n' +
      '\t\t\tif (entry.isFile() && /^[0-9a-f]{8}\\.[A-Za-z0-9]{6}$/.test(entry.name)) {\n' +
      '\t\t\t\tconsole.log(`Removed an unfinished ${kind} cache write: ${entry.name}.`);\n' +
      '\t\t\t\tawait fs.promises.rm(path.join(cacheDirectory, entry.name));\n' +
      '\t\t\t}\n' +
      '\t\t}\n' +
      '\t\tconst cacheEntries = await fs.promises.readdir(cacheDirectory, { withFileTypes: true });\n',
  },
  {
    // The built-in extensions' licenses and notices (bundle.mjs writes the file), shipped beside upstream's.
    name: "The built-in extensions' notices in the app",
    file: 'build/gulpfile.vscode.ts',
    from: "gulp.src([product.licenseFileName, 'ThirdPartyNotices.txt', 'licenses/**']",
    to: "gulp.src([product.licenseFileName, 'ThirdPartyNotices.txt', 'ThirdPartyNotices-EDGEkit.txt', 'licenses/**']",
  },
  {
    // EDGEkit's own first-start installs (product/extensions/edgekitFirstRun.ts, copied in by brand.mjs).
    name: 'First start: install Claude Code from Open VSX',
    file: 'src/vs/workbench/contrib/extensions/browser/extensions.contribution.ts',
    from: "import { IAction } from '../../../../base/common/actions.js';\n",
    to: "import { IAction } from '../../../../base/common/actions.js';\nimport './edgekitFirstRun.js'; // EDGEkit\n",
  },
  {
    // No Copilot chat, inline suggestions or Agents window (the user, 2026-10-21: EDGEkit uses the Claude
    // Code extension instead). Upstream's own switch: it hides the chat UI and Copilot's sign-in, keeps the
    // Agents window from opening (chatSetupHidden is in its precondition) and leaves the agent host off.
    // Still a setting, so a modder can turn them back on.
    name: 'No built-in AI features (chat, Agents window)',
    file: 'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
    from: "including chat and inline suggestions.\"),\n\t\t\tdefault: false,",
    to: "including chat and inline suggestions.\"),\n\t\t\tdefault: true, // EDGEkit: Claude Code instead",
  },
  {
    // Upstream skips its onboarding when AI features are hidden, so the edit above took EDGEkit's onboarding
    // away too (found 2026-10-21: no onboarding on a first launch). EDGEkit's has no AI step left (a GitHub
    // sign-in and the personalize step; the AI preference step is not in ONBOARDING_STEPS), so it shows anyway.
    name: 'The onboarding shows with AI features hidden',
    file: 'src/vs/workbench/contrib/welcomeGettingStarted/browser/startupPage.ts',
    // The check stays, turned off, so the service it reads is still used (the build rejects an unused one).
    from: '\t\tif (this.chatEntitlementService.sentiment.hidden) {',
    to: '\t\tif (/* EDGEkit: its onboarding has no AI step */ false && this.chatEntitlementService.sentiment.hidden) {',
  },
  {
    name: 'Updates: only a newer version is an update (import)',
    file: 'src/vs/platform/update/electron-main/updateService.win32.ts',
    from: "import { AbstractUpdateService, createUpdateURL, getUpdateRequestHeaders, IUpdateURLOptions, UpdateErrorClassification } from './abstractUpdateService.js';",
    to: "import { AbstractUpdateService, createUpdateURL, getUpdateRequestHeaders, isNewerVersion, IUpdateURLOptions, UpdateErrorClassification } from './abstractUpdateService.js';",
  },
  {
    name: 'Updates: only a newer version is an update',
    file: 'src/vs/platform/update/electron-main/updateService.win32.ts',
    from: '\t\t\t\tif (!update || !update.url || !update.version || !update.productVersion) {\n',
    to: '\t\t\t\t// EDGEkit: the static manifest always names the newest release, so the app compares versions itself.\n' +
      '\t\t\t\tif (!update || !update.url || !update.version || !update.productVersion || !isNewerVersion(update.productVersion, this.productService.version)) {\n',
  },
  {
    // The onboarding's first page has the Edgemodders banner across the top (the user, 2026-10-23):
    // product/onboarding/edgemodders.svg, which brand.mjs copies into the onboarding's media folder.
    name: 'Onboarding: the Edgemodders banner',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts',
    from: "\t\tconst wrapper = append(container, $('.onboarding-a-signin'));\n",
    to: "\t\t// EDGEkit: the Edgemodders banner across the top (product/onboarding/edgemodders.svg).\n" +
      "\t\tconst banner = append(container, $<HTMLImageElement>('img.onboarding-a-signin-banner'));\n" +
      "\t\tbanner.src = FileAccess.asBrowserUri('vs/workbench/contrib/welcomeOnboarding/browser/media/edgemodders.svg').toString(true);\n" +
      "\t\tbanner.alt = 'Edgemodders';\n" +
      "\t\tconst wrapper = append(container, $('.onboarding-a-signin'));\n",
  },
  {
    name: 'Onboarding: the banner style',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/media/variationA.css',
    from: '/* Sign-In step */\n.onboarding-a-signin {\n',
    to: '/* EDGEkit: the Edgemodders banner above the sign-in step */\n' +
      '.onboarding-a-signin-banner {\n\tdisplay: block;\n\twidth: min(100%, 640px);\n\theight: auto;\n\tmargin: 4px auto 0;\n}\n\n' +
      '/* Sign-In step */\n.onboarding-a-signin {\n',
  },
  {
    // EDGEkit's GitHub sign-in uses a one-time code: upstream's GitHub sign-in only redirects back to
    // vscode:// and its siblings (extensions/github-authentication/src/common/env.ts), so for edgekit://
    // it falls back to the device code flow. Its progress toast (the code, the link, Cancel) sits at
    // z-index 2545, under the onboarding's 10000, so it was hidden behind the onboarding (found on the
    // laptop, 1.140.6, 2026-11-12). The first fix dropped the onboarding only while a sign-in ran; the
    // 1.143.1 test (2026-11-19) found extensions' first-run toasts hidden the same way (REDcode's "REDcode
    // needs REDbridge ... Install the latest release?", then its game folder question), so REDcode never
    // found the game. The onboarding now always sits at 2540: under toasts (2545), quick input (2550) and
    // dialogs (2575), still over the workbench (its parts are at 2500 and below).
    name: 'Onboarding: under toasts, quick input and dialogs',
    file: 'src/vs/workbench/contrib/welcomeOnboarding/browser/media/variationA.css',
    from: '.onboarding-a-overlay {\n\tposition: fixed;\n\tinset: 0;\n\tz-index: 10000;\n',
    to: '.onboarding-a-overlay {\n\tposition: fixed;\n\tinset: 0;\n' +
      '\tz-index: 2540; /* EDGEkit: under notification toasts (2545), quick input (2550) and dialogs (2575) */\n',
  },
  {
    // Linux packaging (design, "Linux (proposed)"). Upstream fails the .deb and .rpm when the shared
    // libraries they need differ from its reference list (build/linux/{debian,rpm}/dep-lists.ts), which
    // Microsoft's own build matches. EDGEkit's build differs from Microsoft's (no Copilot, its own built-in
    // extensions, a hosted runner), so its list may too; the packages still declare what this build needs
    // (the generator returns the list it found), and the difference is printed.
    name: 'Linux packages: their dependencies from this build',
    file: 'build/linux/dependencies-generator.ts',
    from: 'const FAIL_BUILD_FOR_NEW_DEPENDENCIES: boolean = true;',
    to: 'const FAIL_BUILD_FOR_NEW_DEPENDENCIES: boolean = false; // EDGEkit: its build is not Microsoft\'s',
  },
  {
    // Microsoft's CI builds the command-line tool (bin/<app>-tunnel, Rust, the cli folder) on its own and
    // adds it before packaging; EDGEkit does not build it, on Windows either. The .deb step failed on it:
    // "cannot read .../bin/edgekit-tunnel" (the fourth Linux run, 2026-12-15).
    name: 'Linux packages: no tunnel command-line tool',
    file: 'build/linux/dependencies-generator.ts',
    from: "\t// Add the tunnel binary.\n\tfiles.push(path.join(buildDir, 'bin', product.tunnelApplicationName));\n",
    to: "\t// EDGEkit: no tunnel binary (bin/<app>-tunnel), which its build does not make.\n",
  },
  {
    // The edgekit command runs the app as plain Node, which stops at a NODE_OPTIONS it does not know:
    // "--openssl-legacy-provider is not allowed in NODE_OPTIONS" (the owner's Linux laptop, 2026-12-15; a
    // common setting for old webpack projects). Upstream's macOS launcher puts it aside under another name,
    // which the integrated terminal puts back, on macOS only; its Linux launcher does not. With the next edit.
    name: 'Linux edgekit command: NODE_OPTIONS put aside, as on macOS',
    file: 'resources/linux/bin/code.sh',
    from: 'ELECTRON_RUN_AS_NODE=1 "$ELECTRON" "$CLI" "$@"\n',
    to: '# EDGEkit: as upstream\'s macOS launcher.\n' +
      'export VSCODE_NODE_OPTIONS="$NODE_OPTIONS"\nexport VSCODE_NODE_REPL_EXTERNAL_MODULE="$NODE_REPL_EXTERNAL_MODULE"\n' +
      'unset NODE_OPTIONS\nunset NODE_REPL_EXTERNAL_MODULE\nELECTRON_RUN_AS_NODE=1 "$ELECTRON" "$CLI" "$@"\n',
  },
  {
    name: 'Linux terminal: NODE_OPTIONS put back, as on macOS',
    file: 'src/vs/workbench/contrib/terminal/common/terminalEnvironment.ts',
    from: "\t\tif (isMacintosh) {\n\t\t\t// Restore NODE_OPTIONS if it was set\n",
    to: "\t\tif (!isWindows) { // EDGEkit: Linux too (its edgekit command puts them aside)\n\t\t\t// Restore NODE_OPTIONS if it was set\n",
  },
  {
    name: 'Linux terminal: NODE_OPTIONS put back (import)',
    file: 'src/vs/workbench/contrib/terminal/common/terminalEnvironment.ts',
    from: 'import { IProcessEnvironment, isWindows, isMacintosh, language, OperatingSystem }',
    to: 'import { IProcessEnvironment, isWindows, language, OperatingSystem }',
  },
  // L2: the Linux packages say EDGEkit and Edgemodders, and touch nothing that belongs to VS Code.
  // Upstream's install script adds Microsoft's apt repository and key, and its uninstall script deletes
  // them, an installed VS Code's too. check-build.mjs reads the finished packages for what must not be there.
  {
    name: 'Linux desktop files: comment',
    dir: 'resources/linux',
    match: /^code(-url-handler)?\.desktop$/,
    from: 'Comment=Code Editing. Redefined.\n',
    to: `Comment=${LINUX_SUMMARY}\n`,
  },
  {
    name: 'Linux desktop files: keywords',
    dir: 'resources/linux',
    match: /^code(-url-handler)?\.desktop$/,
    from: 'Keywords=vscode;\n',
    to: 'Keywords=edgekit;edgemodders;cyberpunk;modding;\n',
  },
  {
    name: 'Linux appdata: EDGEkit',
    file: 'resources/linux/code.appdata.xml',
    from: /\t<url type="homepage">[\s\S]*<\/screenshots>\n/,
    to: `\t<url type="homepage">https://edgemodders.ai</url>\n\t<summary>${LINUX_SUMMARY}</summary>\n` +
      `\t<description>\n\t\t<p>${LINUX_DESCRIPTION}</p>\n\t</description>\n`,
  },
  {
    name: '.deb control: Edgemodders',
    file: 'resources/linux/debian/control.template',
    from: /Maintainer: Microsoft Corporation[^\n]*\nHomepage: [^\n]*\n/,
    to: 'Maintainer: Edgemodders (https://github.com/Edgemodders/EDGEkit/issues)\nHomepage: https://edgemodders.ai\n',
  },
  {
    name: '.deb control: not a Visual Studio package',
    file: 'resources/linux/debian/control.template',
    from: /Provides: visual-studio-@@NAME@@\nConflicts: [^\n]*\nReplaces: [^\n]*\nDescription: [\s\S]*$/,
    to: `Description: ${LINUX_SUMMARY}\n ${LINUX_DESCRIPTION}\n`,
  },
  {
    name: '.deb install script: no Copilot helper',
    file: 'resources/linux/debian/postinst.template',
    from: '@@COPILOT_LINK_HELPER@@\n\n# Symlink bin command to /usr/bin\n',
    to: '# Symlink bin command to /usr/bin\n',
  },
  {
    name: '.deb install script: no Copilot command',
    file: 'resources/linux/debian/postinst.template',
    from: /if \[ "\$1" = "configure" \]; then\n[\s\S]*?vscode_copilot_link install "@@NAME@@" \|\| :\nfi\n\n/,
    to: "# EDGEkit: no other command than its own.\n\n",
  },
  {
    name: '.deb install script: no apt repository',
    file: 'resources/linux/debian/postinst.template',
    from: /if \[ "@@NAME@@" != "code-oss" \]; then\n[\s\S]*$/,
    to: '# EDGEkit: adds no apt repository or signing key.\n',
  },
  {
    name: '.deb uninstall script: no Copilot helper',
    file: 'resources/linux/debian/postrm.template',
    from: '@@COPILOT_LINK_HELPER@@\n\nrm -f /usr/bin/@@NAME@@\n',
    to: 'rm -f /usr/bin/@@NAME@@\n',
  },
  {
    name: '.deb uninstall script: no Copilot command',
    file: 'resources/linux/debian/postrm.template',
    from: /case "\$1" in\n\tremove\|purge\)\n[\s\S]*?\nesac\n\n/,
    to: "# EDGEkit: no other command than its own.\n\n",
  },
  {
    name: '.deb uninstall script: leaves apt repositories alone',
    file: 'resources/linux/debian/postrm.template',
    from: /RET=true\n[\s\S]*$/,
    to: '# EDGEkit: added no apt repository or signing key, so it removes none.\n',
  },
  {
    // The questions about Microsoft's repository and the Copilot command, which nothing asks now.
    name: '.deb: no install questions',
    file: 'build/gulpfile.vscode.linux.ts',
    from: "\t\tconst templates = gulp.src('resources/linux/debian/templates.template', { base: '.' })\n" +
      "\t\t\t.pipe(replace('@@NAME@@', product.applicationName))\n\t\t\t.pipe(rename('DEBIAN/templates'));\n\n" +
      '\t\tconst all = es.merge(control, templates, postinst,',
    to: '\t\t// EDGEkit: no DEBIAN/templates, as its scripts ask nothing.\n\t\tconst all = es.merge(control, postinst,',
  },
  {
    name: '.rpm spec: Edgemodders',
    file: 'resources/linux/rpm/code.spec.template',
    from: /Summary:  Code editing\. Redefined\.\n(Group:[^\n]*\n)Vendor:[^\n]*\nPackager:[^\n]*\n(License:[^\n]*\n)URL:[^\n]*\n/,
    to: `Summary:  ${LINUX_SUMMARY}\nGroup:    Development/Tools\nVendor:   Edgemodders\n` +
      'Packager: Edgemodders (https://github.com/Edgemodders/EDGEkit/issues)\nLicense:  @@LICENSE@@\nURL:      https://edgemodders.ai\n',
  },
  {
    // With the comment after it, which would be part of the description: rpm ends that at the next section.
    name: '.rpm spec: description',
    file: 'resources/linux/rpm/code.spec.template',
    from: /%description\nVisual Studio Code is [^\n]*\n\n# Don't generate build_id links[^\n]*\n# versions of VS Code[^\n]*\n/,
    to: `%description\n${LINUX_DESCRIPTION}\n\n`,
  },
  {
    name: '.rpm install script: no Copilot command or repository',
    file: 'resources/linux/rpm/code.spec.template',
    from: /%post\n@@COPILOT_LINK_HELPER@@\n[\s\S]*?\n#fi\n\n/,
    to: '%post\n# EDGEkit: no repository, and no other command than its own.\n\n',
  },
  {
    name: '.rpm uninstall script: no Copilot command',
    file: 'resources/linux/rpm/code.spec.template',
    from: /%postun\n@@COPILOT_LINK_HELPER@@\n[\s\S]*?\nfi\n\n/,
    to: '%postun\n# EDGEkit: no other command than its own.\n\n',
  },
];

for (const { name, file, dir, match, all, from, to } of edits) {
  const files = file ? [file] : readdirSync(join(checkout, dir)).filter((f) => match.test(f)).map((f) => `${dir}/${f}`);
  let made = 0;
  for (const f of files) {
    const path = join(checkout, f);
    const raw = readFileSync(path, 'utf8');
    const crlf = raw.includes('\r\n');
    const text = raw.replace(/\r\n/g, '\n');
    const count = (s) => (s instanceof RegExp ? (text.match(new RegExp(s.source, 'g')) ?? []).length : text.split(s).length - 1);
    // Made already: the new text is there and the old is not, or (when the new text contains the
    // old, as for an insertion) every copy of the old is part of a copy of the new.
    const within = typeof from === 'string' && to.includes(from);
    if (count(to) > 0 && (count(from) === 0 || (within && count(from) === count(to)))) continue;
    if (all ? count(from) === 0 : count(from) !== 1) throw new Error(`${name}: expected the text ${all ? 'at least' : 'exactly'} once in ${f}, found it ${count(from)} times. Upstream has moved; check this edit.`);
    const out = all ? text.split(from).join(to) : text.replace(from, () => to);
    writeFileSync(path, crlf ? out.replace(/\n/g, '\r\n') : out);
    made++;
  }
  console.log(`${name}: ${made ? `made${files.length > 1 ? ` in ${made} files` : ''}` : 'already made'}.`);
}
