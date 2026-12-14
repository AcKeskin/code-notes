import { type FSWatcher, watch } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { type Codemap, parseCodemap, versionWarning } from "./codemap";

export interface RepoConfig {
	name: string;
	folder: string;
}

const DEBOUNCE_MS = 300;

/** Loads each repo's .claude/codemap.json and reloads it when it changes. */
export class CodemapStore {
	readonly maps = new Map<string, Codemap>();
	readonly errors = new Map<string, string>();
	/** Codemaps that loaded but are in a version this plugin doesn't know. */
	readonly warnings = new Map<string, string>();
	private repos: RepoConfig[] = [];
	private watchers: FSWatcher[] = [];
	private timers = new Map<string, number>();

	constructor(private onChange: () => void) {}

	get repoNames(): ReadonlySet<string> {
		return new Set(this.repos.map((r) => r.name));
	}

	folderOf(repo: string): string | undefined {
		return this.repos.find((r) => r.name === repo)?.folder;
	}

	async load(repos: RepoConfig[]): Promise<void> {
		this.close();
		this.repos = repos.filter((r) => r.name && r.folder);
		this.maps.clear();
		this.errors.clear();
		this.warnings.clear();
		await Promise.all(this.repos.map((r) => this.loadOne(r)));
		for (const r of this.repos) this.watchRepo(r);
		this.onChange();
	}

	close(): void {
		for (const w of this.watchers) w.close();
		this.watchers = [];
		for (const t of this.timers.values()) window.clearTimeout(t);
		this.timers.clear();
	}

	private async loadOne(repo: RepoConfig): Promise<void> {
		try {
			const text = await readFile(join(repo.folder, ".claude", "codemap.json"), "utf8");
			const map = parseCodemap(text);
			this.maps.set(repo.name, map);
			this.errors.delete(repo.name);
			const warning = versionWarning(map);
			if (warning) this.warnings.set(repo.name, warning);
			else this.warnings.delete(repo.name);
		} catch (e) {
			this.maps.delete(repo.name);
			this.warnings.delete(repo.name);
			const code = (e as NodeJS.ErrnoException).code;
			this.errors.set(
				repo.name,
				code === "ENOENT" ? "No .claude/codemap.json. Use Generate codemap, or run /update-codemap in the repo." : String((e as Error).message),
			);
		}
	}

	/** Watches the .claude folder: the codemap is written by rename, so a file watch would go stale. */
	private watchRepo(repo: RepoConfig): void {
		try {
			const w = watch(join(repo.folder, ".claude"), (_event, name) => {
				if (name && String(name) !== "codemap.json") return;
				const prev = this.timers.get(repo.name);
				if (prev) window.clearTimeout(prev);
				this.timers.set(
					repo.name,
					window.setTimeout(() => {
						this.timers.delete(repo.name);
						void this.loadOne(repo).then(() => this.onChange());
					}, DEBOUNCE_MS),
				);
			});
			w.on("error", () => w.close());
			this.watchers.push(w);
		} catch {
			// No .claude folder yet: the load error already tells the user what to run. Reload picks it up.
		}
	}
}
