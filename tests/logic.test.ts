import { describe, expect, it } from "vitest";
import { brokenLinks, linkState } from "../src/check";
import { cardRows } from "../src/card";
import { type Codemap, resolve } from "../src/codemap";
import { complete, linkItems } from "../src/complete";
import { editorLink } from "../src/config";
import { findCodeLinks, formatCodeLink, GEN_END, GEN_START, parseCodeLink } from "../src/link";
import { mergeGenerated, moduleNoteName, renderAll } from "../src/moduleNotes";
import { isBackEdge, layers, levelGraph, pairMembers } from "../src/graph";
import { LinkIndex } from "../src/linkIndex";
import { repoError, repoNameFrom } from "../src/repoForm";
import { impactOf } from "../src/impact";
import { coChangeEdges, fileCycles, heat } from "../src/health";
import { diffMaps, diffNote } from "../src/compare";
import { type CodeClass, isTestClass, umlBox, umlGraph } from "../src/uml";
import { laneOf } from "../src/umlDraw";
import { buildTree, folderNoteCount } from "../src/tree";

const map: Codemap = {
	updated: "2026-12-06",
	files: {
		"src/deck.ts": {
			lines: 120,
			purpose: "Deck model",
			symbols: [
				{ name: "Deck", kind: "class", line: 10, endLine: 90 },
				{ name: "render", kind: "method", line: 40, parent: "Deck" },
				{ name: "render", kind: "function", line: 100 },
			],
			importedBy: ["src/main.ts"],
			tests: ["tests/deck.test.ts"],
		},
		"src/main.ts": { purpose: "Entry", imports: ["src/deck.ts"] },
		"README.md": {},
	},
};
const maps = new Map([["deck", map]]);
const repos = new Set(["deck", "other"]);

describe("parseCodeLink", () => {
	it("reads repo, path and anchor", () => {
		expect(parseCodeLink("code:deck/src/deck.ts#Deck.render")).toEqual({ repo: "deck", path: "src/deck.ts", anchor: "Deck.render" });
		expect(parseCodeLink("deck/README.md")).toEqual({ repo: "deck", path: "README.md", anchor: undefined });
	});
	it("rejects links without a path", () => {
		expect(parseCodeLink("code:deck")).toBeNull();
		expect(parseCodeLink("code:deck/")).toBeNull();
		expect(parseCodeLink("code:/src/a.ts")).toBeNull();
		expect(parseCodeLink("code:a b/c")).toBeNull();
	});
	it("round-trips", () => {
		expect(formatCodeLink(parseCodeLink("code:deck/src/deck.ts#40")!)).toBe("code:deck/src/deck.ts#40");
	});
});

describe("findCodeLinks", () => {
	it("finds inline links and fields, skipping fenced code", () => {
		const md = [
			"See `code:deck/src/deck.ts#Deck` and `code:deck/src/main.ts`.",
			"```",
			"`code:deck/hidden.ts`",
			"```",
			"- code:: deck/README.md",
			"`plain code`",
		].join("\n");
		const links = findCodeLinks(md);
		expect(links.map((l) => [l.path, l.noteLine])).toEqual([
			["src/deck.ts", 0],
			["src/main.ts", 0],
			["README.md", 4],
		]);
	});
});

describe("resolve", () => {
	it("finds files, symbols, methods and lines", () => {
		expect(resolve(map, "src/deck.ts").status).toBe("ok");
		expect(resolve(map, "src/gone.ts").status).toBe("no-file");
		const top = resolve(map, "src/deck.ts", "render");
		expect(top.status === "ok" && top.line).toBe(100);
		const method = resolve(map, "src/deck.ts", "Deck.render");
		expect(method.status === "ok" && method.line).toBe(40);
		expect(resolve(map, "src/deck.ts", "Nope").status).toBe("no-symbol");
		expect(resolve(map, "src/deck.ts", "50").status).toBe("ok");
		expect(resolve(map, "src/deck.ts", "500").status).toBe("no-symbol");
	});
});

