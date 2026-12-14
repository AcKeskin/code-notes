import { existsSync } from "fs";
import { join } from "path";
import { type App, Modal, Setting } from "obsidian";
import { repoError, repoNameFrom } from "./repoForm";
import type { RepoConfig } from "./store";

/** Add or edit a repo: folder first (the name follows it), with a live check for the codemap. */
export class RepoModal extends Modal {
	private name: string;
	private folder: string;
	private nameTouched: boolean;

	constructor(
		app: App,
		private initial: RepoConfig | null,
		private otherNames: string[],
		private onSave: (repo: RepoConfig) => void,
	) {
		super(app);
		this.name = initial?.name ?? "";
		this.folder = initial?.folder ?? "";
		this.nameTouched = Boolean(initial);
	}

	onOpen(): void {
		const { contentEl } = this;
		this.titleEl.setText(this.initial ? `Edit ${this.initial.name}` : "Add a repo");
		contentEl.addClass("code-notes-repo-modal");

		let nameInput: HTMLInputElement | null = null;
		new Setting(contentEl)
			.setName("Folder")
			.setDesc("The repo's folder on this computer.")
			.addText((t) => {
				t.setPlaceholder("D:\\Dev\\Projects\\my-repo").setValue(this.folder);
				t.inputEl.addClass("code-notes-wide-input");
				t.onChange((v) => {
					this.folder = v.trim();
					if (!this.nameTouched && nameInput) {
						this.name = repoNameFrom(this.folder);
						nameInput.value = this.name;
					}
					update();
				});
				window.setTimeout(() => t.inputEl.focus(), 0);
			});
		new Setting(contentEl)
			.setName("Name")
			.setDesc("Used in links: code:<name>/path/to/file")
			.addText((t) => {
				nameInput = t.inputEl;
				t.setPlaceholder("my-repo").setValue(this.name);
				t.onChange((v) => {
					this.name = v.trim();
					this.nameTouched = true;
					update();
				});
			});

		const status = contentEl.createDiv({ cls: "code-notes-repo-status" });
		const buttons = new Setting(contentEl);
		let saveBtn: HTMLButtonElement | null = null;
		buttons.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()));
		buttons.addButton((b) => {
			saveBtn = b.buttonEl;
			b.setButtonText(this.initial ? "Save" : "Add")
				.setCta()
				.onClick(() => {
					if (repoError(this.name, this.folder, this.otherNames)) return;
					this.onSave({ name: this.name, folder: this.folder });
					this.close();
				});
		});

		const update = () => {
			status.empty();
			const error = repoError(this.name, this.folder, this.otherNames);
			if (saveBtn) saveBtn.disabled = Boolean(error);
			if (!this.folder) return;
			if (!existsSync(this.folder)) {
				status.createDiv({ cls: "code-notes-status-bad", text: "Folder not found." });
			} else if (!existsSync(join(this.folder, ".claude", "codemap.json"))) {
				status.createDiv({ cls: "code-notes-status-warn", text: "No codemap yet. After adding, use Generate codemap (or /update-codemap in the repo); it loads by itself after that." });
			} else {
				status.createDiv({ cls: "code-notes-status-ok", text: "Codemap found." });
			}
			if (error && this.name) status.createDiv({ cls: "code-notes-status-bad", text: error });
		};
		update();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
