import { cardRows } from "./card";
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
	const actions = el.createDiv({ cls: "code-notes-actions" });
	actions.createEl("button", { text: "Open in editor" }).addEventListener("click", () => plugin.open({ repo, path }));
	actions.createEl("button", { text: "New note" }).addEventListener("click", () => void plugin.newNoteFor(repo, path));
}