describe("link checks", () => {
	it("tells broken from unchecked", () => {
		expect(linkState({ repo: "x", path: "a" }, repos, maps)).toBe("no-repo");
		expect(linkState({ repo: "other", path: "a" }, repos, maps)).toBe("no-map");
		expect(linkState({ repo: "deck", path: "src/deck.ts" }, repos, maps)).toBe("ok");
		const broken = brokenLinks(
			[["n.md", [{ repo: "deck", path: "gone.ts" }, { repo: "other", path: "a" }, { repo: "deck", path: "src/deck.ts" }]]],
			repos,
			maps,
		);
		expect(broken.map((b) => b.state)).toEqual(["no-file"]);
	});
});

describe("complete", () => {
	it("completes repos, files and symbols", () => {
		expect(complete("de", maps).map((c) => c.value)).toEqual(["deck/"]);
		expect(complete("deck/ma", maps)[0].value).toBe("deck/src/main.ts");
		expect(complete("deck/src/deck.ts#ren", maps).map((c) => c.value)).toEqual(["deck/src/deck.ts#Deck.render", "deck/src/deck.ts#render"]);
		expect(complete("nope/x", maps)).toEqual([]);
	});
});

describe("LinkIndex", () => {
	it("tracks notes per file across edits and renames", () => {
		const idx = new LinkIndex();
		idx.set("a.md", [{ repo: "deck", path: "src/deck.ts" }, { repo: "deck", path: "src/deck.ts", anchor: "Deck" }]);
		idx.set("b.md", [{ repo: "deck", path: "src/deck.ts" }]);
		expect(idx.countsFor("deck").get("src/deck.ts")).toBe(2);
		idx.rename("a.md", "c.md");
		expect(idx.notesFor("deck", "src/deck.ts")).toEqual(["b.md", "c.md"]);
		idx.set("b.md", []);
		expect(idx.notesFor("deck", "src/deck.ts")).toEqual(["c.md"]);
	});
});

describe("tree", () => {
	it("builds folders with counts", () => {
		const t = buildTree(Object.keys(map.files));
		expect(t.count).toBe(3);
		expect(t.files).toEqual(["README.md"]);
		expect(t.folders[0].name).toBe("src");
		expect(t.folders[0].files).toEqual(["src/deck.ts", "src/main.ts"]);
		expect(folderNoteCount(t, new Map([["src/main.ts", 2]]))).toBe(2);
	});
});

describe("card and editor link", () => {
	it("shows symbol and file info", () => {
		const rows = cardRows(map.files["src/deck.ts"], map.files["src/deck.ts"].symbols![1], 3);
		expect(rows[0]).toEqual({ label: "method", text: "Deck.render :40" });
		expect(rows.find((r) => r.label === "Notes")?.text).toBe("3 linking here");
	});
	it("fills the editor template with forward slashes", () => {
		expect(editorLink("vscode://file/{path}:{line}", "D:\\repo\\src\\a.ts", 12)).toBe("vscode://file/D:/repo/src/a.ts:12");
	});
});

describe("linkItems", () => {
	it("lists files and symbols", () => {
		const links = linkItems(maps).map((i) => i.link);
		expect(links).toContain("code:deck/src/deck.ts");
		expect(links).toContain("code:deck/src/deck.ts#Deck.render");
	});
});

