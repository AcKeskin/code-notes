import { type Codemap, symbolLabel } from "./codemap";
import { formatCodeLink } from "./link";

export interface Completion {
	/** Text that replaces the query. */
	value: string;
	label: string;
	detail?: string;
}

const MAX = 50;

/** Completions for what follows "code:": a repo, then a file, then a symbol after "#". */
export function complete(query: string, maps: ReadonlyMap<string, Codemap>): Completion[] {
	const slash = query.indexOf("/");
	if (slash < 0) {
		const q = query.toLowerCase();
		return [...maps.keys()]
			.filter((r) => r.toLowerCase().startsWith(q))
			.sort()
			.map((r) => ({ value: `${r}/`, label: r, detail: "repo" }));
	}
	const repo = query.slice(0, slash);
	const map = maps.get(repo);
	if (!map) return [];
	const rest = query.slice(slash + 1);
	const hash = rest.indexOf("#");
	if (hash >= 0) {
		const path = rest.slice(0, hash);
		const q = rest.slice(hash + 1).toLowerCase();
		const file = map.files[path];
		if (!file) return [];
		return (file.symbols ?? [])
			.map((s) => ({ s, label: symbolLabel(s) }))
			.filter(({ label }) => label.toLowerCase().includes(q))
			.slice(0, MAX)
			.map(({ s, label }) => ({
				value: `${repo}/${path}#${label}`,
				label,
				detail: s.line ? `${s.kind} :${s.line}` : s.kind,
			}));
	}
	const q = rest.toLowerCase();
	return Object.keys(map.files)
		.filter((p) => p.toLowerCase().includes(q))
		.sort((a, b) => rank(a, q) - rank(b, q) || a.length - b.length || a.localeCompare(b))
		.slice(0, MAX)
		.map((p) => ({ value: `${repo}/${p}`, label: p, detail: map.files[p].purpose }));
}

/** 0: file name starts with the query, 1: path starts with it, 2: anywhere. */
function rank(path: string, q: string): number {
	const lower = path.toLowerCase();
	const name = lower.slice(lower.lastIndexOf("/") + 1);
	if (name.startsWith(q)) return 0;
	if (lower.startsWith(q)) return 1;
	return 2;
}

export interface Item {
	link: string;
	text: string;
}

/** All files and symbols of the loaded codemaps, as link targets. */
export function linkItems(maps: ReadonlyMap<string, Codemap>): Item[] {
	const items: Item[] = [];
	for (const [repo, map] of maps) {
		for (const [path, file] of Object.entries(map.files)) {
			items.push({ link: formatCodeLink({ repo, path }), text: `${repo}/${path}` });
			for (const s of file.symbols ?? []) {
				const label = symbolLabel(s);
				items.push({ link: formatCodeLink({ repo, path, anchor: label }), text: `${repo}/${path} › ${label}` });
			}
		}
	}
	return items;
}

