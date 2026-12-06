import type { RepoConfig } from "./store";

export interface Settings {
	repos: RepoConfig[];
	/** {path} and {line} are filled in. */
	editorUrl: string;
	/** Where "New note for this file" puts notes. */
	notesFolder: string;
	/** Rewrite module notes whenever a codemap changes. */
	autoModuleNotes: boolean;
}

export const DEFAULTS: Settings = {
	repos: [],
	editorUrl: "vscode://file/{path}:{line}",
	notesFolder: "Code notes",
	autoModuleNotes: false,
};

export function editorLink(template: string, absPath: string, line: number | undefined): string {
	return template.split("{path}").join(absPath.replace(/\\/g, "/")).split("{line}").join(String(line ?? 1));
}
