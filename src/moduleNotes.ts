import type { Codemap } from "./codemap";
import { formatCodeLink, GEN_END, GEN_START } from "./link";

const MAX_FILES = 60;

/** Module "src/core/" → note name "src-core"; the root module "./" → "root". */
export function moduleNoteName(mod: string): string {
	const name = mod.replace(/^\.\/?$/, "").replace(/\/$/, "").replace(/[\\/:*?"<>|#^[\]]/g, "-");
	return name || "root";
}

/** Files per module, from each file's module field. */
export function filesByModule(map: Codemap): Map<string, string[]> {
	const out = new Map<string, string[]>();
	for (const [path, file] of Object.entries(map.files)) {
		const mod = file.module ?? "./";
		const list = out.get(mod) ?? [];
		list.push(path);
		out.set(mod, list);
	}
	return out;
}

/** Modules that depend on each module. */
function usedBy(map: Codemap): Map<string, Array<[string, number]>> {
	const out = new Map<string, Array<[string, number]>>();
	for (const [mod, info] of Object.entries(map.modules ?? {})) {
		for (const [dep, n] of Object.entries(info.dependsOn ?? {})) {
			const list = out.get(dep) ?? [];
			list.push([mod, n]);
			out.set(dep, list);
		}
	}
	return out;
}

export interface ModuleNoteInput {
	repo: string;
	map: Codemap;
	mod: string;
	files: string[];
	/** Notes (vault paths) linking to a file. */
	notesFor: (path: string) => string[];
	/** Wiki link target of another module's note. */
	moduleLink: (mod: string) => string;
}

const byWeight = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);

/** The generated part of a module note, markers included. */
export function renderModule(input: ModuleNoteInput, users: Map<string, Array<[string, number]>> = usedBy(input.map)): string {
	const { repo, map, mod, files, notesFor, moduleLink } = input;
	const info = map.modules?.[mod];
	const lines: string[] = [GEN_START, `> Generated from the ${repo} codemap${map.updated ? ` (${map.updated})` : ""}. Write your own notes outside this block.`, ""];

	if (info?.manifest) lines.push(`Manifest: \`${formatCodeLink({ repo, path: info.manifest })}\``, "");
	const fileSet = new Set(files);
	const entries = (map.entryPoints ?? []).filter((e) => fileSet.has(e.rel));
	if (entries.length) {
		lines.push("**Entry points**");
		for (const e of entries) lines.push(`- \`${formatCodeLink({ repo, path: e.rel })}\`${e.role ? ` (${e.role})` : ""}`);
		lines.push("");
	}

	const link = (m: string, n: number) => `[[${moduleLink(m)}|${m}]] (${n})`;
	const deps = Object.entries(info?.dependsOn ?? {}).sort(byWeight);
	if (deps.length) lines.push(`**Depends on:** ${deps.map(([m, n]) => link(m, n)).join(", ")}`, "");
	const dependents = [...(users.get(mod) ?? [])].sort(byWeight);
	if (dependents.length) lines.push(`**Used by:** ${dependents.map(([m, n]) => link(m, n)).join(", ")}`, "");

	const ranked = [...files].sort(
		(a, b) => (map.files[b].importedBy?.length ?? 0) - (map.files[a].importedBy?.length ?? 0) || a.localeCompare(b),
	);
	lines.push(`**Files** (${files.length}${files.length > MAX_FILES ? `, top ${MAX_FILES} by use` : ""})`);
	for (const path of ranked.slice(0, MAX_FILES)) {
		const f = map.files[path];
		const used = f.importedBy?.length ? ` · used by ${f.importedBy.length}` : "";
		lines.push(`- \`${formatCodeLink({ repo, path })}\`${f.purpose ? ` ${f.purpose}` : ""}${used}`);
	}
	lines.push("");

	const notes = [...new Set(files.flatMap((p) => notesFor(p)))].sort();
	if (notes.length) {
		lines.push("**Notes about this module**");
		for (const n of notes) lines.push(`- [[${n.replace(/\.md$/, "")}]]`);
		lines.push("");
	}
	lines.push(GEN_END);
	return lines.join("\n");
}

/** Puts the generated block into a note: replaces the old block, or adds it under the title. */
export function mergeGenerated(existing: string | null, title: string, block: string): string {
	if (existing === null) return `# ${title}\n\n${block}\n`;
	const start = existing.indexOf(GEN_START);
	const end = existing.indexOf(GEN_END, start);
	if (start >= 0 && end > start) return existing.slice(0, start) + block + existing.slice(end + GEN_END.length);
	return `${existing.replace(/\s*$/, "")}\n\n${block}\n`;
}

/** Every module note of a repo: note name → generated block. Modules with no files are left out. */
export function renderAll(
	repo: string,
	map: Codemap,
	notesFor: (path: string) => string[],
	moduleLink: (mod: string) => string,
): Map<string, { mod: string; block: string }> {
	const users = usedBy(map);
	const out = new Map<string, { mod: string; block: string }>();
	for (const [mod, files] of [...filesByModule(map)].sort((a, b) => a[0].localeCompare(b[0]))) {
		out.set(moduleNoteName(mod), { mod, block: renderModule({ repo, map, mod, files, notesFor, moduleLink }, users) });
	}
	return out;
}
