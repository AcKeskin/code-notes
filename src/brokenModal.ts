import { type App, Modal } from "obsidian";
import { type BrokenLink, STATE_TEXT } from "./check";
import { formatCodeLink } from "./link";

/** Lists code links whose file or symbol is gone. Click one to open the note at that line. */
export class BrokenModal extends Modal {
	constructor(
		app: App,
		private broken: BrokenLink[],
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		this.titleEl.setText(this.broken.length ? `Broken code links (${this.broken.length})` : "No broken code links");
		for (const b of this.broken) {
			const row = contentEl.createDiv({ cls: "code-notes-broken" });
			const a = row.createEl("a", { text: `${b.note.replace(/\.md$/, "")}:${(b.link.noteLine ?? 0) + 1}` });
			row.createDiv({ cls: "code-notes-broken-link", text: formatCodeLink(b.link) });
			row.createDiv({ cls: "code-notes-broken-why", text: STATE_TEXT[b.state] });
			a.addEventListener("click", (e) => {
				e.preventDefault();
				this.close();
				void this.app.workspace.openLinkText(b.note, "", false, { eState: { line: b.link.noteLine } });
			});
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
