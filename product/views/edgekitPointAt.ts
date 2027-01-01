/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Edgemodders. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

// EDGEkit: the command edgekit.pointAt, which draws a ring round a button at the top of a view, with a short
// note beside it (design, "Pointing at a button"). EDGEguide calls it for a tour step about a button
// (EDGEguide's design, "Tours", G3); VS Code has no such command, so there EDGEguide's Steps panel does it
// alone. A button in the view's ... menu gets the ring on the ... button, with "Choose ... in this menu".
// With no command, the ring goes round the view's header. Called with no view, it takes the note away.
// tools/brand.mjs copies this file in and tools/patch-upstream.mjs imports it from workbench.common.main.ts.
//
// edgekit.pointAt({ view, command?, text? }) answers 'button', 'menu' or 'view' for what it pointed at, or
// undefined when it found nothing (then nothing is drawn). The note's text is set as text, never as HTML.

import { addDisposableListener, getWindow, isHTMLElement } from '../../../../base/browser/dom.js';
import { timeout } from '../../../../base/common/async.js';
import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { localize } from '../../../../nls.js';
import { IAccessibilityService } from '../../../../platform/accessibility/common/accessibility.js';
import { isIMenuItem, MenuId, MenuRegistry } from '../../../../platform/actions/common/actions.js';
import { CommandsRegistry } from '../../../../platform/commands/common/commands.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';

const POINT_AT = 'edgekit.pointAt';

/** How long a note stays when nothing takes it away: a tour step is short. */
const MAX_SHOWN = 10 * 60 * 1000;

type Kind = 'button' | 'menu' | 'view';

interface Where {
	readonly kind: Kind;
	readonly element: HTMLElement;
}

/** The note showing, if any; a new call takes it away first. */
let current: DisposableStore | undefined;
/** Counts the calls, so one that waited cannot draw over a newer one. */
let calls = 0;

function titleOf(command: string): string | undefined {
	const title = MenuRegistry.getCommand(command)?.title;
	return typeof title === 'string' ? title : title?.value;
}

/** Whether the command is in a view's or a view container's title menus at all, so the ... button is the right place to point. */
function inTitleMenu(command: string): boolean {
	return [MenuId.ViewTitle, MenuId.ViewContainerTitle].some(menu => MenuRegistry.getMenuItems(menu).some(item => isIMenuItem(item) && item.command.id === command));
}

function shown(element: HTMLElement): boolean {
	const r = element.getBoundingClientRect();
	return element.isConnected && r.width > 0 && r.height > 0;
}

/** A button's aria-label is its title, with its shortcut after it when it has one: "Deploy (Ctrl+Alt+D)". */
function labelIs(element: HTMLElement, title: string): boolean {
	const label = element.getAttribute('aria-label') ?? '';
	return label === title || label.startsWith(`${title} (`) || label.startsWith(`${title}\n`);
}

/** The view's own header bar, then its part's title bar (where a view that is alone in its container shows its buttons, and the container's own). */
function bars(pane: HTMLElement): HTMLElement[] {
	const out: HTMLElement[] = [];
	const header = pane.querySelector<HTMLElement>('.pane-header');
	const actions = header && shown(header) ? header.querySelector<HTMLElement>('.actions') : null;
	if (actions) {
		out.push(actions);
	}
	const title = pane.closest<HTMLElement>('.part')?.querySelector<HTMLElement>('.composite.title .title-actions');
	if (title) {
		out.push(title);
	}
	return out;
}

function find(pane: HTMLElement, command: string | undefined): Where | undefined {
	if (command) {
		const title = titleOf(command);
		if (title) {
			for (const bar of bars(pane)) {
				for (const label of bar.querySelectorAll<HTMLElement>('.action-item .action-label')) {
					if (labelIs(label, title) && shown(label)) {
						return { kind: 'button', element: label };
					}
				}
			}
		}
		if (inTitleMenu(command)) {
			for (const bar of bars(pane)) {
				const more = bar.querySelector<HTMLElement>('.codicon-toolbar-more');
				if (more && shown(more)) {
					return { kind: 'menu', element: more };
				}
			}
		}
		return undefined;
	}
	const header = pane.querySelector<HTMLElement>('.pane-header');
	if (header && shown(header)) {
		return { kind: 'view', element: header };
	}
	const title = pane.closest<HTMLElement>('.part')?.querySelector<HTMLElement>('.composite.title');
	return title && shown(title) ? { kind: 'view', element: title } : undefined;
}

function clear(): void {
	current?.dispose();
	current = undefined;
}

