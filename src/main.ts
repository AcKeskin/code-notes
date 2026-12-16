import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { Notice, normalizePath, Plugin, TFile, TFolder } from "obsidian";
import { BrokenModal } from "./brokenModal";
import { brokenLinks, linkState } from "./check";
import { createChip, type Host, hideCard, updateAllChips } from "./chip";
import { resolve } from "./codemap";
import { diffMaps, diffNote } from "./compare";
import { DEFAULTS, editorLink, type Settings } from "./config";
import { linkItems } from "./complete";
import { InsertModal } from "./insertModal";
import { type CodeLink, findCodeLinks, formatCodeLink, parseCodeLink } from "./link";
import { findScript, runGenerator } from "./generate";
import { impactOf } from "./impact";
import { LinkIndex } from "./linkIndex";
import { MAP_TYPE, MapView } from "./mapView";
import { mergeGenerated, moduleNoteName, renderAll } from "./moduleNotes";
import { livePreview } from "./livePreview";
import { CodePanel, PANEL_TYPE } from "./panel";
import { RepoPicker } from "./repoPicker";
import { SettingsTab } from "./settings";
import { type Snapshot, SnapshotPicker, SnapshotStore } from "./snapshots";
import { CodemapStore, type RepoConfig } from "./store";
import { CodeSuggest } from "./suggest";

