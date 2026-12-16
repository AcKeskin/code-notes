import { ItemView, type WorkspaceLeaf } from "obsidian";
import { symbolLabel } from "./codemap";
import { renderFileDetail } from "./fileDetail";
import { isBackEdge, layers, levelGraph, type MapEdge, type MapNode, pairMembers } from "./graph";
import { type CoChangeEdge, coChangeEdges, fileCycles, HEAT_LABEL, type HeatMetric, heat } from "./health";
import { impactOf } from "./impact";
import { detailOf, type Settings, type UmlDetail } from "./config";
import { type UmlKind, umlGraph } from "./uml";
import { drawUml, legendLine } from "./umlDraw";
import type CodeNotes from "./main";

export const MAP_TYPE = "code-notes-map";

const BOX_W = 170;
const BOX_H = 46;
const GAP_X = 24;
const GAP_Y = 56;
const PER_LINE = 8;
const SEARCH_MAX = 30;
const LABEL_H = 22;
const SVG = "http://www.w3.org/2000/svg";
const ZOOM_MIN = 0.2;
const ZOOM_MAX = 2;
const DETAIL_LABEL: Record<UmlDetail, string> = { names: "Names only", public: "Public members", all: "All members" };
/** Legend rows: line kind (drawn with the diagram's own markers) and meaning. */
const LEGEND: ReadonlyArray<[UmlKind, string]> = [
	["extends", "extends"],
	["implements", "implements"],
	["owns", "owns (diamond on the owner)"],
	["uses", "uses (picked class only, unless Uses is on)"],
];
const LINE_KINDS: ReadonlyArray<[UmlKind, keyof Settings, string]> = [
	["extends", "umlShowExtends", "Extends"],
	["implements", "umlShowImplements", "Implements"],
	["owns", "umlShowOwns", "Owns"],
	["uses", "umlShowUses", "Uses"],
];

interface Placed {
	node: MapNode;
	x: number;
	y: number;
}

