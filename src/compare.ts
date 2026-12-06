import { type Codemap, symbolLabel } from "./codemap";
import { GEN_END, GEN_START } from "./link";

export interface MapDiff {
	added: string[];
	removed: string[];
	/** Files whose line count changed by 20% and 20 lines or more. */
	resized: Array<{ path: string; from: number; to: number }>;
	symbolsAdded: Array<{ path: string; name: string }>;
	symbolsRemoved: Array<{ path: string; name: string }>;
}

const names = (map: Codemap, path: string) => new Set((map.files[path]?.symbols ?? []).map(symbolLabel));

export function diffMaps(before: Codemap, after: Codemap): MapDiff {
	const a = new Set(Object.keys(before.files));
	const b = new Set(Object.keys(after.files));
	const diff: MapDiff = { added: [], removed: [], resized: [], symbolsAdded: [], symbolsRemoved: [] };
	for (const p of [...b].sort()) if (!a.has(p)) diff.added.push(p);
	for (const p of [...a].sort()) if (!b.has(p)) diff.removed.push(p);
	for (const p of [...b].sort()) {
		if (!a.has(p)) continue;
		const from = before.files[p].lines ?? 0;
		const to = after.files[p].lines ?? 0;
		if (Math.abs(to - from) >= 20 && Math.abs(to - from) >= 0.2 * Math.max(from, 1)) diff.resized.push({ path: p, from, to });
		const old = names(before, p);
		const now = names(after, p);
		for (const n of now) if (!old.has(n)) diff.symbolsAdded.push({ path: p, name: n });
		for (const n of old) if (!now.has(n)) diff.symbolsRemoved.push({ path: p, name: n });
	}
	diff.resized.sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from));
	return diff;
}

/** The diff as a markdown note with code links. */
export function diffNote(repo: string, label: string, d: MapDiff): string {
	const link = (p: string, s?: string) => `\`code:${repo}/${p}${s ? `#${s}` : ""}\``;
	// Inside the generated block, so these links don't count as notes about the files.
	const out = [`# ${repo}: codemap changes since ${label}`, "", GEN_START];
	const section = (title: string, lines: string[]) => {
		if (!lines.length) return;
		out.push(`## ${title} (${lines.length})`, ...lines, "");
	};
	section("New files", d.added.map((p) => `- ${link(p)}`));
	section("Removed files", d.removed.map((p) => `- ${p}`));
	section("Grew or shrank", d.resized.map((r) => `- ${link(r.path)} ${r.from} → ${r.to} lines`));
	section("New symbols", d.symbolsAdded.map((s) => `- ${link(s.path, s.name)}`));
	section("Removed symbols", d.symbolsRemoved.map((s) => `- ${s.name} in ${link(s.path)}`));
	if (out.length === 3) out.push("No changes.");
	out.push(GEN_END);
	return out.join("\n");
}
