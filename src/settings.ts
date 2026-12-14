import { type App, PluginSettingTab, requireApiVersion, Setting, type SettingDefinitionItem } from "obsidian";
import { DEFAULTS } from "./config";
import type CodeNotes from "./main";
import { RepoModal } from "./repoModal";
import type { RepoConfig } from "./store";

const REPOS = {
	name: "Repos",
	desc: "Repos with a contexture codemap (.claude/codemap.json). Link to them as code:<name>/path.",
	empty: "No repos yet. Add one to start linking notes to code.",
};
const EDITOR_URL = {
	name: "Editor link",
	desc: "Opened when you click a code link. {path} and {line} are filled in. Cursor: cursor://file/{path}:{line}",
};
const NOTES_FOLDER = {
	name: "Folder for new notes",
	desc: "New note from the code panel goes in <folder>/<repo>/.",
};
const AUTO_MODULE_NOTES = {
	name: "Keep module notes up to date",
	desc: "Rewrite the generated part of module notes (<folder>/<repo>/modules/) whenever a codemap changes. Your own text outside the block stays.",
};

const CODEMAP_SCRIPT = {
	name: "Codemap script",
	desc: "contexture's skills/update-codemap/codemap.mjs, run by Generate codemap. Leave empty to use the newest one under ~/.claude/plugins.",
};
const NODE_PATH = {
	name: "Node command",
	desc: "Runs the codemap script. Use a full path if Obsidian can't find node.",
};