describe("module notes", () => {
	const mm: Codemap = {
		updated: "2026-12-06",
		entryPoints: [{ rel: "src/main.ts", role: "main" }],
		modules: { "src/": { manifest: "src/package.json", dependsOn: { "lib/": 3 } }, "lib/": { dependsOn: {} }, "./": {} },
		files: {
			"src/main.ts": { module: "src/", purpose: "Entry", imports: ["lib/a.ts"] },
			"src/b.ts": { module: "src/", importedBy: ["src/main.ts"] },
			"lib/a.ts": { module: "lib/", importedBy: ["src/main.ts"] },
		},
	};
	it("names notes from modules", () => {
		expect(moduleNoteName("src/core/")).toBe("src-core");
		expect(moduleNoteName("./")).toBe("root");
	});
	it("renders links, files and notes", () => {
		const all = renderAll("r", mm, (p) => (p === "src/b.ts" ? ["mine.md"] : []), (m) => `M/${moduleNoteName(m)}`);
		expect([...all.keys()]).toEqual(["lib", "src"]);
		const src = all.get("src")!.block;
		expect(src).toContain("**Depends on:** [[M/lib|lib/]] (3)");
		expect(src).toContain("- `code:r/src/main.ts` (main)");
		expect(src.indexOf("src/b.ts")).toBeLessThan(src.indexOf("`code:r/src/main.ts` Entry"));
		expect(src).toContain("- [[mine]]");
		expect(all.get("lib")!.block).toContain("**Used by:** [[M/src|src/]] (3)");
		expect(findCodeLinks(src)).toEqual([]);
	});
	it("keeps text outside the block", () => {
		const block = `${GEN_START}\nnew\n${GEN_END}`;
		expect(mergeGenerated(null, "T", block)).toBe(`# T\n\n${block}\n`);
		const old = `# T\n\nmine above\n\n${GEN_START}\nold\n${GEN_END}\n\nmine below\n`;
		expect(mergeGenerated(old, "T", block)).toBe(`# T\n\nmine above\n\n${block}\n\nmine below\n`);
		expect(mergeGenerated("just mine", "T", block)).toBe(`just mine\n\n${block}\n`);
	});
});

describe("map graph", () => {
	const g: Codemap = {
		files: {
			"src/main.ts": { imports: ["src/ui/view.ts", "lib/a.ts"] },
			"src/ui/view.ts": { imports: ["lib/a.ts", "src/main.ts"] },
			"lib/a.ts": {},
			"README.md": {},
		},
	};
	it("groups one level and sums imports", () => {
		const top = levelGraph(g, "");
		expect(top.nodes.map((n) => n.id)).toEqual(["lib", "src", "README.md"]);
		expect(top.edges).toEqual([{ from: "src", to: "lib", weight: 2 }]);
		const src = levelGraph(g, "src");
		expect(src.nodes.map((n) => n.id).sort()).toEqual(["src/main.ts", "src/ui"]);
		expect(src.edges.length).toBe(2);
	});
	it("caps nodes but keeps the selected one", () => {
		const capped = levelGraph(g, "", 1, "README.md");
		expect(capped.nodes.map((n) => n.id)).toEqual(["README.md"]);
		expect(capped.hidden).toBe(2);
	});
	it("layers importers above what they import, cycles included", () => {
		const top = levelGraph(g, "");
		expect(layers(top.nodes, top.edges)).toEqual([["src", "README.md"], ["lib"]]);
		const src = levelGraph(g, "src");
		const rows = layers(src.nodes, src.edges);
		expect(rows.flat().sort()).toEqual(["src/main.ts", "src/ui"]);
		expect(src.edges.filter((e) => isBackEdge(rows, e)).length).toBe(1);
	});
});

