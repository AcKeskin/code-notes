/** The parts of contexture's .claude/codemap.json this plugin reads. */
export interface CodeSymbol {
	name: string;
	kind: string;
	line?: number;
	endLine?: number;
	parent?: string;
	exported?: boolean;
	signature?: string;
}

export interface CodeFile {
	lang?: string;
	lines?: number;
	purpose?: string;
	module?: string;
	symbols?: CodeSymbol[];
	imports?: string[];
	importedBy?: string[];
	tests?: string[];
	testsTotal?: number;
	lastChange?: string;
	commits?: number;
	isTest?: boolean;
	churn?: number;
	fixCommits?: number;
	authors?: number;
	changesWith?: Array<{ file: string; together: number; share: number }>;
}

export interface CodeModule {
	manifest?: string;
	projects?: string[];
	dependsOn?: Record<string, number>;
}

export interface Codemap {
	project?: string;
	updated?: string;
	entryPoints?: Array<{ rel: string; role?: string }>;
	files: Record<string, CodeFile>;
	modules?: Record<string, CodeModule>;
	calls?: Array<{ file: string; caller: string; callee: string }>;
	ambiguousImports?: { count: number; examples?: Array<{ from: string; target: string; candidates: string[] }> };
}

export function parseCodemap(text: string): Codemap {
	const data: unknown = JSON.parse(text);
	if (typeof data !== "object" || data === null) throw new Error("codemap.json is not an object");
	const files = (data as { files?: unknown }).files;
	if (typeof files !== "object" || files === null) throw new Error("codemap.json has no files");
	return data as Codemap;
}

/** "Name" finds a symbol by name, "Class.method" a method of a class. */
export function findSymbol(file: CodeFile, anchor: string): CodeSymbol | undefined {
	const symbols = file.symbols ?? [];
	const dot = anchor.lastIndexOf(".");
	if (dot > 0) {
		const parent = anchor.slice(0, dot);
		const name = anchor.slice(dot + 1);
		return symbols.find((s) => s.parent === parent && s.name === name);
	}
	return symbols.find((s) => s.name === anchor && !s.parent) ?? symbols.find((s) => s.name === anchor);
}

export type Resolved =
	| { status: "ok"; file: CodeFile; symbol?: CodeSymbol; line?: number; isGuess?: boolean }
	| { status: "no-file" }
	| { status: "no-symbol"; file: CodeFile };

/** Anchor is a symbol name, "Class.method" or a line number. */
export function resolve(map: Codemap, path: string, anchor?: string): Resolved {
	const file = map.files[path];
	if (!file) return { status: "no-file" };
	if (!anchor) return { status: "ok", file };
	if (/^\d+$/.test(anchor)) {
		const line = Number(anchor);
		return file.lines !== undefined && line > file.lines ? { status: "no-symbol", file } : { status: "ok", file, line };
	}
	const symbol = findSymbol(file, anchor);
	if (!symbol) return { status: "no-symbol", file };
	// A bare name that several symbols share (overloads, same-named methods) is a guess.
	const isGuess = !anchor.includes(".") && (file.symbols ?? []).filter((s) => s.name === anchor).length > 1;
	return { status: "ok", file, symbol, line: symbol.line, isGuess };
}

/** Display name of a symbol: "Class.method" for methods. */
export function symbolLabel(s: CodeSymbol): string {
	return s.parent ? `${s.parent}.${s.name}` : s.name;
}
