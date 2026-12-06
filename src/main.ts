import { join } from "path";
import { Notice, normalizePath, Plugin, TFile, TFolder } from "obsidian";
import { BrokenModal } from "./brokenModal";
import { brokenLinks, linkState } from "./check";
import { createChip, type Host, hideCard, updateAllChips } from "./chip";
import { resolve } from "./codemap";
import { DEFAULTS, editorLink, type Settings } from "./config";
import { linkItems } from "./complete";
import { InsertModal } from "./insertModal";
import { type CodeLink, findCodeLinks, formatCodeLink, parseCodeLink } from "./link";
import { LinkIndex } from "./linkIndex";
import { livePreview } from "./livePreview";
import { CodePanel, PANEL_TYPE } from "./panel";
import { SettingsTab } from "./settings";
import { CodemapStore } from "./store";
import { CodeSuggest } from "./suggest";

export default class CodeNotes extends Plugin {
	settings: Settings = { ...DEFAULTS };
	index = new LinkIndex();
	store = new CodemapStore(() => this.refresh());

	private host: Host = {
		state: (link) => linkState(link, this.store.repoNames, this.store.maps),
		target: (link) => {
			const map = this.store.maps.get(link.repo);
			if (!map) return undefined;
			const r = resolve(map, link.path, link.anchor);
			if (r.status === "no-file") return undefined;
			return { file: r.file, symbol: r.status === "ok" ? r.symbol : undefined };
		},
		notesFor: (repo, path) => this.index.notesFor(repo, path),
		open: (link) => this.open(link),
	};

	async onload(): Promise<void> {
		const saved = (await this.loadData()) as Partial<Settings> | null;
		this.settings = { ...DEFAULTS, ...saved, repos: saved?.repos ?? [] };
		this.addSettingTab(new SettingsTab(this.app, this));
		this.registerView(PANEL_TYPE, (leaf) => new CodePanel(leaf, this));

		this.registerMarkdownPostProcessor((el) => {
			el.querySelectorAll("code").forEach((code) => {
				if (code.parentElement?.tagName === "PRE") return;
				const text = code.textContent ?? "";
				if (!text.startsWith("code:")) return;
				const link = parseCodeLink(text);
				if (link) code.replaceWith(createChip(link, this.host));
			});
		});
		this.registerEditorExtension(livePreview(this.host));
		this.registerEditorSuggest(new CodeSuggest(this.app, () => this.store.maps));

		this.addRibbonIcon("file-code-2", "Open code notes panel", () => void this.openPanel());
		this.addCommand({ id: "open-panel", name: "Open code panel", callback: () => void this.openPanel() });
		this.addCommand({
			id: "insert-link",
			name: "Insert code link",
			editorCallback: (editor) => {
				if (!this.store.maps.size) {
					new Notice("No codemaps loaded. Add a repo in Code Notes settings.");
					return;
				}
				new InsertModal(this.app, editor, linkItems(this.store.maps)).open();
			},
		});
		this.addCommand({ id: "broken-links", name: "List broken code links", callback: () => this.showBroken() });
		this.addCommand({
			id: "reload",
			name: "Reload codemaps",
			callback: () => void this.store.load(this.settings.repos).then(() => new Notice("Codemaps reloaded")),
		});

		this.registerEvent(
			this.app.metadataCache.on("changed", (file, data) => {
				if (file.extension !== "md") return;
				this.index.set(file.path, findCodeLinks(data));
				this.refreshPanels();
			}),
		);
		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				this.index.remove(file.path);
				this.refreshPanels();
			}),
		);
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				this.index.rename(oldPath, file.path);
				this.refreshPanels();
			}),
		);

		this.app.workspace.onLayoutReady(() => void this.start());
	}

	onunload(): void {
		this.store.close();
		hideCard();
	}

	private async start(): Promise<void> {
		await Promise.all(
			this.app.vault.getMarkdownFiles().map(async (f) => this.index.set(f.path, findCodeLinks(await this.app.vault.cachedRead(f)))),
		);
		await this.store.load(this.settings.repos);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/** Saves and reloads codemaps after a repo change. */
	async saveRepos(): Promise<void> {
		await this.saveData(this.settings);
		await this.store.load(this.settings.repos);
	}

	private refresh(): void {
		updateAllChips(this.host);
		this.app.workspace.getLeavesOfType(PANEL_TYPE).forEach((l) => (l.view as CodePanel).render());
	}

	private refreshPanels(): void {
		this.app.workspace.getLeavesOfType(PANEL_TYPE).forEach((l) => (l.view as CodePanel).refresh());
	}

	async openPanel(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(PANEL_TYPE)[0];
		const leaf = existing ?? this.app.workspace.getRightLeaf(false);
		if (!leaf) return;
		if (!existing) await leaf.setViewState({ type: PANEL_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}

	open(link: CodeLink): void {
		const folder = this.store.folderOf(link.repo);
		if (!folder) {
			new Notice(`Repo "${link.repo}" is not set up in Code Notes settings.`);
			return;
		}
		const map = this.store.maps.get(link.repo);
		const r = map ? resolve(map, link.path, link.anchor) : undefined;
		const line = r?.status === "ok" ? r.line : undefined;
		window.open(editorLink(this.settings.editorUrl, join(folder, link.path), line));
	}

	/** Opens a note for the file, making one with a link to it when none is there. */
	async newNoteFor(repo: string, path: string): Promise<void> {
		const dir = normalizePath(`${this.settings.notesFolder}/${repo}`);
		await this.ensureFolder(dir);
		const base = path.slice(path.lastIndexOf("/") + 1);
		const link = formatCodeLink({ repo, path });
		let name = `${dir}/${base}.md`;
		for (let n = 2; ; n++) {
			const existing = this.app.vault.getAbstractFileByPath(name);
			if (!existing) break;
			if (existing instanceof TFile && this.index.notesFor(repo, path).includes(existing.path)) {
				await this.app.workspace.getLeaf(false).openFile(existing);
				return;
			}
			name = `${dir}/${base} ${n}.md`;
		}
		const file = await this.app.vault.create(name, `\`${link}\`\n\n`);
		await this.app.workspace.getLeaf(false).openFile(file);
	}

	private async ensureFolder(dir: string): Promise<void> {
		let path = "";
		for (const part of dir.split("/")) {
			path = path ? `${path}/${part}` : part;
			const f = this.app.vault.getAbstractFileByPath(path);
			if (!f) await this.app.vault.createFolder(path);
			else if (!(f instanceof TFolder)) throw new Error(`${path} is a file, not a folder`);
		}
	}

	private showBroken(): void {
		const broken = brokenLinks(this.index.entries(), this.store.repoNames, this.store.maps);
		new BrokenModal(this.app, broken).open();
	}
}