CommandsRegistry.registerCommand({
	id: POINT_AT,
	metadata: {
		description: localize('edgekit.pointAt', "EDGEkit: draw a ring round a button at the top of a view, with a short note beside it. Called with no view, it takes the note away."),
		args: [{ name: 'where', description: '{ view: string, command?: string, text?: string }', isOptional: true }]
	},
	handler: async (accessor, arg?: unknown) => {
		const viewsService = accessor.get(IViewsService);
		const layoutService = accessor.get(IWorkbenchLayoutService);
		const motion = !accessor.get(IAccessibilityService).isMotionReduced();
		const call = ++calls;
		clear();

		const a = (arg && typeof arg === 'object' ? arg : {}) as { view?: unknown; command?: unknown; text?: unknown };
		if (typeof a.view !== 'string' || !a.view) {
			return undefined;
		}
		const command = typeof a.command === 'string' && a.command ? a.command : undefined;
		const view = await viewsService.openView(a.view, false);
		const pane: unknown = (view as { element?: unknown } | null)?.element;
		if (call !== calls || !isHTMLElement(pane)) {
			return undefined;
		}

		const store = new DisposableStore();
		current = store;
		// Header buttons show only while the mouse is over the view; keep them showing while pointing.
		const header = pane.querySelector<HTMLElement>('.pane-header');
		if (header && !header.classList.contains('actions-always-visible')) {
			header.classList.add('actions-always-visible');
			store.add(toDisposable(() => header.classList.remove('actions-always-visible')));
		}

		// The view's buttons draw a moment after it opens.
		let where = find(pane, command);
		for (let i = 0; !where && i < 10; i++) {
			await timeout(100);
			if (call !== calls) {
				return undefined;
			}
			where = find(pane, command);
		}
		if (!where) {
			clear();
			return undefined;
		}
		let at: Where = where;

		const win = getWindow(pane);
		const doc = pane.ownerDocument;
		let text = typeof a.text === 'string' ? a.text.trim().slice(0, 400) : '';
		if (at.kind === 'menu' && command) {
			const choose = localize('edgekit.pointAt.menu', "Choose \"{0}\" in this menu.", titleOf(command) ?? command);
			text = text ? `${text}\n${choose}` : choose;
		}

		const ring = doc.createElement('div');
		ring.className = 'edgekit-point-ring';
		Object.assign(ring.style, {
			position: 'fixed', zIndex: '1500', pointerEvents: 'none', boxSizing: 'border-box',
			border: '2px solid var(--vscode-focusBorder)', borderRadius: '4px', boxShadow: '0 0 8px var(--vscode-focusBorder)'
		});
		const note = doc.createElement('div');
		note.className = 'edgekit-point-note';
		note.setAttribute('role', 'status');
		Object.assign(note.style, {
			position: 'fixed', zIndex: '1500', display: text ? 'flex' : 'none', gap: '8px', alignItems: 'flex-start', maxWidth: '280px',
			padding: '6px 6px 6px 10px', borderRadius: '3px', fontSize: '12px', lineHeight: '1.4',
			background: 'var(--vscode-editorHoverWidget-background)', color: 'var(--vscode-editorHoverWidget-foreground)',
			border: '1px solid var(--vscode-focusBorder)', boxShadow: '0 2px 8px var(--vscode-widget-shadow)'
		});
		const words = doc.createElement('div');
		words.style.whiteSpace = 'pre-line';
		words.textContent = text;
		const close = doc.createElement('button');
		close.textContent = '\u00d7';
		close.title = localize('edgekit.pointAt.close', "Close");
		close.setAttribute('aria-label', close.title);
		Object.assign(close.style, {
			border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: '14px', lineHeight: '1', padding: '0 2px'
		});
		note.append(words, close);
		layoutService.getContainer(win).append(ring, note);
		store.add(toDisposable(() => {
			ring.remove();
			note.remove();
		}));
		store.add(addDisposableListener(close, 'click', () => clear()));
		if (motion) {
			const pulse = ring.animate([{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 1400, iterations: Infinity });
			store.add(toDisposable(() => pulse.cancel()));
		}

		const place = () => {
			if (!shown(at.element)) {
				// A toolbar draws its buttons again when the context changes: find it again.
				at = find(pane, command) ?? at;
			}
			if (!shown(at.element)) {
				ring.style.visibility = note.style.visibility = 'hidden';
				return;
			}
			const r = at.element.getBoundingClientRect();
			const pad = 3;
			Object.assign(ring.style, { visibility: 'visible', left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
			note.style.visibility = 'visible';
			const width = note.offsetWidth;
			const height = note.offsetHeight;
			const left = Math.max(8, Math.min(r.left + r.width / 2 - width / 2, win.innerWidth - width - 8));
			const below = r.bottom + pad + 8;
			const top = below + height <= win.innerHeight - 8 ? below : Math.max(8, r.top - pad - 8 - height);
			note.style.left = `${left}px`;
			note.style.top = `${top}px`;
		};
		place();
		const timer = win.setInterval(place, 150);
		store.add(toDisposable(() => win.clearInterval(timer)));
		const expire = win.setTimeout(() => current === store && clear(), MAX_SHOWN);
		store.add(toDisposable(() => win.clearTimeout(expire)));

		// Pressing the button it points at, or Escape, takes the note away. The ... button keeps it while its menu is open.
		store.add(addDisposableListener(win, 'pointerdown', (e: PointerEvent) => {
			if (at.kind !== 'menu' && isHTMLElement(e.target) && at.element.contains(e.target)) {
				win.setTimeout(() => current === store && clear(), 0);
			}
		}, true));
		store.add(addDisposableListener(win, 'keydown', (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				clear();
			}
		}, true));
		return at.kind;
	}
});