describe("uml", () => {
	const u = {
		files: {},
		classes: [
			{ name: "Shape", kind: "interface", file: "src/shape.ts" },
			{ name: "Base", kind: "class", file: "lib/base.ts", attributes: ["abstract"] },
			{
				name: "Circle",
				kind: "class",
				file: "src/circle.ts",
				extends: ["Base"],
				implements: ["ns::Shape"],
				fields: [{ name: "c", type: "Point", access: "private", types: ["Point"], owns: true }],
				signatures: [{ name: "area", params: [{ name: "k", type: "number" }], returns: "number", access: "public", static: true }],
			},
			{ name: "Point", kind: "struct", file: "src/point.ts" },
		],
	} as unknown as Codemap;
	it("finds relations and adds outside classes as stubs", () => {
		const g = umlGraph(u, "src");
		expect(g.edges.map((e) => `${e.kind}:${e.to}`).sort()).toEqual(["extends:lib/base.ts#Base", "implements:src/shape.ts#Shape", "owns:src/point.ts#Point"]);
		expect(g.nodes.find((n) => n.id === "lib/base.ts#Base")?.isStub).toBe(true);
	});
	it("renders a class box", () => {
		const c = (u as unknown as { classes: CodeClass[] }).classes[2];
		const box = umlBox(c);
		expect(box.title).toBe("Circle");
		expect(box.sections[0][0].text).toBe("- c: Point");
		expect(box.sections[1][0]).toEqual({ text: "+ area(k: number): number", isStatic: true, isAbstract: undefined });
		expect(umlBox((u as unknown as { classes: CodeClass[] }).classes[0]).stereotype).toBe("«interface»");
	});
	it("limits members by detail level", () => {
		const c = (u as unknown as { classes: CodeClass[] }).classes[2];
		expect(umlBox(c, 8, "names").sections).toEqual([]);
		expect(umlBox(c, 8, "public").sections.map((s) => s.map((l) => l.text))).toEqual([["+ area(k: number): number"]]);
		expect(umlBox(c, 8, "all").sections.length).toBe(2);
	});
	it("filters relation kinds, loose classes and tests", () => {
		const g = umlGraph(u, "src", { kinds: new Set(["owns"]), hideLoose: true });
		expect(g.edges.map((e) => e.kind)).toEqual(["owns"]);
		expect(g.nodes.map((n) => n.id).sort()).toEqual(["src/circle.ts#Circle", "src/point.ts#Point"]);
		expect(isTestClass({ name: "CircleTests", kind: "class", file: "src/x.ts" })).toBe(true);
		expect(isTestClass({ name: "A", kind: "class", file: "src/Tests/a.cs" })).toBe(true);
		expect(isTestClass({ name: "A", kind: "class", file: "src/a.test.ts" })).toBe(true);
		expect(isTestClass({ name: "Contest", kind: "class", file: "src/contest.ts" })).toBe(false);
	});
	it("focuses on a class and its neighbours", () => {
		const g = umlGraph(u, "src", { focus: { id: "src/point.ts#Point", depth: 1 } });
		expect(g.nodes.map((n) => n.id).sort()).toEqual(["src/circle.ts#Circle", "src/point.ts#Point"]);
		const g2 = umlGraph(u, "src", { focus: { id: "src/point.ts#Point", depth: 2 } });
		expect(g2.nodes.length).toBe(4);
	});
	it("puts classes in folder lanes", () => {
		const node = (file: string, isStub = false) => ({ id: file, isStub, cls: { name: "X", kind: "class", file } });
		expect(laneOf(node("src/a.ts"), "src")).toBe("./");
		expect(laneOf(node("src/ui/a.ts"), "src")).toBe("ui/");
		expect(laneOf(node("lib/a.ts", true), "src")).toBe("Outside this folder");
	});
});