export default class CodeNotes extends Plugin {
	settings: Settings = { ...DEFAULTS };
	index = new LinkIndex();
	store = new CodemapStore(() => this.refresh());
	snapshots: SnapshotStore | null = null;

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
		extraRows: (link) => {
			const map = this.store.maps.get(link.repo);
			if (!map) return [];
			const rows: Array<{ label: string; text: string }> = [];
			const r = resolve(map, link.path, link.anchor);
			if (r.status === "ok" && r.isGuess) rows.push({ label: "Match", text: "Guessed: several symbols have this name. Use Class.method to pin it." });
			const symbol = r.status === "ok" && r.symbol ? link.anchor : undefined;
			const impact = impactOf(map, link.path, symbol);
			if (symbol && impact.callers.length) {
				const guesses = impact.callers.filter((c) => c.isGuess).length;
				rows.push({ label: "Called by", text: `${impact.callers.length}${guesses ? ` (${guesses} matched by name only)` : ""}` });
			}
			if (impact.files.length || impact.tests.length) {
				rows.push({ label: "If changed", text: `${impact.files.length} files depend on it, ${impact.tests.length} tests reach it` });
			}
			return rows;
		},
		open: (link) => this.open(link),
	};

	async onload(): Promise<void> {
		const saved = (await this.loadData()) as Partial<Settings> | null;
		this.settings = { ...DEFAULTS, ...saved, repos: saved?.repos ?? [] };
		this.addSettingTab(new SettingsTab(this.app, this));
		this.snapshots = new SnapshotStore(this.app, this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`);
		this.registerView(PANEL_TYPE, (leaf) => new CodePanel(leaf, this));
		this.registerView(MAP_TYPE, (leaf) => new MapView(leaf, this));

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
		this.addRibbonIcon("network", "Open code map", () => void this.openMap());
		this.addCommand({ id: "open-panel", name: "Open code panel", callback: () => void this.openPanel() });
		this.addCommand({ id: "open-map", name: "Open code map", callback: () => void this.openMap() });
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
		this.addCommand({
			id: "update-module-notes",
			name: "Update module notes",
			callback: () => void this.updateModuleNotes(true),
		});
		this.addCommand({ id: "save-snapshot", name: "Save codemap snapshot", callback: () => void this.saveSnapshots() });
		this.addCommand({ id: "compare-snapshot", name: "Compare codemap with a snapshot", callback: () => void this.pickSnapshot() });
		this.addCommand({ id: "broken-links", name: "List broken code links", callback: () => this.showBroken() });
		this.addCommand({ id: "generate-codemap", name: "Generate codemap", callback: () => this.pickRepoToGenerate() });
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
		this.showVersionWarnings();
		if (this.settings.autoModuleNotes) void this.updateModuleNotes(false);
		void this.baselineSnapshots();
		updateAllChips(this.host);
		this.app.workspace.getLeavesOfType(PANEL_TYPE).forEach((l) => (l.view as CodePanel).render());
		this.renderMaps();
	}

	private warned = new Set<string>();

	/** Each version warning once per session, so a watched codemap doesn't repeat it on every write. */
	private showVersionWarnings(): void {
		for (const [repo, warning] of this.store.warnings) {
			const key = `${repo}\n${warning}`;
			if (this.warned.has(key)) continue;
			this.warned.add(key);
			new Notice(`${repo}: ${warning}`, 10000);
		}
	}

	private pickRepoToGenerate(): void {
		const repos = this.settings.repos;
		if (!repos.length) new Notice("No repos yet. Add one in Code Notes settings.");
		else if (repos.length === 1) void this.generateCodemap(repos[0]);
		else new RepoPicker(this.app, repos, (r) => void this.generateCodemap(r)).open();
	}

	private generating = new Set<string>();

	/** Runs contexture's codemap.mjs on the repo, then reloads codemaps. */
	async generateCodemap(repo: RepoConfig): Promise<void> {
		if (this.generating.has(repo.name)) {
			new Notice(`The codemap for ${repo.name} is already being generated.`);
			return;
		}
		if (!existsSync(repo.folder)) {
			new Notice(`Folder not found: ${repo.folder}`);
			return;
		}
		const found = findScript(this.settings.codemapScript.trim(), homedir());
		if ("error" in found) {
			new Notice(found.error, 10000);
			return;
		}
		this.generating.add(repo.name);
		const progress = new Notice(`Generating the codemap for ${repo.name}…`, 0);
		try {
			await runGenerator(this.settings.nodePath.trim() || DEFAULTS.nodePath, found.path, repo.folder);
			await this.store.load(this.settings.repos);
			new Notice(`Codemap for ${repo.name} is ready`);
		} catch (e) {
			new Notice(`Codemap for ${repo.name} failed: ${(e as Error).message}`, 10000);
		} finally {
			progress.hide();
			this.generating.delete(repo.name);
		}
	}

	/** Redraws open code maps. */
	renderMaps(): void {
		this.app.workspace.getLeavesOfType(MAP_TYPE).forEach((l) => (l.view as MapView).render());
	}

	private refreshPanels(): void {
		this.app.workspace.getLeavesOfType(PANEL_TYPE).forEach((l) => (l.view as CodePanel).refresh());
		this.renderMaps();
	}

	async openMap(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(MAP_TYPE)[0];
		const leaf = existing ?? this.app.workspace.getLeaf("tab");
		if (!existing) await leaf.setViewState({ type: MAP_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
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

	private moduleRun: Promise<void> = Promise.resolve();

	/** Runs one module-note update at a time, so two runs never create the same note. */
	updateModuleNotes(report: boolean): Promise<void> {
		this.moduleRun = this.moduleRun.then(() => this.writeModuleNotes(report));
		return this.moduleRun;
	}

	/** Writes one note per module for every loaded repo. Only notes whose text changes are written. */
	private async writeModuleNotes(report: boolean): Promise<void> {
		if (!this.store.maps.size) {
			if (report) new Notice("No codemaps loaded. Add a repo in Code Notes settings.");
			return;
		}
		let written = 0;
		try {
			for (const [repo, map] of this.store.maps) {
				const dir = normalizePath(`${this.settings.notesFolder}/${repo}/modules`);
				await this.ensureFolder(dir);
				const notes = renderAll(repo, map, (p) => this.index.notesFor(repo, p), (m) => `${dir}/${moduleNoteName(m)}`);
				for (const [name, { mod, block }] of notes) {
					const path = `${dir}/${name}.md`;
					const file = this.app.vault.getAbstractFileByPath(path);
					if (file && !(file instanceof TFile)) throw new Error(`${path} is a folder, not a note`);
					const old = file ? await this.app.vault.read(file) : null;
					const next = mergeGenerated(old, `${repo} · ${mod}`, block);
					if (next === old) continue;
					if (file) await this.app.vault.modify(file, next);
					else await this.app.vault.create(path, next);
					written++;
				}
			}
		} catch (e) {
			new Notice(`Module notes: ${(e as Error).message}`);
			return;
		}
		if (report) new Notice(written ? `Updated ${written} module notes` : "Module notes are up to date");
	}

	/** The first time a repo's codemap loads, keep a copy so there is something to compare with later. */
	private async baselineSnapshots(): Promise<void> {
		const store = this.snapshots;
		if (!store) return;
		try {
			for (const [repo, map] of this.store.maps) {
				if (!(await store.list(repo)).length) await store.save(repo, map, new Date());
			}
		} catch (e) {
			console.error("Code Notes: snapshot failed", e);
		}
	}

	private async saveSnapshots(): Promise<void> {
		const store = this.snapshots;
		if (!store || !this.store.maps.size) {
			new Notice("No codemaps loaded.");
			return;
		}
		for (const [repo, map] of this.store.maps) await store.save(repo, map, new Date());
		new Notice(`Saved a snapshot of ${this.store.maps.size} codemap${this.store.maps.size === 1 ? "" : "s"}`);
	}

	private async pickSnapshot(): Promise<void> {
		const store = this.snapshots;
		if (!store) return;
		const all = (await Promise.all([...this.store.maps.keys()].map((r) => store.list(r)))).flat();
		if (!all.length) {
			new Notice("No snapshots yet. Run Save codemap snapshot first.");
			return;
		}
		new SnapshotPicker(this.app, all, (s) => void this.compareWith(s)).open();
	}

	private async compareWith(s: Snapshot): Promise<void> {
		const store = this.snapshots;
		const now = this.store.maps.get(s.repo);
		if (!store || !now) return;
		try {
			const before = await store.read(s);
			const dir = normalizePath(`${this.settings.notesFolder}/${s.repo}`);
			await this.ensureFolder(dir);
			const path = `${dir}/Changes since ${s.name}.md`;
			const text = diffNote(s.repo, s.name, diffMaps(before, now));
			const existing = this.app.vault.getAbstractFileByPath(path);
			const file = existing instanceof TFile ? existing : await this.app.vault.create(path, text);
			if (existing instanceof TFile) await this.app.vault.modify(existing, text);
			await this.app.workspace.getLeaf(false).openFile(file);
		} catch (e) {
			new Notice(`Compare failed: ${(e as Error).message}`);
		}
	}

	private showBroken(): void {
		const broken = brokenLinks(this.index.entries(), this.store.repoNames, this.store.maps);
		new BrokenModal(this.app, broken).open();
	}
}
