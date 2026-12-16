import { type App, PluginSettingTab, requireApiVersion, Setting, type SettingDefinitionItem } from "obsidian";
import { DEFAULTS, type Settings, type UmlDetail } from "./config";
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

const UML_DETAIL = {
	name: "Members in boxes",
	desc: "What each class box lists.",
	options: { names: "Names only", public: "Public members", all: "All members" } as Record<UmlDetail, string>,
};
const UML_ROWS = { name: "Rows per section", desc: "Fields or methods shown before \"… n more\"." };
const UML_CAP = { name: "Most classes drawn", desc: "Narrow to a folder to see the rest." };
const UML_FOCUS = {
	name: "Focus on picked class",
	desc: "Picking a class shows only it and classes this many lines away.",
	options: { "0": "Off", "1": "1 step", "2": "2 steps" } as Record<string, string>,
};
/** Class diagram toggles. The view's toolbar changes the same values. */
const UML_TOGGLES: ReadonlyArray<{ key: "umlCollapsed" | "umlHideTests" | "umlHideLoose" | "umlGroupByFolder"; name: string; desc: string }> = [
	{ key: "umlCollapsed", name: "Collapse boxes", desc: "Boxes show only the name; the picked box opens." },
	{ key: "umlHideTests", name: "Hide test classes", desc: "Classes in test folders or files, or named *Test(s)." },
	{ key: "umlHideLoose", name: "Hide loose classes", desc: "Classes with no lines to others." },
	{ key: "umlGroupByFolder", name: "Group by folder", desc: "Draw each subfolder in its own band." },
];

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
			{
				type: "group",
				heading: "Class diagram",
				items: [
					{ name: UML_DETAIL.name, desc: UML_DETAIL.desc, control: { type: "dropdown", key: "umlDetail", options: UML_DETAIL.options } },
					{ ...UML_ROWS, control: { type: "slider", key: "umlRows", min: 2, max: 20, step: 1 } },
					{ ...UML_CAP, control: { type: "slider", key: "umlCap", min: 10, max: 100, step: 5 } },
					{ name: UML_FOCUS.name, desc: UML_FOCUS.desc, control: { type: "dropdown", key: "umlFocusDepth", options: UML_FOCUS.options } },
					...UML_TOGGLES.map((t) => ({ name: t.name, desc: t.desc, control: { type: "toggle" as const, key: t.key } })),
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
		if (key === "umlDetail") return s.umlDetail;
		if (key === "umlRows") return s.umlRows;
		if (key === "umlCap") return s.umlCap;
		if (key === "umlFocusDepth") return String(s.umlFocusDepth);
		const toggle = UML_TOGGLES.find((t) => t.key === key);
		if (toggle) return s[toggle.key];
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const s = this.plugin.settings;
		if (key === "editorUrl") s.editorUrl = String(value).trim() || DEFAULTS.editorUrl;
		else if (key === "notesFolder") s.notesFolder = String(value).trim() || DEFAULTS.notesFolder;
		else if (key === "autoModuleNotes") s.autoModuleNotes = value === true;
		else if (key === "codemapScript") s.codemapScript = String(value).trim();
		else if (key === "nodePath") s.nodePath = String(value).trim() || DEFAULTS.nodePath;
		else if (key === "umlDetail") s.umlDetail = detailOf(value);
		else if (key === "umlRows") s.umlRows = Number(value) || DEFAULTS.umlRows;
		else if (key === "umlCap") s.umlCap = Number(value) || DEFAULTS.umlCap;
		else if (key === "umlFocusDepth") s.umlFocusDepth = Number(value) || 0;
		else this.setUmlToggle(s, key, value === true);
		await this.plugin.saveSettings();
		this.plugin.renderMaps();
	}

	private setUmlToggle(s: Settings, key: string, value: boolean): void {
		const toggle = UML_TOGGLES.find((t) => t.key === key);
		if (toggle) s[toggle.key] = value;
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

		this.renderLegacyUml(containerEl, save);
	}

	/** Class diagram settings for Obsidian before 1.13. */
	private renderLegacyUml(containerEl: HTMLElement, save: () => void): void {
		const s = this.plugin.settings;
		const saveAndRedraw = () => {
			save();
			this.plugin.renderMaps();
		};
		new Setting(containerEl).setName("Class diagram").setHeading();
		new Setting(containerEl)
			.setName(UML_DETAIL.name)
			.setDesc(UML_DETAIL.desc)
			.addDropdown((d) =>
				d
					.addOptions(UML_DETAIL.options)
					.setValue(s.umlDetail)
					.onChange((v) => {
						s.umlDetail = detailOf(v);
						saveAndRedraw();
					}),
			);
		new Setting(containerEl)
			.setName(UML_ROWS.name)
			.setDesc(UML_ROWS.desc)
			.addSlider((sl) =>
				sl
					.setLimits(2, 20, 1)
					.setValue(s.umlRows)
					.onChange((v) => {
						s.umlRows = v;
						saveAndRedraw();
					}),
			);
		new Setting(containerEl)
			.setName(UML_CAP.name)
			.setDesc(UML_CAP.desc)
			.addSlider((sl) =>
				sl
					.setLimits(10, 100, 5)
					.setValue(s.umlCap)
					.onChange((v) => {
						s.umlCap = v;
						saveAndRedraw();
					}),
			);
		new Setting(containerEl)
			.setName(UML_FOCUS.name)
			.setDesc(UML_FOCUS.desc)
			.addDropdown((d) =>
				d
					.addOptions(UML_FOCUS.options)
					.setValue(String(s.umlFocusDepth))
					.onChange((v) => {
						s.umlFocusDepth = Number(v);
						saveAndRedraw();
					}),
			);
		for (const t of UML_TOGGLES) {
			new Setting(containerEl)
				.setName(t.name)
				.setDesc(t.desc)
				.addToggle((tg) =>
					tg.setValue(s[t.key]).onChange((v) => {
						s[t.key] = v;
						saveAndRedraw();
					}),
				);
		}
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

function detailOf(value: unknown): UmlDetail {
	return value === "names" || value === "public" || value === "all" ? value : DEFAULTS.umlDetail;
}
