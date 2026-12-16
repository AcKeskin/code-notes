import type { RepoConfig } from "./store";

/** How much of each class the UML view shows. */
export type UmlDetail = "names" | "public" | "all";

export interface Settings {
	repos: RepoConfig[];
	/** {path} and {line} are filled in. */
	editorUrl: string;
	/** Where "New note for this file" puts notes. */
	notesFolder: string;
	/** Rewrite module notes whenever a codemap changes. */
	autoModuleNotes: boolean;
	/** contexture's codemap.mjs. Empty: find it under ~/.claude/plugins. */
	codemapScript: string;
	/** Node command that runs codemap.mjs. */
	nodePath: string;
	/** Class diagram options. The view's toolbar changes them too. */
	umlDetail: UmlDetail;
	umlHideTests: boolean;
	/** Hide classes with no lines. */
	umlHideLoose: boolean;
	/** 0: off. Otherwise show only the picked class and classes this many lines away. */
	umlFocusDepth: number;
	/** Boxes show only the name; the picked box opens. */
	umlCollapsed: boolean;
	umlGroupByFolder: boolean;
	umlShowExtends: boolean;
	umlShowImplements: boolean;
	umlShowOwns: boolean;
	/** All "uses" lines. Off: only for the picked class. */
	umlShowUses: boolean;
	/** Members per box section before "… n more". */
	umlRows: number;
	/** Most classes drawn at once. */
	umlCap: number;
}

export const DEFAULTS: Settings = {
	repos: [],
	editorUrl: "vscode://file/{path}:{line}",
	notesFolder: "Code notes",
	autoModuleNotes: false,
	codemapScript: "",
	nodePath: "node",
	umlDetail: "public",
	umlHideTests: true,
	umlHideLoose: false,
	umlFocusDepth: 0,
	umlCollapsed: false,
	umlGroupByFolder: false,
	umlShowExtends: true,
	umlShowImplements: true,
	umlShowOwns: true,
	umlShowUses: false,
	umlRows: 6,
	umlCap: 30,
};

export function editorLink(template: string, absPath: string, line: number | undefined): string {
	return template.split("{path}").join(absPath.replace(/\\/g, "/")).split("{line}").join(String(line ?? 1));
}

/** A saved or picked detail level, or the default when it isn't one. */
export function detailOf(value: unknown): UmlDetail {
	return value === "names" || value === "public" || value === "all" ? value : DEFAULTS.umlDetail;
}
