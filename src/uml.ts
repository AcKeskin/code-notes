import type { Codemap } from "./codemap";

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

/**
 * Classes under a folder with their relations. Related classes outside the folder come in as stubs.
 * Classes with relations come first when the cap cuts.
 */
export function umlGraph(map: Codemap, folder: string, cap = 30, stubCap = 12): UmlGraph {
	const all = classesOf(map);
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
		if (!to || to === from) return;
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
	const ranked = [...inside].sort((a, b) => (degree.get(classId(b)) ?? 0) - (degree.get(classId(a)) ?? 0) || a.name.localeCompare(b.name));
	const kept = new Map<string, UmlNode>();
	for (const c of ranked.slice(0, cap)) kept.set(classId(c), { id: classId(c), cls: c, isStub: false });
	const byId = new Map(all.map((c) => [classId(c), c]));
	let stubs = 0;
	for (const e of edges) {
		for (const id of [e.from, e.to]) {
			if (kept.has(id) || stubs >= stubCap) continue;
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
		hidden: Math.max(0, inside.length - cap),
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

/** The text of a class box: stereotype, name, then fields (or enum values) and methods. */
export function umlBox(c: CodeClass, maxRows = 8): UmlBox {
	const cut = (lines: UmlLine[]) => (lines.length > maxRows ? [...lines.slice(0, maxRows - 1), { text: `… ${lines.length - maxRows + 1} more` }] : lines);
	const isAbstract = c.kind === "interface" || (c.attributes ?? []).includes("abstract");
	const box: UmlBox = {
		stereotype: c.kind === "class" ? undefined : `«${c.kind}»`,
		title: c.name,
		isAbstract,
		sections: [],
	};
	if (c.values?.length) {
		box.sections.push(cut(c.values.map((v) => ({ text: v }))));
	} else if (c.fields?.length) {
		box.sections.push(cut(c.fields.map((f) => ({ text: `${ACCESS[f.access ?? ""] ?? "+"} ${f.name}${f.type ? `: ${f.type}` : ""}` }))));
	}
	const sigs = c.signatures ?? [];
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
	} else if (c.methods?.length) {
		box.sections.push(cut(c.methods.map((m) => ({ text: `+ ${m}()` }))));
	}
	return box;
}
