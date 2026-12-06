import type { Codemap } from "./codemap";
import type { MapNode } from "./graph";

/** Files in an import cycle, each mapped to its cycle's number (strongly connected parts of size 2+). */
export function fileCycles(map: Codemap): Map<string, number> {
	const index = new Map<string, number>();
	const low = new Map<string, number>();
	const onStack = new Set<string>();
	const stack: string[] = [];
	const out = new Map<string, number>();
	let counter = 0;
	let cycle = 0;
	const visit = (v: string) => {
		index.set(v, counter);
		low.set(v, counter);
		counter++;
		stack.push(v);
		onStack.add(v);
		for (const w of map.files[v]?.imports ?? []) {
			if (!map.files[w]) continue;
			if (!index.has(w)) {
				visit(w);
				low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
			} else if (onStack.has(w)) {
				low.set(v, Math.min(low.get(v) ?? 0, index.get(w) ?? 0));
			}
		}
		if (low.get(v) === index.get(v)) {
			const part: string[] = [];
			let w: string | undefined;
			do {
				w = stack.pop();
				if (w === undefined) break;
				onStack.delete(w);
				part.push(w);
			} while (w !== v);
			if (part.length > 1) {
				cycle++;
				for (const p of part) out.set(p, cycle);
			}
		}
	};
	for (const f of Object.keys(map.files)) if (!index.has(f)) visit(f);
	return out;
}

export type HeatMetric = "none" | "churn" | "lines" | "commits" | "untested";

export const HEAT_LABEL: Record<HeatMetric, string> = {
	none: "No colour",
	churn: "Churn (lines changed in a year)",
	lines: "Size (lines)",
	commits: "Commits (90 days)",
	untested: "No tests reach it",
};

function fileValue(map: Codemap, path: string, metric: HeatMetric): number {
	const f = map.files[path];
	switch (metric) {
		case "churn":
			return f.churn ?? 0;
		case "lines":
			return f.lines ?? 0;
		case "commits":
			return f.commits ?? 0;
		case "untested":
			return f.isTest || f.tests?.length ? 0 : 1;
		case "none":
			return 0;
	}
}

/** 0..1 per node: rank among the nodes shown, so one huge file doesn't wash out the rest. Untested is the share of files. */
export function heat(map: Codemap, nodes: MapNode[], metric: HeatMetric): Map<string, number> {
	const out = new Map<string, number>();
	if (metric === "none") return out;
	const paths = Object.keys(map.files);
	const raw = new Map<string, number>();
	for (const n of nodes) {
		const files = n.isFolder ? paths.filter((p) => p.startsWith(`${n.id}/`)) : (n.members ?? [n.id]);
		const sum = files.reduce((s, p) => s + fileValue(map, p, metric), 0);
		raw.set(n.id, metric === "untested" ? sum / Math.max(1, files.length) : sum);
	}
	if (metric === "untested") return raw;
	const values = [...new Set(raw.values())].filter((v) => v > 0).sort((a, b) => a - b);
	for (const [id, v] of raw) out.set(id, v > 0 ? (values.indexOf(v) + 1) / values.length : 0);
	return out;
}

export interface CoChangeEdge {
	from: string;
	to: string;
	/** Commits the files shared. */
	together: number;
}

/** Boxes whose files change in the same commits (git history), where no import links them. */
export function coChangeEdges(map: Codemap, owner: (path: string) => string | undefined, linked: Set<string>): CoChangeEdge[] {
	const sums = new Map<string, number>();
	for (const [path, f] of Object.entries(map.files)) {
		const a = owner(path);
		if (!a) continue;
		for (const c of f.changesWith ?? []) {
			const b = owner(c.file);
			if (!b || a === b) continue;
			const [x, y] = a < b ? [a, b] : [b, a];
			if (linked.has(`${x}\n${y}`)) continue;
			const key = `${x}\n${y}`;
			sums.set(key, Math.max(sums.get(key) ?? 0, c.together));
		}
	}
	return [...sums].map(([key, together]) => {
		const [from, to] = key.split("\n");
		return { from, to, together };
	});
}