export class SettingsTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: CodeNotes,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const s = this.plugin.settings;
		return [
			{
				type: "list",
				heading: REPOS.name,
				emptyState: REPOS.empty,
				addItem: { name: "Add repo", action: () => this.editRepo(null) },
				onDelete: (i) => void this.removeRepo(s.repos[i]),
				items: s.repos.map((repo) => ({
					name: repo.name,
					render: (row: Setting) => this.renderRepo(row, repo, false),
				})),
			},
			{
				type: "group",
				heading: "Other",
				items: [
					{ ...EDITOR_URL, control: { type: "text", key: "editorUrl", placeholder: DEFAULTS.editorUrl } },
					{ ...NOTES_FOLDER, control: { type: "text", key: "notesFolder", placeholder: DEFAULTS.notesFolder } },
					{ ...AUTO_MODULE_NOTES, control: { type: "toggle", key: "autoModuleNotes" } },
				],
			},
			{
				type: "group",
				heading: "Generate codemap",
				items: [
					{ ...CODEMAP_SCRIPT, control: { type: "text", key: "codemapScript", placeholder: "Find it under ~/.claude/plugins" } },
					{ ...NODE_PATH, control: { type: "text", key: "nodePath", placeholder: DEFAULTS.nodePath } },
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		const s = this.plugin.settings;
		if (key === "editorUrl") return s.editorUrl;
		if (key === "notesFolder") return s.notesFolder;
		if (key === "autoModuleNotes") return s.autoModuleNotes;
		if (key === "codemapScript") return s.codemapScript;
		if (key === "nodePath") return s.nodePath;
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const s = this.plugin.settings;
		if (key === "editorUrl") s.editorUrl = String(value).trim() || DEFAULTS.editorUrl;
		else if (key === "notesFolder") s.notesFolder = String(value).trim() || DEFAULTS.notesFolder;
		else if (key === "autoModuleNotes") s.autoModuleNotes = value === true;
		else if (key === "codemapScript") s.codemapScript = String(value).trim();
		else if (key === "nodePath") s.nodePath = String(value).trim() || DEFAULTS.nodePath;
		await this.plugin.saveSettings();
	}

	/** Fallback for Obsidian before 1.13. */
	display(): void {
		this.renderLegacy();
	}

	private renderLegacy(): void {
		const { containerEl } = this;
		containerEl.empty();
		const s = this.plugin.settings;
		const save = () => void this.plugin.saveSettings();

		new Setting(containerEl)
			.setName(REPOS.name)
			.setDesc(REPOS.desc)
			.setHeading()
			.addButton((b) => b.setButtonText("Add repo").setCta().onClick(() => this.editRepo(null)));

		if (!s.repos.length) {
			containerEl.createDiv({ cls: "code-notes-empty code-notes-repo-empty", text: REPOS.empty });
		}
		for (const repo of s.repos) this.renderRepo(new Setting(containerEl), repo, true);

		new Setting(containerEl).setName("Other").setHeading();

		new Setting(containerEl)
			.setName(EDITOR_URL.name)
			.setDesc(EDITOR_URL.desc)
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
			.setName(NOTES_FOLDER.name)
			.setDesc(NOTES_FOLDER.desc)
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
			.setName(AUTO_MODULE_NOTES.name)
			.setDesc(AUTO_MODULE_NOTES.desc)
			.addToggle((t) =>
				t.setValue(s.autoModuleNotes).onChange((v) => {
					s.autoModuleNotes = v;
					save();
				}),
			);

		new Setting(containerEl).setName("Generate codemap").setHeading();

		new Setting(containerEl)
			.setName(CODEMAP_SCRIPT.name)
			.setDesc(CODEMAP_SCRIPT.desc)
			.addText((t) => {
				t.setPlaceholder("Find it under ~/.claude/plugins")
					.setValue(s.codemapScript)
					.onChange((v) => {
						s.codemapScript = v.trim();
						save();
					});
				t.inputEl.addClass("code-notes-wide-input");
			});

		new Setting(containerEl)
			.setName(NODE_PATH.name)
			.setDesc(NODE_PATH.desc)
			.addText((t) =>
				t
					.setPlaceholder(DEFAULTS.nodePath)
					.setValue(s.nodePath)
					.onChange((v) => {
						s.nodePath = v.trim() || DEFAULTS.nodePath;
						save();
					}),
			);
	}

	/** One repo row: folder, codemap status, reload, edit and (old Obsidian only) remove. */
	private renderRepo(row: Setting, repo: RepoConfig, withRemove: boolean): void {
		row.setName(repo.name);
		row.settingEl.addClass("code-notes-repo-row");
		const desc = row.descEl;
		desc.empty();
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
		const warning = this.plugin.store.warnings.get(repo.name);
		if (warning) desc.createDiv({ cls: "code-notes-status-warn", text: warning });
		row.addExtraButton((b) =>
			b
				.setIcon("play")
				.setTooltip("Generate codemap")
				.onClick(async () => {
					await this.plugin.generateCodemap(repo);
					this.refresh();
				}),
		);
		row.addExtraButton((b) =>
			b
				.setIcon("refresh-cw")
				.setTooltip("Reload codemap")
				.onClick(async () => {
					await this.plugin.saveRepos();
					this.refresh();
				}),
		);
		row.addExtraButton((b) => b.setIcon("pencil").setTooltip("Edit").onClick(() => this.editRepo(repo)));
		if (withRemove) {
			row.addExtraButton((b) => b.setIcon("trash").setTooltip("Remove").onClick(() => void this.removeRepo(repo)));
		}
	}

	private editRepo(repo: RepoConfig | null): void {
		const s = this.plugin.settings;
		const others = s.repos.filter((r) => r !== repo).map((r) => r.name);
		new RepoModal(this.app, repo, others, (next) => {
			if (repo) Object.assign(repo, next);
			else s.repos.push(next);
			void this.plugin.saveRepos().then(() => this.refresh());
		}).open();
	}

	private async removeRepo(repo: RepoConfig | undefined): Promise<void> {
		if (!repo) return;
		const s = this.plugin.settings;
		s.repos = s.repos.filter((r) => r !== repo);
		await this.plugin.saveRepos();
		this.refresh();
	}

	private refresh(): void {
		// Obsidian 1.13+ renders getSettingDefinitions(); older versions use renderLegacy().
		if (requireApiVersion("1.13.0")) this.update();
		else this.renderLegacy();
	}
}
