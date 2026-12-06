import type { Codemap } from "./codemap";

export interface ImpactEntry {
	path: string;
	/** Import steps from the changed file (1 = imports it directly). */
	depth: number;
	/** How it was found: an import edge, or a call matched by name. */
	via: "import" | "call";
	/** A call matched by bare name only, not by Type.method. */
	isGuess: boolean;
}

export interface Impact {
	files: ImpactEntry[];
	tests: string[];
	/** Callers of the symbol, when one was given. */
	callers: Array<{ file: string; caller: string; isGuess: boolean }>;
}

const MAX_DEPTH = 6;

/**
 * What may break if `path` (or one symbol in it) changes: files that import it, directly or through others,
 * and for a symbol the functions that call it. Tests are the test files among them plus the file's own tests.
 */
export function impactOf(map: Codemap, path: string, symbol?: string): Impact {
	const file = map.files[path];
	if (!file) return { files: [], tests: [], callers: [] };
	const found = new Map<string, ImpactEntry>();
	const callers: Impact["callers"] = [];

	let start: string[] = [path];
	if (symbol) {
		const name = symbol.slice(symbol.lastIndexOf(".") + 1);
		const reach = new Set([path, ...(file.importedBy ?? [])]);
		for (const c of map.calls ?? []) {
			if (!reach.has(c.file)) continue;
			// "Type.method" callees are resolved by the codemap; bare names are matched by name only.
			const isQualified = c.callee.includes(".");
			if (isQualified ? c.callee !== symbol : c.callee !== name) continue;
			const isGuess = !isQualified;
			callers.push({ file: c.file, caller: c.caller, isGuess });
			if (c.file !== path && !found.has(c.file)) found.set(c.file, { path: c.file, depth: 1, via: "call", isGuess });
		}
		start = [path, ...found.keys()];
	}

	let frontier = start;
	for (let depth = 1; depth <= MAX_DEPTH && frontier.length; depth++) {
		const next: string[] = [];
		for (const p of frontier) {
			for (const imp of map.files[p]?.importedBy ?? []) {
				if (imp === path || found.has(imp)) continue;
				// For a symbol, a direct importer that doesn't call it is not affected by name; skip it at depth 1.
				if (symbol && p === path) continue;
				found.set(imp, { path: imp, depth: symbol && p !== path ? depth + 1 : depth, via: "import", isGuess: false });
				next.push(imp);
			}
		}
		frontier = next;
	}

	const files = [...found.values()].sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path));
	const tests = new Set<string>(file.tests ?? []);
	for (const f of files) if (map.files[f.path]?.isTest) tests.add(f.path);
	return { files: files.filter((f) => !map.files[f.path]?.isTest), tests: [...tests].sort(), callers };
}
