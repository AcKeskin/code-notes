import type { Codemap } from "./codemap";
import type { UmlDetail } from "./config";

/** One class/interface/struct/enum from codemap.json's classes list. */
export interface CodeClass {
	name: string;
	kind: string;
	file: string;
	namespace?: string;
	extends?: string[];
	implements?: string[];
	attributes?: string[];
	fields?: Array<{ name: string; type?: string; access?: string; types?: string[]; owns?: boolean }>;
	methods?: string[];
	signatures?: Array<{
		name: string;
		params?: Array<{ name: string; type?: string }>;
		returns?: string;
		access?: string;
		abstract?: boolean;
		static?: boolean;
	}>;
	values?: string[];
}

export type UmlKind = "extends" | "implements" | "owns" | "uses";

export interface UmlEdge {
	/** For extends/implements: the child. For owns/uses: the owner. */
	from: string;
	to: string;
	kind: UmlKind;
}

export interface UmlNode {
	id: string;
	cls: CodeClass;
	/** Outside the folder: shown as a name-only box. */
	isStub: boolean;
}

export interface UmlGraph {
	nodes: UmlNode[];
	edges: UmlEdge[];
	hidden: number;
}

export const classId = (c: CodeClass) => `${c.file}#${c.name}`;

function classesOf(map: Codemap): CodeClass[] {
	const list = (map as { classes?: unknown }).classes;
	return Array.isArray(list) ? (list as CodeClass[]) : [];
}

const inFolder = (file: string, folder: string) => !folder || file.startsWith(`${folder}/`);

/** Last part of a qualified name: "ns::Foo" or "a.Foo" → "Foo"; generics dropped. */
function bare(name: string): string {
	return name.replace(/<.*$/, "").split(/::|\./).pop() ?? name;
}

/** Test classes: in a tests/specs folder, in a *.test.* or *.spec.* file, or named *Test / *Tests. */
export function isTestClass(c: CodeClass): boolean {
	return /(^|\/)(tests?|__tests__|specs?)\//i.test(c.file) || /\.(test|spec)\.[^/]+$/i.test(c.file) || /Tests?$/.test(c.name);
}

export interface UmlFilter {
	cap?: number;
	stubCap?: number;
	hideTests?: boolean;
	/** Drop classes with no lines. */
	hideLoose?: boolean;
	/** Relation kinds kept. Default: all. */
	kinds?: ReadonlySet<UmlKind>;
	/** Keep only this class and classes up to depth lines away. */
	focus?: { id: string; depth: number };
}

/** Ids up to depth lines away from start, either direction. */
function within(edges: UmlEdge[], start: string, depth: number): Set<string> {
	const near = new Set([start]);
	let ring = [start];
	for (let d = 0; d < depth && ring.length; d++) {
		const next: string[] = [];
		for (const e of edges) {
			for (const [a, b] of [[e.from, e.to], [e.to, e.from]]) {
				if (ring.includes(a) && !near.has(b)) {
					near.add(b);
					next.push(b);
				}
			}
		}
		ring = next;
	}
	return near;
}

/**
 * Classes under a folder with their relations. Related classes outside the folder come in as stubs.
 * Classes with relations come first when the cap cuts.
 */
