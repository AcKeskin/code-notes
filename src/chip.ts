import { cardRows } from "./card";
import { STATE_TEXT, type LinkState } from "./check";
import type { CodeFile, CodeSymbol } from "./codemap";
import { type CodeLink, formatCodeLink } from "./link";

/** What chips and cards need from the plugin. */
export interface Host {
	state(link: CodeLink): LinkState;
	target(link: CodeLink): { file: CodeFile; symbol?: CodeSymbol } | undefined;
	notesFor(repo: string, path: string): string[];
	/** Extra hover rows: impact and how sure the match is. */
	extraRows(link: CodeLink): Array<{ label: string; text: string }>;
	open(link: CodeLink): void;
}

const CHIP = "code-notes-chip";
const links = new WeakMap<HTMLElement, CodeLink>();

export function chipText(link: CodeLink): string {
	const name = link.path.slice(link.path.lastIndexOf("/") + 1);
	return link.anchor ? `${name} › ${link.anchor}` : name;
}

export function createChip(link: CodeLink, host: Host): HTMLElement {
	const chip = createSpan({ cls: CHIP, text: chipText(link) });
	chip.setAttr("data-code-link", formatCodeLink(link));
	links.set(chip, link);
	updateChip(chip, host);
	chip.addEventListener("click", (e) => {
		e.preventDefault();
		e.stopPropagation();
		hideCard();
		host.open(link);
	});
	chip.addEventListener("mouseenter", () => showCard(chip, link, host));
	chip.addEventListener("mouseleave", hideCard);
	return chip;
}

/** Sets the broken / unchecked look from the current codemaps. */
export function updateChip(chip: HTMLElement, host: Host): void {
	const link = links.get(chip);
	if (!link) return;
	const state = host.state(link);
	chip.toggleClass("is-broken", state === "no-repo" || state === "no-file" || state === "no-symbol");
	chip.toggleClass("is-unchecked", state === "no-map");
}

export function updateAllChips(host: Host): void {
	document.querySelectorAll<HTMLElement>(`.${CHIP}`).forEach((c) => updateChip(c, host));
}

let card: HTMLElement | null = null;

function showCard(chip: HTMLElement, link: CodeLink, host: Host): void {
	hideCard();
	card = document.body.createDiv({ cls: "code-notes-card" });
	card.createDiv({ cls: "code-notes-card-title", text: `${link.repo}/${link.path}` });
	const state = host.state(link);
	if (state !== "ok") card.createDiv({ cls: "code-notes-card-warn", text: STATE_TEXT[state] });
	const target = host.target(link);
	if (target) {
		const rows = [...cardRows(target.file, target.symbol, host.notesFor(link.repo, link.path).length), ...host.extraRows(link)];
		for (const row of rows) {
			const r = card.createDiv({ cls: "code-notes-card-row" });
			r.createSpan({ cls: "code-notes-card-label", text: row.label });
			r.createSpan({ text: row.text });
		}
	}
	card.createDiv({ cls: "code-notes-card-hint", text: "Click to open in your editor" });
	const box = chip.getBoundingClientRect();
	const below = box.bottom + 6;
	const fitsBelow = below + card.offsetHeight < window.innerHeight;
	const top = fitsBelow ? below : Math.max(4, box.top - card.offsetHeight - 6);
	const left = Math.min(box.left, window.innerWidth - card.offsetWidth - 8);
	card.setCssProps({ "--code-notes-top": `${top}px`, "--code-notes-left": `${Math.max(4, left)}px` });
}

export function hideCard(): void {
	card?.remove();
	card = null;
}
