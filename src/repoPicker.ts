import { type App, FuzzySuggestModal } from "obsidian";
import type { RepoConfig } from "./store";

export class RepoPicker extends FuzzySuggestModal<RepoConfig> {
	constructor(
		app: App,
		private repos: RepoConfig[],
		private onPick: (repo: RepoConfig) => void,
	) {
		super(app);
		this.setPlaceholder("Generate the codemap for…");
	}
	getItems(): RepoConfig[] {
		return this.repos;
	}
	getItemText(repo: RepoConfig): string {
		return `${repo.name} · ${repo.folder}`;
	}
	onChooseItem(repo: RepoConfig): void {
		this.onPick(repo);
	}
}