export function umlGraph(map: Codemap, folder: string, opts: UmlFilter = {}): UmlGraph {
	const cap = opts.cap ?? 30;
	const all = classesOf(map).filter((c) => !opts.hideTests || !isTestClass(c));
	const byName = new Map<string, CodeClass[]>();
	for (const c of all) {
		const list = byName.get(c.name) ?? [];
		list.push(c);
		byName.set(c.name, list);
	}
	/** Nearest class with this name: same file, then same folder, then any. */
	const find = (name: string, near: string): CodeClass | undefined => {
		const list = byName.get(bare(name));
		if (!list?.length) return undefined;
		const dir = near.slice(0, near.lastIndexOf("/") + 1);
		return list.find((c) => c.file === near) ?? list.find((c) => c.file.startsWith(dir)) ?? list[0];
	};

	const inside = all.filter((c) => inFolder(c.file, folder));
	const edges: UmlEdge[] = [];
	const seen = new Set<string>();
	const add = (from: CodeClass, to: CodeClass | undefined, kind: UmlKind) => {
		if (!to || to === from || (opts.kinds && !opts.kinds.has(kind))) return;
		const key = `${classId(from)}\n${classId(to)}`;
		if (seen.has(key)) return;
		seen.add(key);
		edges.push({ from: classId(from), to: classId(to), kind });
	};
	for (const c of inside) {
		for (const p of c.extends ?? []) add(c, find(p, c.file), "extends");
		for (const p of c.implements ?? []) add(c, find(p, c.file), "implements");
	}
	for (const c of inside) {
		for (const f of c.fields ?? []) {
			for (const t of f.types ?? []) add(c, find(t, c.file), f.owns ? "owns" : "uses");
		}
	}

	const degree = new Map<string, number>();
	for (const e of edges) for (const id of [e.from, e.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
	const byId = new Map(all.map((c) => [classId(c), c]));
	const near = opts.focus && opts.focus.depth > 0 && byId.has(opts.focus.id) ? within(edges, opts.focus.id, opts.focus.depth) : null;
	const stubCap = near ? Infinity : (opts.stubCap ?? 12);
	const pool = inside.filter((c) => (near ? near.has(classId(c)) : !opts.hideLoose || degree.has(classId(c))));
	const ranked = [...pool].sort((a, b) => (degree.get(classId(b)) ?? 0) - (degree.get(classId(a)) ?? 0) || a.name.localeCompare(b.name));
	const kept = new Map<string, UmlNode>();
	for (const c of ranked.slice(0, cap)) kept.set(classId(c), { id: classId(c), cls: c, isStub: false });
	let stubs = 0;
	for (const e of edges) {
		for (const id of [e.from, e.to]) {
			if (kept.has(id) || stubs >= stubCap || (near && !near.has(id))) continue;
			const cls = byId.get(id);
			if (!cls || inFolder(cls.file, folder)) continue;
			const other = id === e.from ? e.to : e.from;
			if (!kept.has(other)) continue;
			kept.set(id, { id, cls, isStub: true });
			stubs++;
		}
	}
	return {
		nodes: [...kept.values()],
		edges: edges.filter((e) => kept.has(e.from) && kept.has(e.to)),
		hidden: Math.max(0, pool.length - cap),
	};
}

const ACCESS: Record<string, string> = { public: "+", private: "-", protected: "#", internal: "~" };

export interface UmlLine {
	text: string;
	isStatic?: boolean;
	isAbstract?: boolean;
}

export interface UmlBox {
	stereotype?: string;
	title: string;
	isAbstract: boolean;
	sections: UmlLine[][];
}

const isPublic = (access?: string) => !access || access === "public";

/** The text of a class box: stereotype, name, then fields (or enum values) and methods. */
export function umlBox(c: CodeClass, maxRows = 8, detail: UmlDetail = "all"): UmlBox {
	const cut = (lines: UmlLine[]) => (lines.length > maxRows ? [...lines.slice(0, maxRows - 1), { text: `… ${lines.length - maxRows + 1} more` }] : lines);
	const isAbstract = c.kind === "interface" || (c.attributes ?? []).includes("abstract");
	const box: UmlBox = {
		stereotype: c.kind === "class" ? undefined : `«${c.kind}»`,
		title: c.name,
		isAbstract,
		sections: [],
	};
	if (detail === "names") return box;
	const shown = <T extends { access?: string }>(list: T[]) => (detail === "all" ? list : list.filter((m) => isPublic(m.access)));
	const fields = shown(c.fields ?? []);
	if (c.values?.length) {
		box.sections.push(cut(c.values.map((v) => ({ text: v }))));
	} else if (fields.length) {
		box.sections.push(cut(fields.map((f) => ({ text: `${ACCESS[f.access ?? ""] ?? "+"} ${f.name}${f.type ? `: ${f.type}` : ""}` }))));
	}
	const sigs = shown(c.signatures ?? []);
	if (sigs.length) {
		const order = (a?: string) => (a === "public" || !a ? 0 : a === "protected" ? 1 : 2);
		const sorted = [...sigs].sort((a, b) => order(a.access) - order(b.access));
		box.sections.push(
			cut(
				sorted.map((s) => ({
					text: `${ACCESS[s.access ?? ""] ?? "+"} ${s.name}(${(s.params ?? []).map((p) => (p.type ? `${p.name}: ${p.type}` : p.name)).join(", ")})${s.returns ? `: ${s.returns}` : ""}`,
					isStatic: s.static,
					isAbstract: s.abstract,
				})),
			),
		);
	} else if (!c.signatures?.length && c.methods?.length) {
		box.sections.push(cut(c.methods.map((m) => ({ text: `+ ${m}()` }))));
	}
	return box;
}