/** One folder level of a codemap as boxes and import lines. Double-click a folder to go in. */
export class MapView extends ItemView {
	private repo = "";
	private folder = "";
	private selected: string | null = null;
	private showNotes = true;
	private mode: "files" | "classes" = "files";
	private metric: HeatMetric = "none";
	private showCoChange = false;
	private zoom = 1;
	private zoomLabel: HTMLElement | null = null;
	private umlStage: { stage: HTMLElement; canvas: HTMLElement; width: number; height: number } | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: CodeNotes,
	) {
		super(leaf);
	}

	getViewType(): string {
		return MAP_TYPE;
	}
	getDisplayText(): string {
		return this.repo ? `Code map: ${this.repo}` : "Code map";
	}
	getIcon(): string {
		return "network";
	}

	async onOpen(): Promise<void> {
		this.render();
	}

	render(): void {
		const root = this.contentEl;
		root.empty();
		root.addClass("code-notes-map");
		const repos = [...this.plugin.store.maps.keys()];
		if (!repos.length) {
			root.createDiv({ cls: "code-notes-empty", text: "No codemaps loaded. Add a repo in Settings > Code Notes." });
			return;
		}
		if (!repos.includes(this.repo)) {
			this.repo = repos[0];
			this.folder = "";
			this.selected = null;
		}
		const map = this.plugin.store.maps.get(this.repo);
		if (!map) return;

		const bar = root.createDiv({ cls: "code-notes-bar" });
		const select = bar.createEl("select", { cls: "dropdown" });
		for (const r of repos) select.createEl("option", { text: r, value: r });
		select.value = this.repo;
		select.addEventListener("change", () => {
			this.repo = select.value;
			this.folder = "";
			this.selected = null;
			this.render();
		});
		const modes = bar.createDiv({ cls: "code-notes-modes" });
		for (const [m, label] of [["files", "Files"], ["classes", "Classes (UML)"]] as const) {
			const b = modes.createEl("button", { text: label });
			b.toggleClass("mod-cta", this.mode === m);
			b.addEventListener("click", () => {
				this.mode = m;
				this.selected = null;
				this.render();
			});
		}
		this.searchBox(bar);
		if (this.mode === "files") {
			const colour = bar.createEl("select", { cls: "dropdown" });
			for (const m of Object.keys(HEAT_LABEL) as HeatMetric[]) colour.createEl("option", { text: HEAT_LABEL[m], value: m });
			colour.value = this.metric;
			colour.addEventListener("change", () => {
				this.metric = colour.value as HeatMetric;
				this.render();
			});
			const co = bar.createEl("label", { cls: "code-notes-toggle" });
			const coBox = co.createEl("input", { type: "checkbox" });
			coBox.checked = this.showCoChange;
			co.appendText("Changes with");
			co.setAttribute("title", "Dashed lines between boxes whose files change in the same commits but don't import each other (git history).");
			coBox.addEventListener("change", () => {
				this.showCoChange = coBox.checked;
				this.render();
			});
		}
		const toggle = bar.createEl("label", { cls: "code-notes-toggle" });
		const box = toggle.createEl("input", { type: "checkbox" });
		box.checked = this.showNotes;
		toggle.appendText("Notes on map");
		box.addEventListener("change", () => {
			this.showNotes = box.checked;
			this.render();
		});

		const crumbs = root.createDiv({ cls: "code-notes-crumbs" });
		const parts = this.folder ? this.folder.split("/") : [];
		const crumb = (text: string, target: string) => {
			const a = crumbs.createEl("a", { text });
			a.addEventListener("click", () => this.go(target));
		};
		crumb(this.repo, "");
		parts.forEach((p, i) => {
			crumbs.appendText(" / ");
			crumb(p, parts.slice(0, i + 1).join("/"));
		});

		if (this.mode === "classes") this.umlBar(root);
		const main = root.createDiv({ cls: "code-notes-map-main" });
		const canvas = main.createDiv({ cls: "code-notes-map-canvas" });
		const side = main.createDiv({ cls: "code-notes-map-side" });
		if (this.mode === "classes") {
			this.drawClasses(canvas);
			this.drawClassSide(side);
		} else {
			this.drawLevel(canvas);
			this.drawSide(side);
		}
	}

	private drawClasses(canvas: HTMLElement): void {
		const map = this.plugin.store.maps.get(this.repo);
		if (!map) return;
		const subs = levelGraph(map, this.folder, 1000).nodes.filter((n) => n.isFolder);
		if (subs.length) {
			const chips = canvas.createDiv({ cls: "code-notes-subfolders" });
			chips.createSpan({ cls: "code-notes-empty", text: "Narrow to:" });
			for (const n of subs) {
				const c = chips.createEl("button", { text: `${n.name}/` });
				c.addEventListener("click", () => this.go(n.id));
			}
		}
		const s = this.plugin.settings;
		const kinds = new Set(LINE_KINDS.filter(([k, key]) => k === "uses" || s[key] === true).map(([k]) => k));
		const focus = s.umlFocusDepth > 0 && this.selected ? { id: this.selected, depth: s.umlFocusDepth } : undefined;
		const graph = umlGraph(map, this.folder, { cap: s.umlCap, hideTests: s.umlHideTests, hideLoose: s.umlHideLoose, kinds, focus });
		this.umlStage = null;
		if (!graph.nodes.length) {
			canvas.createDiv({
				cls: "code-notes-empty",
				text: umlGraph(map, this.folder).nodes.length
					? "No classes match the current filters."
					: "No classes here. The codemap lists classes when contexture's tree-sitter deps are installed (npm install in the update-codemap skill folder).",
			});
			return;
		}
		if (focus && graph.nodes.some((n) => n.id === focus.id)) {
			canvas.createDiv({ cls: "code-notes-empty code-notes-uml-focus", text: "Showing the picked class and its neighbours. Click it again to show all." });
		}
		const drawn = drawUml(canvas, graph, {
			selected: this.selected,
			onSelect: (id) => {
				this.selected = id === this.selected ? null : id;
				this.render();
			},
			onOpen: (node) => this.plugin.open({ repo: this.repo, path: node.cls.file, anchor: node.cls.name }),
		}, {
			folder: this.folder,
			detail: s.umlDetail,
			rows: s.umlRows,
			collapsed: s.umlCollapsed,
			groupByFolder: s.umlGroupByFolder,
			showUses: s.umlShowUses,
		});
		drawn.stage.addClass("is-zoomable");
		this.umlStage = { ...drawn, canvas };
		this.setZoom(this.zoom);
		this.panAndZoom(canvas);
		if (graph.hidden) canvas.createDiv({ cls: "code-notes-empty", text: `${graph.hidden} more classes not shown. Narrow to a folder to see them.` });
	}

	/** Class diagram options. Changes are saved as the new defaults. */
	private umlBar(root: HTMLElement): void {
		const s = this.plugin.settings;
		const bar = root.createDiv({ cls: "code-notes-bar code-notes-uml-bar" });
		const set = <K extends keyof Settings>(key: K, value: Settings[K]) => {
			s[key] = value;
			void this.plugin.saveSettings();
			this.render();
		};
		const dropdown = (options: Record<string, string>, value: string, onChange: (v: string) => void, tip: string) => {
			const sel = bar.createEl("select", { cls: "dropdown" });
			for (const [v, text] of Object.entries(options)) sel.createEl("option", { text, value: v });
			sel.value = value;
			sel.setAttribute("title", tip);
			sel.addEventListener("change", () => onChange(sel.value));
		};
		const check = (text: string, value: boolean, onChange: (v: boolean) => void, tip: string, parent = bar) => {
			const label = parent.createEl("label", { cls: "code-notes-toggle" });
			const box = label.createEl("input", { type: "checkbox" });
			box.checked = value;
			label.appendText(text);
			label.setAttribute("title", tip);
			box.addEventListener("change", () => onChange(box.checked));
		};
		const sep = () => bar.createDiv({ cls: "code-notes-sep" });
		dropdown(DETAIL_LABEL, s.umlDetail, (v) => set("umlDetail", detailOf(v)), "Members shown in each box");
		dropdown({ "0": "Focus: off", "1": "Focus: 1 step", "2": "Focus: 2 steps" }, String(s.umlFocusDepth), (v) => set("umlFocusDepth", Number(v)), "Picking a class shows only it and classes this many lines away");
		sep();
		check("Collapse", s.umlCollapsed, (v) => set("umlCollapsed", v), "Boxes show only the name; the picked box opens");
		check("Hide tests", s.umlHideTests, (v) => set("umlHideTests", v), "Hide classes in test folders or files, or named *Test(s)");
		check("Hide loose", s.umlHideLoose, (v) => set("umlHideLoose", v), "Hide classes with no lines");
		check("Group by folder", s.umlGroupByFolder, (v) => set("umlGroupByFolder", v), "Draw each subfolder in its own band");
		sep();
		const lines = bar.createDiv({ cls: "code-notes-uml-lines" });
		lines.createSpan({ cls: "code-notes-empty", text: "Lines:" });
		for (const [kind, key, text] of LINE_KINDS) {
			const tip = kind === "uses" ? "All uses lines. Off: only the picked class's." : `Show ${kind} lines`;
			check(text, s[key] === true, (v) => set(key, v), tip, lines);
		}
		const zoom = bar.createDiv({ cls: "code-notes-zoom" });
		const button = (text: string, tip: string, onClick: () => void) => {
			const b = zoom.createEl("button", { text });
			b.setAttribute("title", tip);
			b.addEventListener("click", onClick);
		};
		button("−", "Zoom out (Ctrl+wheel)", () => this.setZoom(this.zoom / 1.2));
		this.zoomLabel = zoom.createSpan({ cls: "code-notes-zoom-label", text: `${Math.round(this.zoom * 100)}%` });
		button("+", "Zoom in (Ctrl+wheel)", () => this.setZoom(this.zoom * 1.2));
		button("Fit", "Fit the diagram in view", () => this.fit());
	}

	private setZoom(z: number): void {
		this.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
		this.umlStage?.stage.setCssProps({ "--code-notes-zoom": String(this.zoom) });
		this.zoomLabel?.setText(`${Math.round(this.zoom * 100)}%`);
	}

	private fit(): void {
		const u = this.umlStage;
		if (!u || !u.width || !u.height) return;
		const w = u.canvas.clientWidth - 16;
		// Space below what sits above the stage (subfolder chips, notes).
		const above = u.stage.getBoundingClientRect().top - u.canvas.getBoundingClientRect().top + u.canvas.scrollTop;
		const h = u.canvas.clientHeight - 16 - above;
		this.setZoom(Math.min(1, w / u.width, h / u.height));
	}

	/** Ctrl+wheel zooms; dragging empty space scrolls. */
	private panAndZoom(canvas: HTMLElement): void {
		canvas.addEventListener(
			"wheel",
			(e) => {
				if (!e.ctrlKey && !e.metaKey) return;
				e.preventDefault();
				this.setZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
			},
			{ passive: false },
		);
		canvas.addEventListener("pointerdown", (e) => {
			// Only empty space pans: the canvas, the stage or the lines layer.
			const stage = this.umlStage?.stage;
			const empty = [canvas, stage, stage?.firstElementChild].some((el) => el && el === e.target);
			if (e.button !== 0 || !empty) return;
			// Leave scrollbar drags alone.
			if (e.offsetX > canvas.clientWidth || e.offsetY > canvas.clientHeight) return;
			const start = { x: e.clientX, y: e.clientY, left: canvas.scrollLeft, top: canvas.scrollTop };
			canvas.setPointerCapture(e.pointerId);
			canvas.addClass("is-panning");
			const move = (m: PointerEvent) => {
				canvas.scrollLeft = start.left - (m.clientX - start.x);
				canvas.scrollTop = start.top - (m.clientY - start.y);
			};
			const up = () => {
				canvas.removeEventListener("pointermove", move);
				canvas.removeClass("is-panning");
			};
			canvas.addEventListener("pointermove", move);
			canvas.addEventListener("lostpointercapture", up, { once: true });
		});
	}

	private drawClassSide(side: HTMLElement): void {
		const map = this.plugin.store.maps.get(this.repo);
		const sel = this.selected;
		const hash = sel?.lastIndexOf("#") ?? -1;
		if (!map || !sel || hash < 0) {
			side.createDiv({ cls: "code-notes-empty", text: "Click a class for details, double-click to open it in your editor." });
			const legend = side.createDiv({ cls: "code-notes-legend" });
			for (const [kind, text] of LEGEND) {
				const row = legend.createDiv({ cls: "code-notes-card-row" });
				row.appendChild(legendLine(kind));
				row.createSpan({ text });
			}
			legend.createDiv({ cls: "code-notes-card-row", text: "Dashed boxes are outside this folder." });
			return;
		}
		const file = sel.slice(0, hash);
		side.createDiv({ cls: "code-notes-card-title", text: sel.slice(hash + 1) });
		side.createDiv({ cls: "code-notes-empty", text: file });
		renderFileDetail(side, this.plugin, this.repo, file);
	}

	private go(folder: string, select: string | null = null): void {
		this.folder = folder;
		this.selected = select;
		this.render();
	}

	private drawLevel(canvas: HTMLElement): void {
		const map = this.plugin.store.maps.get(this.repo);
		if (!map) return;
		const graph = levelGraph(map, this.folder, undefined, this.selected ?? undefined);
		// A header picked in search sits in its source file's box.
		if (this.selected) this.selected = graph.owner.get(this.selected) ?? this.selected;
		if (!graph.nodes.length) {
			canvas.createDiv({ cls: "code-notes-empty", text: "Nothing here." });
			return;
		}
		const linked = new Set(graph.edges.flatMap((e) => [e.from, e.to]));
		const rows = layers(
			graph.nodes.filter((n) => linked.has(n.id)),
			graph.edges,
		);
		const loose = graph.nodes.filter((n) => !linked.has(n.id)).map((n) => n.id);
		const byId = new Map(graph.nodes.map((n) => [n.id, n]));
		const placed = new Map<string, Placed>();
		const perLine = Math.max(2, Math.floor((canvas.clientWidth - 16 + GAP_X) / (BOX_W + GAP_X)) || PER_LINE);
		let y = 0;
		let width = 0;
		let looseTop = -1;
		const place = (row: string[]) => {
			for (let i = 0; i < row.length; i += perLine) {
				const line = row.slice(i, i + perLine);
				line.forEach((id, j) => {
					const node = byId.get(id);
					if (node) placed.set(id, { node, x: j * (BOX_W + GAP_X), y });
				});
				width = Math.max(width, line.length * (BOX_W + GAP_X) - GAP_X);
				y += BOX_H + GAP_Y;
			}
		};
		for (const row of rows) place(row);
		if (loose.length) {
			looseTop = y;
			y += LABEL_H;
			place(loose);
		}
		const height = y - GAP_Y;
		const stage = canvas.createDiv({ cls: "code-notes-map-stage" });
		stage.setCssProps({ "--code-notes-w": `${width}px`, "--code-notes-h": `${height}px` });

		const svg = document.createElementNS(SVG, "svg");
		svg.setAttribute("width", String(width));
		svg.setAttribute("height", String(height));
		svg.classList.add("code-notes-map-lines");
		// Many lines and nothing picked: draw them faint so the boxes stay readable.
		svg.classList.toggle("is-busy", !this.selected && graph.edges.length > 25);
		stage.appendChild(svg);
		for (const e of graph.edges) this.drawEdge(svg, e, placed, rows);
		if (this.showCoChange) {
			const pairs = new Set(graph.edges.map((e) => (e.from < e.to ? `${e.from}\n${e.to}` : `${e.to}\n${e.from}`)));
			const owner = (p: string) => {
				const id = graph.owner.get(p);
				return id && placed.has(id) ? id : undefined;
			};
			for (const c of coChangeEdges(map, owner, pairs)) this.drawCoChange(svg, c, placed);
		}
		if (looseTop >= 0) {
			const label = stage.createDiv({ cls: "code-notes-map-label", text: rows.length ? "No imports to or from the boxes above" : "No imports between these" });
			label.setCssProps({ "--code-notes-y": `${looseTop}px` });
		}

		const heatOf = heat(map, graph.nodes, this.metric);
		const cycles = fileCycles(map);
		const impacted = new Set<string>();
		if (this.selected && map.files[this.selected]) {
			for (const member of pairMembers(map, this.selected)) {
				for (const f of impactOf(map, member).files) {
					const id = graph.owner.get(f.path);
					if (id) impacted.add(id);
				}
			}
		}
		const counts = this.plugin.index.countsFor(this.repo);
		const notesIn = (n: MapNode) => {
			if (!n.isFolder) return (n.members ?? [n.id]).reduce((sum, m) => sum + (counts.get(m) ?? 0), 0);
			let sum = 0;
			for (const [p, c] of counts) if (p.startsWith(`${n.id}/`)) sum += c;
			return sum;
		};
		for (const { node, x, y: top } of placed.values()) {
			const el = stage.createDiv({ cls: "code-notes-map-box" });
			el.toggleClass("is-folder", node.isFolder);
			el.toggleClass("is-selected", node.id === this.selected);
			el.toggleClass("is-impacted", impacted.has(node.id) && node.id !== this.selected);
			const h = heatOf.get(node.id) ?? 0;
			el.setCssProps({ "--code-notes-x": `${x}px`, "--code-notes-y": `${top}px`, "--code-notes-heat": `${Math.round(h * 70)}%` });
			el.toggleClass("has-heat", h > 0);
			const inCycle = node.isFolder ? [...cycles.keys()].filter((p) => p.startsWith(`${node.id}/`)).length : (node.members ?? [node.id]).some((m) => cycles.has(m)) ? 1 : 0;
			const name = el.createDiv({ cls: "code-notes-map-name", text: node.isFolder ? `${node.name}/` : node.name });
			if (inCycle) {
				const mark = name.createSpan({ cls: "code-notes-cycle", text: " ⟲" });
				mark.setAttribute("title", node.isFolder ? `${inCycle} files in an import cycle` : "In an import cycle");
			}
			const purpose = node.isFolder
				? `${node.count} file${node.count === 1 ? "" : "s"}`
				: (node.members ?? [node.id]).map((m) => map.files[m]?.purpose ?? "").sort((a, b) => b.length - a.length)[0];
			el.createDiv({ cls: "code-notes-map-sub", text: purpose });
			const n = this.showNotes ? notesIn(node) : 0;
			if (n) el.createSpan({ cls: "code-notes-badge code-notes-map-badge", text: String(n) });
			el.addEventListener("click", () => {
				this.selected = node.id === this.selected ? null : node.id;
				this.render();
			});
			if (node.isFolder) el.addEventListener("dblclick", () => this.go(node.id));
		}
		if (graph.hidden) canvas.createDiv({ cls: "code-notes-empty", text: `${graph.hidden} more not shown. Open a folder or search to reach them.` });
	}

	private drawEdge(svg: SVGSVGElement, e: MapEdge, placed: Map<string, Placed>, rows: string[][]): void {
		const a = placed.get(e.from);
		const b = placed.get(e.to);
		if (!a || !b) return;
		const back = isBackEdge(rows, e);
		const x1 = a.x + BOX_W / 2;
		const y1 = back ? a.y : a.y + BOX_H;
		const x2 = b.x + BOX_W / 2;
		const y2 = back ? b.y + BOX_H : b.y;
		const bend = Math.max(30, Math.abs(y2 - y1) / 2) * (back ? -1 : 1);
		const path = document.createElementNS(SVG, "path");
		path.setAttribute("d", `M${x1},${y1} C${x1},${y1 + bend} ${x2},${y2 - bend} ${x2},${y2}`);
		path.classList.add("code-notes-map-line");
		if (back) path.classList.add("is-cycle");
		if (this.selected && (e.from === this.selected || e.to === this.selected)) path.classList.add("is-active");
		else if (this.selected) path.classList.add("is-dim");
		path.setAttribute("stroke-width", String(Math.min(4, 1 + Math.log2(e.weight))));
		const title = document.createElementNS(SVG, "title");
		title.textContent = `${e.weight} import${e.weight > 1 ? "s" : ""}${back ? ", closes an import cycle" : ""}`;
		path.appendChild(title);
		svg.appendChild(path);
	}

	private drawCoChange(svg: SVGSVGElement, c: CoChangeEdge, placed: Map<string, Placed>): void {
		const a = placed.get(c.from);
		const b = placed.get(c.to);
		if (!a || !b) return;
		const x1 = a.x + BOX_W;
		const y1 = a.y + BOX_H / 2;
		const x2 = b.x;
		const y2 = b.y + BOX_H / 2;
		const [sx, sy, tx, ty] = x1 <= x2 ? [x1, y1, x2, y2] : [b.x + BOX_W, y2, a.x, y1];
		const path = document.createElementNS(SVG, "path");
		path.setAttribute("d", `M${sx},${sy} C${sx + 40},${sy} ${tx - 40},${ty} ${tx},${ty}`);
		path.classList.add("code-notes-map-line", "is-cochange");
		const title = document.createElementNS(SVG, "title");
		title.textContent = `Changed together in ${c.together} commits, no import between them`;
		path.appendChild(title);
		svg.appendChild(path);
	}

	private drawSide(side: HTMLElement): void {
		const map = this.plugin.store.maps.get(this.repo);
		if (!map || !this.selected) {
			side.createDiv({
				cls: "code-notes-empty",
				text: "Click a box for details and what depends on it (outlined). Double-click a folder to open it. Lines go from a file to what it imports; red dashed lines close an import cycle (⟲). All import lines come from resolved imports.",
			});
			const amb = map?.ambiguousImports?.count;
			if (amb) side.createDiv({ cls: "code-notes-empty", text: `${amb} imports matched several files, so the codemap left them out.` });
			return;
		}
		const id = this.selected;
		if (map.files[id]) {
			const cycles = fileCycles(map);
			for (const member of pairMembers(map, id)) {
				side.createDiv({ cls: "code-notes-card-title", text: member });
				const cycle = cycles.get(member);
				if (cycle) {
					const peers = [...cycles].filter(([p, c]) => c === cycle && p !== member).map(([p]) => p);
					side.createDiv({ cls: "code-notes-card-warn", text: `In an import cycle with ${peers.slice(0, 5).join(", ")}${peers.length > 5 ? " …" : ""}` });
				}
				renderFileDetail(side, this.plugin, this.repo, member);
			}
			return;
		}
		side.createDiv({ cls: "code-notes-card-title", text: id });
		const files = Object.keys(map.files).filter((p) => p.startsWith(`${id}/`));
		const outside = (list: string[] | undefined) => (list ?? []).filter((p) => !p.startsWith(`${id}/`));
		const uses = new Set(files.flatMap((p) => outside(map.files[p].imports)));
		const usedBy = new Set(files.flatMap((p) => outside(map.files[p].importedBy)));
		const notes = new Set(files.flatMap((p) => this.plugin.index.notesFor(this.repo, p)));
		const row = (label: string, text: string) => {
			const r = side.createDiv({ cls: "code-notes-card-row" });
			r.createSpan({ cls: "code-notes-card-label", text: label });
			r.createSpan({ text });
		};
		row("Files", String(files.length));
		const outsideText = (n: number) => `${n} file${n === 1 ? "" : "s"} outside`;
		row("Uses", outsideText(uses.size));
		row("Used by", outsideText(usedBy.size));
		row("Notes", String(notes.size));
		const cycles = new Set([...fileCycles(map)].filter(([p]) => p.startsWith(`${id}/`)).map(([, c]) => c));
		if (cycles.size) row("Cycles", `${cycles.size} import cycle${cycles.size === 1 ? "" : "s"} touch files here`);
		const list = side.createDiv({ cls: "code-notes-notes" });
		for (const note of [...notes].sort()) {
			const a = list.createEl("a", { text: note.replace(/\.md$/, "") });
			a.addEventListener("click", (e) => {
				e.preventDefault();
				void this.app.workspace.openLinkText(note, "", e.ctrlKey || e.metaKey);
			});
		}
		side.createDiv({ cls: "code-notes-actions" })
			.createEl("button", { text: "Open folder" })
			.addEventListener("click", () => this.go(id));
	}

	private searchBox(bar: HTMLElement): void {
		const wrap = bar.createDiv({ cls: "code-notes-search" });
		const input = wrap.createEl("input", { type: "search", placeholder: "Find file or symbol" });
		const results = wrap.createDiv({ cls: "code-notes-search-results" });
		input.addEventListener("input", () => {
			results.empty();
			const q = input.value.trim().toLowerCase();
			const map = this.plugin.store.maps.get(this.repo);
			if (!q || !map) return;
			let shown = 0;
			for (const [path, file] of Object.entries(map.files)) {
				if (shown >= SEARCH_MAX) break;
				const sym = path.toLowerCase().includes(q) ? undefined : (file.symbols ?? []).find((s) => s.name.toLowerCase().includes(q));
				if (!sym && !path.toLowerCase().includes(q)) continue;
				shown++;
				const item = results.createDiv({ cls: "code-notes-search-item", text: sym ? `${symbolLabel(sym)} · ${path}` : path });
				item.addEventListener("mousedown", (e) => {
					e.preventDefault();
					const slash = path.lastIndexOf("/");
					this.go(slash < 0 ? "" : path.slice(0, slash), path);
				});
			}
			if (!shown) results.createDiv({ cls: "code-notes-empty", text: "No match." });
		});
		input.addEventListener("blur", () => results.empty());
	}
}
