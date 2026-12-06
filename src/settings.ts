import { type App, PluginSettingTab, Setting } from "obsidian";
import { DEFAULTS } from "./config";
import type CodeNotes from "./main";
import { RepoModal } from "./repoModal";
import type { RepoConfig } from "./store";

export class SettingsTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: CodeNotes,
	) {
		super(app, plugin);
	}

	private editRepo(repo: RepoConfig | null): void {
		const s = this.plugin.settings;
		const others = s.repos.filter((r) => r !== repo).map((r) => r.name);
		new RepoModal(this.app, repo, others, (next) => {
			if (repo) Object.assign(repo, next);
			else s.repos.push(next);
			void this.plugin.saveRepos().then(() => this.display());
		}).open();
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const s = this.plugin.settings;
		const save = () => void this.plugin.saveSettings();

		new Setting(containerEl)
			.setName("Repos")
			.setDesc("Repos with a contexture codemap (.claude/codemap.json). Link to them as code:<name>/path.")
			.setHeading()
			.addButton((b) => b.setButtonText("Add repo").setCta().onClick(() => this.editRepo(null)));

		if (!s.repos.length) {
			containerEl.createDiv({ cls: "code-notes-empty code-notes-repo-empty", text: "No repos yet. Add one to start linking notes to code." });
		}
		for (const repo of s.repos) {
			const row = new Setting(containerEl).setName(repo.name);
			row.settingEl.addClass("code-notes-repo-row");
			const desc = row.descEl;
			desc.createDiv({ cls: "code-notes-repo-path", text: repo.folder });
			const err = this.plugin.store.errors.get(repo.name);
			const map = this.plugin.store.maps.get(repo.name);
			if (map) {
				desc.createDiv({
					cls: "code-notes-status-ok",
					text: `${Object.keys(map.files).length} files · codemap from ${map.updated ?? "unknown date"}`,
				});
			} else if (err) {
				desc.createDiv({ cls: "code-notes-status-warn", text: err });
			}
			row.addExtraButton((b) =>
				b
					.setIcon("refresh-cw")
					.setTooltip("Reload codemap")
					.onClick(async () => {
						await this.plugin.saveRepos();
						this.display();
					}),
			);
			row.addExtraButton((b) => b.setIcon("pencil").setTooltip("Edit").onClick(() => this.editRepo(repo)));
			row.addExtraButton((b) =>
				b
					.setIcon("trash")
					.setTooltip("Remove")
					.onClick(async () => {
						s.repos = s.repos.filter((r) => r !== repo);
						await this.plugin.saveRepos();
						this.display();
					}),
			);
		}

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
