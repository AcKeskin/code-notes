import type { Codemap } from "./codemap";

export interface MapNode {
	/** Folder path ("src/core") or file path. */
	id: string;
	name: string;
	isFolder: boolean;
	/** Files inside (1 for a file, 2+ for a merged header/source pair). */
	count: number;
	/** The files behind a file box: one, or a C/C++ header with its source. */
	members?: string[];
}

export interface MapEdge {
	from: string;
	to: string;
	/** File imports behind this edge. */
	weight: number;
}

export interface LevelGraph {
	nodes: MapNode[];
	edges: MapEdge[];
	/** Nodes left out past the cap. */
	hidden: number;
	/** Box id for every file under the folder. */
	owner: Map<string, string>;
}

const C_SOURCE = /\.(c|cc|cpp|cxx|m|mm)$/i;
const C_FAMILY = /\.(c|cc|cpp|cxx|m|mm|h|hh|hpp|hxx|inl)$/i;

/** A C/C++ file and its header or source next to it (Foo.hpp + Foo.cpp), source first. Other files alone. */
export function pairMembers(map: Codemap, path: string): string[] {
	if (!C_FAMILY.test(path)) return [path];
	const base = path.replace(C_FAMILY, "");
	const dir = path.slice(0, path.lastIndexOf("/") + 1);
	const members = Object.keys(map.files).filter(
		(p) => p.startsWith(dir) && !p.slice(dir.length).includes("/") && C_FAMILY.test(p) && p.replace(C_FAMILY, "") === base,
	);
	return members.sort((a, b) => Number(C_SOURCE.test(b)) - Number(C_SOURCE.test(a)) || a.localeCompare(b));
}

/** The child of `folder` that holds `path`, or null when the path is outside it. */
export function childOf(folder: string, path: string): { id: string; isFolder: boolean } | null {
	const prefix = folder ? `${folder}/` : "";
	if (!path.startsWith(prefix)) return null;
	const rest = path.slice(prefix.length);
	const slash = rest.indexOf("/");
	return slash < 0 ? { id: path, isFolder: false } : { id: prefix + rest.slice(0, slash), isFolder: true };
}

/** One folder level: its subfolders and files as nodes, imports between them as edges. */
export function levelGraph(map: Codemap, folder: string, cap = 40, keep?: string): LevelGraph {
	const nodes = new Map<string, MapNode>();
	const owner = new Map<string, string>();
	for (const path of Object.keys(map.files)) {
		const c = childOf(folder, path);
		if (!c) continue;
		if (!c.isFolder) {
			const members = pairMembers(map, path);
			const id = members[0];
			owner.set(path, id);
			if (nodes.has(id)) continue;
			const name = id.slice(id.lastIndexOf("/") + 1);
			const extras = members.slice(1).map((m) => m.slice(m.lastIndexOf(".")));
			nodes.set(id, { id, name: extras.length ? `${name} + ${extras.join(" ")}` : name, isFolder: false, count: members.length, members });
			continue;
		}
		owner.set(path, c.id);
		const n = nodes.get(c.id);
		if (n) n.count++;
		else nodes.set(c.id, { id: c.id, name: c.id.slice(c.id.lastIndexOf("/") + 1), isFolder: true, count: 1 });
	}
	const weights = new Map<string, number>();
	for (const [path, from] of owner) {
		for (const imp of map.files[path].imports ?? []) {
			const to = owner.get(imp);
			if (!to || to === from) continue;
			const key = `${from}\n${to}`;
			weights.set(key, (weights.get(key) ?? 0) + 1);
		}
	}
	const degree = new Map<string, number>();
	for (const [key, w] of weights) {
		for (const id of key.split("\n")) degree.set(id, (degree.get(id) ?? 0) + w);
	}
	const sorted = [...nodes.values()].sort(
		(a, b) => Number(b.isFolder) - Number(a.isFolder) || (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.name.localeCompare(b.name),
	);
	const kept = new Set(sorted.slice(0, cap).map((n) => n.id));
	if (keep && owner.has(keep)) keep = owner.get(keep);
	if (keep && nodes.has(keep) && !kept.has(keep)) {
		kept.delete(sorted[cap - 1].id);
		kept.add(keep);
	}
	const edges: MapEdge[] = [];
	for (const [key, weight] of weights) {
		const [from, to] = key.split("\n");
		if (kept.has(from) && kept.has(to)) edges.push({ from, to, weight });
	}
	return { nodes: sorted.filter((n) => kept.has(n.id)), edges, hidden: Math.max(0, sorted.length - cap), owner };
}

/**
 * Rows for a top-down layout: a node sits below everything that imports it.
 * Edges that close a cycle are ignored for the layering.
 */
export function layers(nodes: ReadonlyArray<{ id: string }>, edges: MapEdge[]): string[][] {
	const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
	for (const e of edges) out.get(e.from)?.push(e.to);
	const state = new Map<string, 1 | 2>();
	const back = new Set<string>();
	const visit = (id: string) => {
		state.set(id, 1);
		for (const to of out.get(id) ?? []) {
			const s = state.get(to);
			if (s === 1) back.add(`${id}\n${to}`);
			else if (!s) visit(to);
		}
		state.set(id, 2);
	};
	for (const n of nodes) if (!state.has(n.id)) visit(n.id);

	const depth = new Map<string, number>();
	const order: string[] = [];
	const seen = new Set<string>();
	const topo = (id: string) => {
		if (seen.has(id)) return;
		seen.add(id);
		for (const to of out.get(id) ?? []) if (!back.has(`${id}\n${to}`)) topo(to);
		order.push(id);
	};
	for (const n of nodes) topo(n.id);
	for (const id of order.reverse()) {
		const d = depth.get(id) ?? 0;
		depth.set(id, d);
		for (const to of out.get(id) ?? []) {
			if (!back.has(`${id}\n${to}`)) depth.set(to, Math.max(depth.get(to) ?? 0, d + 1));
		}
	}
	const rows: string[][] = [];
	for (const n of nodes) {
		const d = depth.get(n.id) ?? 0;
		(rows[d] ??= []).push(n.id);
	}
	const result = rows.filter((r) => r?.length);
	// Order each row under the boxes that import it, so lines cross less.
	const pos = new Map<string, number>();
	result[0]?.forEach((id, i) => pos.set(id, i));
	for (let r = 1; r < result.length; r++) {
		const score = new Map<string, number>();
		for (const id of result[r]) {
			const from = edges.filter((e) => e.to === id && pos.has(e.from)).map((e) => pos.get(e.from) ?? 0);
			score.set(id, from.length ? from.reduce((a, b) => a + b, 0) / from.length : Number.MAX_SAFE_INTEGER);
		}
		result[r].sort((a, b) => (score.get(a) ?? 0) - (score.get(b) ?? 0));
		result[r].forEach((id, i) => pos.set(id, i));
	}
	return result;
}

/** Whether an edge goes up the layout (it closes a cycle). */
export function isBackEdge(rows: string[][], e: MapEdge): boolean {
	const row = (id: string) => rows.findIndex((r) => r.includes(id));
	return row(e.to) <= row(e.from);
}
