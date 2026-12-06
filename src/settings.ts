import { type App, PluginSettingTab, Setting } from "obsidian";
import { DEFAULTS } from "./config";
import type CodeNotes from "./main";

export class SettingsTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: CodeNotes,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const s = this.plugin.settings;
		const save = () => void this.plugin.saveSettings();

		new Setting(containerEl)
			.setName("Repos")
			.setDesc("Name used in links (code:<name>/path) and the repo folder on this computer. The folder needs .claude/codemap.json from contexture's /update-codemap.")
			.setHeading();

		s.repos.forEach((repo, i) => {
			const err = this.plugin.store.errors.get(repo.name);
			const loaded = this.plugin.store.maps.get(repo.name);
			new Setting(containerEl)
				.setDesc(err ?? (loaded ? `${Object.keys(loaded.files).length} files, codemap from ${loaded.updated ?? "?"}` : ""))
				.addText((t) =>
					t
						.setPlaceholder("name")
						.setValue(repo.name)
						.onChange((v) => {
							repo.name = v.trim();
						}),
				)
				.addText((t) =>
					t
						.setPlaceholder("D:\\Dev\\Projects\\my-repo")
						.setValue(repo.folder)
						.onChange((v) => {
							repo.folder = v.trim();
						}),
				)
				.addButton((b) =>
					b.setButtonText("Save").onClick(async () => {
						await this.plugin.saveRepos();
						this.display();
					}),
				)
				.addExtraButton((b) =>
					b
						.setIcon("trash")
						.setTooltip("Remove")
						.onClick(async () => {
							s.repos.splice(i, 1);
							await this.plugin.saveRepos();
							this.display();
						}),
				);
		});

		new Setting(containerEl).addButton((b) =>
			b.setButtonText("Add repo").onClick(() => {
				s.repos.push({ name: "", folder: "" });
				this.display();
			}),
		);

		new Setting(containerEl).setName("Other").setHeading();

		new Setting(containerEl)
			.setName("Editor link")
			.setDesc("Opened when you click a code link. {path} and {line} are filled in. Cursor: cursor://file/{path}:{line}")
			.addText((t) =>
				t
					.setPlaceholder(DEFAULTS.editorUrl)
					.setValue(s.editorUrl)
					.onChange((v) => {
						s.editorUrl = v.trim() || DEFAULTS.editorUrl;
						save();
					}),
			);

		new Setting(containerEl)
			.setName("Folder for new notes")
			.setDesc("New note from the code panel goes in <folder>/<repo>/.")
			.addText((t) =>
				t
					.setPlaceholder(DEFAULTS.notesFolder)
					.setValue(s.notesFolder)
					.onChange((v) => {
						s.notesFolder = v.trim() || DEFAULTS.notesFolder;
						save();
					}),
			);

		new Setting(containerEl)
			.setName("Keep module notes up to date")
			.setDesc("Rewrite the generated part of module notes (<folder>/<repo>/modules/) whenever a codemap changes. Your own text outside the block stays.")
			.addToggle((t) =>
				t.setValue(s.autoModuleNotes).onChange((v) => {
					s.autoModuleNotes = v;
					save();
				}),
			);
	}
}
