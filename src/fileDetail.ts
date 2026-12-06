import { cardRows } from "./card";
import { impactOf } from "./impact";
import type CodeNotes from "./main";

/** File info, linked notes and actions; shared by the code panel and the map. */
export function renderFileDetail(el: HTMLElement, plugin: CodeNotes, repo: string, path: string): void {
	const file = plugin.store.maps.get(repo)?.files[path];
	if (!file) return;
	const notes = plugin.index.notesFor(repo, path);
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
			void plugin.app.workspace.openLinkText(note, "", e.ctrlKey || e.metaKey);
		});
	}
	renderImpact(el, plugin, repo, path);
	const actions = el.createDiv({ cls: "code-notes-actions" });
	actions.createEl("button", { text: "Open in editor" }).addEventListener("click", () => plugin.open({ repo, path }));
	actions.createEl("button", { text: "New note" }).addEventListener("click", () => void plugin.newNoteFor(repo, path));
}

const IMPACT_SHOWN = 12;

/** "If I change this": files that depend on it, tests, and notes about them that may go stale. */
function renderImpact(el: HTMLElement, plugin: CodeNotes, repo: string, path: string): void {
	const map = plugin.store.maps.get(repo);
	if (!map) return;
	const impact = impactOf(map, path);
	const box = el.createEl("details", { cls: "code-notes-impact" });
	const direct = impact.files.filter((f) => f.depth === 1).length;
	box.createEl("summary", {
		text: `If I change this: ${impact.files.length} files (${direct} direct), ${impact.tests.length} tests`,
	});
	const list = box.createDiv({ cls: "code-notes-impact-list" });
	for (const f of impact.files.slice(0, IMPACT_SHOWN)) {
		const row = list.createDiv({ cls: "code-notes-impact-row" });
		const slash = f.path.lastIndexOf("/");
		row.createSpan({ text: f.path.slice(slash + 1) });
		row.createSpan({ cls: "code-notes-impact-dir", text: ` ${f.depth === 1 ? "direct" : `${f.depth} steps`} · ${f.path.slice(0, slash + 1)}` });
		row.setAttribute("title", f.path);
	}
	if (impact.files.length > IMPACT_SHOWN) list.createDiv({ cls: "code-notes-empty", text: `${impact.files.length - IMPACT_SHOWN} more` });
	if (impact.tests.length) {
		const names = impact.tests.map((t) => t.slice(t.lastIndexOf("/") + 1));
		list.createDiv({ cls: "code-notes-impact-dir", text: `Tests: ${names.slice(0, 6).join(", ")}${names.length > 6 ? " …" : ""}` });
	}
	const stale = [...new Set(impact.files.flatMap((f) => plugin.index.notesFor(repo, f.path)))].sort();
	if (stale.length) {
		list.createDiv({ cls: "code-notes-card-label", text: "Notes that may go stale:" });
		for (const note of stale) {
			const a = list.createEl("a", { text: note.replace(/\.md$/, "") });
			a.addEventListener("click", (e) => {
				e.preventDefault();
				void plugin.app.workspace.openLinkText(note, "", e.ctrlKey || e.metaKey);
			});
		}
	}
}
