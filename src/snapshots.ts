import { type App, FuzzySuggestModal, normalizePath } from "obsidian";
import type { Codemap } from "./codemap";

const KEEP = 10;

export interface Snapshot {
	repo: string;
	name: string;
	path: string;
}

/** Codemap copies kept in the plugin folder, so a later codemap can be compared with them. */
export class SnapshotStore {
	constructor(
		private app: App,
		private dir: string,
	) {}

	private repoDir(repo: string): string {
		return normalizePath(`${this.dir}/snapshots/${repo.replace(/[\\/:*?"<>|]/g, "-")}`);
	}

	async list(repo: string): Promise<Snapshot[]> {
		const dir = this.repoDir(repo);
		if (!(await this.app.vault.adapter.exists(dir))) return [];
		const { files } = await this.app.vault.adapter.list(dir);
		return files
			.filter((f) => f.endsWith(".json"))
			.sort()
			.reverse()
			.map((path) => ({ repo, path, name: path.slice(path.lastIndexOf("/") + 1, -5) }));
	}

	/** Saves the map under the current time; keeps the newest few. */
	async save(repo: string, map: Codemap, now: Date): Promise<Snapshot> {
		const dir = this.repoDir(repo);
		if (!(await this.app.vault.adapter.exists(dir))) await this.app.vault.adapter.mkdir(dir);
		const name = now.toISOString().slice(0, 16).replace("T", " ").replace(":", "-");
		const path = `${dir}/${name}.json`;
		await this.app.vault.adapter.write(path, JSON.stringify(map));
		const all = await this.list(repo);
		for (const old of all.slice(KEEP)) await this.app.vault.adapter.remove(old.path);
		return { repo, name, path };
	}

	async read(s: Snapshot): Promise<Codemap> {
		return JSON.parse(await this.app.vault.adapter.read(s.path)) as Codemap;
	}
}

export class SnapshotPicker extends FuzzySuggestModal<Snapshot> {
	constructor(
		app: App,
		private items: Snapshot[],
		private onPick: (s: Snapshot) => void,
	) {
		super(app);
		this.setPlaceholder("Compare the current codemap with…");
	}
	getItems(): Snapshot[] {
		return this.items;
	}
	getItemText(s: Snapshot): string {
		return `${s.repo} · ${s.name}`;
	}
	onChooseItem(s: Snapshot): void {
		this.onPick(s);
	}
}