describe("impact, health, compare", () => {
	const m: Codemap = {
		files: {
			"a.ts": { imports: ["b.ts"], importedBy: ["b.ts", "c.ts"], symbols: [{ name: "run", kind: "function", line: 1 }] },
			"b.ts": { imports: ["a.ts"], importedBy: ["a.ts", "d.ts"], symbols: [{ name: "go", kind: "function" }, { name: "Box", kind: "class" }, { name: "go", kind: "method", parent: "Box" }], lines: 10 },
			"c.ts": { importedBy: ["t.test.ts"], imports: ["a.ts"], churn: 50, lines: 100, tests: ["t.test.ts"] },
			"d.ts": { imports: ["b.ts"], churn: 5, lines: 10 },
			"t.test.ts": { imports: ["c.ts"], isTest: true },
		},
		calls: [
			{ file: "d.ts", caller: "main", callee: "go" },
			{ file: "a.ts", caller: "run", callee: "Box.go" },
		],
	};
	it("walks importers and finds tests", () => {
		const i = impactOf(m, "a.ts");
		expect(i.files.map((f) => [f.path, f.depth])).toEqual([["b.ts", 1], ["c.ts", 1], ["d.ts", 2]]);
		expect(i.tests).toEqual(["t.test.ts"]);
	});
	it("marks calls by bare name as guesses", () => {
		const i = impactOf(m, "b.ts", "go");
		expect(i.callers).toEqual([{ file: "d.ts", caller: "main", isGuess: true }]);
		const j = impactOf(m, "b.ts", "Box.go");
		expect(j.callers).toEqual([
			{ file: "d.ts", caller: "main", isGuess: true },
			{ file: "a.ts", caller: "run", isGuess: false },
		]);
		expect(resolve(m, "b.ts", "go").status === "ok" && (resolve(m, "b.ts", "go") as { isGuess?: boolean }).isGuess).toBe(true);
	});
	it("finds cycles and heat", () => {
		const cyc = fileCycles(m);
		expect(cyc.get("a.ts")).toBe(cyc.get("b.ts"));
		expect(cyc.has("c.ts")).toBe(false);
		const nodes = levelGraph(m, "").nodes;
		const h = heat(m, nodes, "churn");
		expect(h.get("c.ts")).toBe(1);
		expect(h.get("d.ts")).toBe(0.5);
		expect(heat(m, nodes, "untested").get("a.ts")).toBe(1);
	});
	it("finds co-change pairs without imports", () => {
		const cm: Codemap = { files: { "x/a.ts": { changesWith: [{ file: "y/b.ts", together: 4, share: 0.5 }] }, "y/b.ts": {} } };
		expect(coChangeEdges(cm, (p) => p.split("/")[0], new Set())).toEqual([{ from: "x", to: "y", together: 4 }]);
		expect(coChangeEdges(cm, (p) => p.split("/")[0], new Set(["x\ny"]))).toEqual([]);
	});
	it("diffs two codemaps", () => {
		const after: Codemap = { files: { ...m.files, "e.ts": {}, "b.ts": { ...m.files["b.ts"], lines: 80, symbols: [{ name: "go", kind: "function" }, { name: "stop", kind: "function" }] } } };
		delete (after.files as Record<string, unknown>)["d.ts"];
		const d = diffMaps(m, after);
		expect(d.added).toEqual(["e.ts"]);
		expect(d.removed).toEqual(["d.ts"]);
		expect(d.resized).toEqual([{ path: "b.ts", from: 10, to: 80 }]);
		expect(d.symbolsAdded).toEqual([{ path: "b.ts", name: "stop" }]);
		expect(d.symbolsRemoved.map((s) => s.name).sort()).toEqual(["Box", "Box.go"]);
		const note = diffNote("r", "then", d);
		expect(note).toContain("## New files (1)");
		expect(findCodeLinks(note)).toEqual([]);
	});
});

describe("repo form", () => {
	it("suggests a name from the folder", () => {
		expect(repoNameFrom("D:\\Dev\\Projects\\Canvas Deck\\")).toBe("canvas-deck");
		expect(repoNameFrom("/home/me/flow")).toBe("flow");
	});
	it("checks name and folder", () => {
		expect(repoError("flow", "", [])).toBe("Enter the repo folder.");
		expect(repoError("my flow", "D:\\x", [])).toContain("can't have spaces");
		expect(repoError("flow", "D:\\x", ["flow"])).toContain("already called");
		expect(repoError("flow", "D:\\x", ["deck"])).toBeNull();
	});
});

describe("header and source pairs", () => {
	const cpp: Codemap = {
		files: {
			"app/Decoder.hpp": { purpose: "H.264 decoder", importedBy: ["app/Decoder.cpp", "app/main.cpp"] },
			"app/Decoder.cpp": { purpose: "Decoder", imports: ["app/Decoder.hpp"] },
			"app/main.cpp": { imports: ["app/Decoder.hpp"] },
			"app/Other.h": {},
		},
	};
	it("merges Foo.hpp and Foo.cpp into one box", () => {
		expect(pairMembers(cpp, "app/Decoder.hpp")).toEqual(["app/Decoder.cpp", "app/Decoder.hpp"]);
		expect(pairMembers(cpp, "app/Other.h")).toEqual(["app/Other.h"]);
		const g = levelGraph(cpp, "app");
		expect(g.nodes.map((n) => n.name).sort()).toEqual(["Decoder.cpp + .hpp", "Other.h", "main.cpp"]);
		expect(g.edges).toEqual([{ from: "app/main.cpp", to: "app/Decoder.cpp", weight: 1 }]);
		expect(g.owner.get("app/Decoder.hpp")).toBe("app/Decoder.cpp");
	});
});
