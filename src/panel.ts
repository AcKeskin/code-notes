import { ItemView, type WorkspaceLeaf } from "obsidian";
import { cardRows } from "./card";
import type CodeNotes from "./main";
import { buildTree, type Folder, folderNoteCount } from "./tree";

export const PANEL_TYPE = "code-notes-panel";
const FILTER_MAX = 200;

/** Codemap file tree; each file lists the notes that link to it. */
export class CodePanel extends ItemView {
	private repo = "";
	private filter = "";
	private onlyNoted = false;
	private openFolders = new Set<string>();
	private selected: string | null = null;
	private body: HTMLElement | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: CodeNotes,
	) {
		super(leaf);
	}

	getViewType(): string {
		return PANEL_TYPE;
	}
	getDisplayText(): string {
		return "Code notes";
	}
	getIcon(): string {
		return "file-code-2";
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	render(): void {
		const root = this.contentEl;
		root.empty();
		root.addClass("code-notes-panel");
		const repos = [...this.plugin.store.repoNames];
		if (!repos.length) {
			root.createDiv({ cls: "code-notes-empty", text: "Add a repo in Settings > Code Notes." });
			return;
		}
		if (!repos.includes(this.repo)) this.repo = repos[0];

		const bar = root.createDiv({ cls: "code-notes-bar" });
		const select = bar.createEl("select", { cls: "dropdown" });
		for (const r of repos) select.createEl("option", { text: r, value: r });
		select.value = this.repo;
		select.addEventListener("change", () => {
			this.repo = select.value;
			this.selected = null;
			this.render();
		});
		const input = bar.createEl("input", { type: "search", placeholder: "Filter files", value: this.filter });
		input.addEventListener("input", () => {
			this.filter = input.value;
			this.refresh();
		});
		const toggle = bar.createEl("label", { cls: "code-notes-toggle" });
		const box = toggle.createEl("input", { type: "checkbox" });
		box.checked = this.onlyNoted;
		toggle.appendText("With notes");
		box.addEventListener("change", () => {
			this.onlyNoted = box.checked;
			this.refresh();
		});

		this.body = root.createDiv({ cls: "code-notes-body" });
		this.refresh();
	}

	/** Redraws the file list, keeping the scroll place. */
	refresh(): void {
		const body = this.body;
		if (!body) return;
		const scroll = this.contentEl.scrollTop;
		body.empty();
		this.fillBody(body);
		this.contentEl.scrollTop = scroll;
	}

	private fillBody(body: HTMLElement): void {
		const error = this.plugin.store.errors.get(this.repo);
		const map = this.plugin.store.maps.get(this.repo);
		if (!map) {
			body.createDiv({ cls: "code-notes-empty", text: error ?? "Loading…" });
			return;
		}
		const counts = this.plugin.index.countsFor(this.repo);
		let paths = Object.keys(map.files);
		if (this.onlyNoted) paths = paths.filter((p) => counts.has(p));
		if (this.filter.trim()) {
			const q = this.filter.trim().toLowerCase();
			const hits = paths.filter((p) => p.toLowerCase().includes(q)).sort();
			for (const p of hits.slice(0, FILTER_MAX)) this.fileRow(body, p, p, counts);
			if (hits.length > FILTER_MAX) body.createDiv({ cls: "code-notes-empty", text: `${hits.length - FILTER_MAX} more. Type more to narrow.` });
			if (!hits.length) body.createDiv({ cls: "code-notes-empty", text: "No files match." });
			return;
		}
		if (!paths.length) {
			body.createDiv({ cls: "code-notes-empty", text: this.onlyNoted ? "No notes link to this repo yet." : "The codemap has no files." });
			return;
		}
		this.folderChildren(body, buildTree(paths), counts, this.onlyNoted);
	}

	private folderChildren(parent: HTMLElement, folder: Folder, counts: ReadonlyMap<string, number>, openAll: boolean): void {
		for (const sub of folder.folders) {
			const details = parent.createEl("details", { cls: "code-notes-folder" });
			details.open = openAll || this.openFolders.has(sub.path);
			const summary = details.createEl("summary");
			summary.createSpan({ text: sub.name });
			const notes = folderNoteCount(sub, counts);
			summary.createSpan({ cls: "code-notes-count", text: notes ? `${sub.count} · ${notes} notes` : String(sub.count) });
			const children = details.createDiv({ cls: "code-notes-children" });
			let filled = false;
			const fill = () => {
				if (filled || !details.open) return;
				filled = true;
				this.folderChildren(children, sub, counts, openAll);
			};
			details.addEventListener("toggle", () => {
				if (details.open) this.openFolders.add(sub.path);
				else this.openFolders.delete(sub.path);
				fill();
			});
			fill();
		}
		for (const f of folder.files) this.fileRow(parent, f, f.slice(f.lastIndexOf("/") + 1), counts);
	}

	private fileRow(parent: HTMLElement, path: string, label: string, counts: ReadonlyMap<string, number>): void {
		const wrap = parent.createDiv({ cls: "code-notes-file" });
		const row = wrap.createDiv({ cls: "code-notes-file-row" });
		row.toggleClass("is-selected", this.selected === path);
		row.createSpan({ text: label });
		const n = counts.get(path);
		if (n) row.createSpan({ cls: "code-notes-badge", text: String(n) });
		const detail = wrap.createDiv({ cls: "code-notes-detail" });
		if (this.selected === path) this.fileDetail(detail, path);
		row.addEventListener("click", () => {
			const wasOpen = this.selected === path;
			this.contentEl.querySelectorAll(".code-notes-file-row.is-selected").forEach((el) => el.removeClass("is-selected"));
			this.contentEl.querySelectorAll(".code-notes-detail").forEach((el) => el.empty());
			this.selected = wasOpen ? null : path;
			if (!wasOpen) {
				row.addClass("is-selected");
				this.fileDetail(detail, path);
			}
		});
	}

	private fileDetail(el: HTMLElement, path: string): void {
		const file = this.plugin.store.maps.get(this.repo)?.files[path];
		if (!file) return;
		const notes = this.plugin.index.notesFor(this.repo, path);
		for (const row of cardRows(file, undefined, 0)) {
			const r = el.createDiv({ cls: "code-notes-card-row" });
			r.createSpan({ cls: "code-notes-card-label", text: row.label });
			r.createSpan({ text: row.text });
		}
		const list = el.createDiv({ cls: "code-notes-notes" });
		if (!notes.length) list.createDiv({ cls: "code-notes-empty", text: "No notes link here yet." });
		for (const note of notes) {
			const a = list.createEl("a", { cls: "code-notes-note", text: note.replace(/\.md$/, "") });
			a.addEventListener("click", (e) => {
				e.preventDefault();
				void this.app.workspace.openLinkText(note, "", e.ctrlKey || e.metaKey);
			});
		}
		const actions = el.createDiv({ cls: "code-notes-actions" });
		const openBtn = actions.createEl("button", { text: "Open in editor" });
		openBtn.addEventListener("click", () => this.plugin.open({ repo: this.repo, path }));
		const newBtn = actions.createEl("button", { text: "New note" });
		newBtn.addEventListener("click", () => void this.plugin.newNoteFor(this.repo, path));
	}
}
