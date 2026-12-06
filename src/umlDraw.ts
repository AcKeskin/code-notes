import { layers, type MapEdge } from "./graph";
import { type UmlEdge, type UmlGraph, type UmlNode, umlBox } from "./uml";

const W = 240;
const GAP_X = 40;
const GAP_Y = 70;
const LINE = 16;
const HEAD = 30;
const STEREO = 14;
const PAD = 6;
const STUB_H = 34;
const SVG = "http://www.w3.org/2000/svg";

interface Placed {
	node: UmlNode;
	x: number;
	y: number;
	h: number;
}

function boxHeight(n: UmlNode): number {
	if (n.isStub) return STUB_H;
	const b = umlBox(n.cls);
	return 2 + HEAD + (b.stereotype ? STEREO : 0) + b.sections.reduce((sum, s) => sum + 1 + PAD * 2 + s.length * LINE, 0);
}

/** Layout edges: parents above children, owners above what they hold. */
function layoutEdges(edges: UmlEdge[]): MapEdge[] {
	return edges.map((e) =>
		e.kind === "extends" || e.kind === "implements" ? { from: e.to, to: e.from, weight: 1 } : { from: e.from, to: e.to, weight: 1 },
	);
}

export interface UmlHandlers {
	selected: string | null;
	onSelect: (id: string) => void;
	onOpen: (node: UmlNode) => void;
}

/** Draws a UML class diagram into the canvas. */
export function drawUml(canvas: HTMLElement, graph: UmlGraph, h: UmlHandlers): void {
	const perLine = Math.max(2, Math.floor((canvas.clientWidth - 16 + GAP_X) / (W + GAP_X)) || 5);
	const linked = new Set(graph.edges.flatMap((e) => [e.from, e.to]));
	const rows = layers(
		graph.nodes.filter((n) => linked.has(n.id)),
		layoutEdges(graph.edges),
	);
	const loose = graph.nodes.filter((n) => !linked.has(n.id)).map((n) => n.id);
	if (loose.length) rows.push(loose);
	const byId = new Map(graph.nodes.map((n) => [n.id, n]));
	const placed = new Map<string, Placed>();
	let y = 0;
	let width = 0;
	for (const row of rows) {
		for (let i = 0; i < row.length; i += perLine) {
			const line = row.slice(i, i + perLine);
			let tallest = 0;
			line.forEach((id, j) => {
				const node = byId.get(id);
				if (!node) return;
				const bh = boxHeight(node);
				tallest = Math.max(tallest, bh);
				placed.set(id, { node, x: j * (W + GAP_X), y, h: bh });
			});
			width = Math.max(width, line.length * (W + GAP_X) - GAP_X);
			y += tallest + GAP_Y;
		}
	}
	const height = Math.max(0, y - GAP_Y);
	const stage = canvas.createDiv({ cls: "code-notes-map-stage" });
	stage.setCssProps({ "--code-notes-w": `${width}px`, "--code-notes-h": `${height}px` });

	const svg = document.createElementNS(SVG, "svg");
	svg.setAttribute("width", String(width));
	svg.setAttribute("height", String(height));
	svg.classList.add("code-notes-map-lines", "is-uml");
	svg.appendChild(markers());
	stage.appendChild(svg);
	for (const e of graph.edges) {
		// "uses" lines clutter the diagram: show them for the picked class only.
		if (e.kind === "uses" && e.from !== h.selected && e.to !== h.selected) continue;
		drawEdge(svg, e, placed, h.selected);
	}

	for (const p of placed.values()) drawBox(stage, p, h);
}

function markers(): SVGDefsElement {
	const defs = document.createElementNS(SVG, "defs");
	const marker = (id: string, path: string, cls: string) => {
		const m = document.createElementNS(SVG, "marker");
		m.setAttribute("id", id);
		m.setAttribute("viewBox", "0 0 20 20");
		m.setAttribute("refX", "18");
		m.setAttribute("refY", "10");
		m.setAttribute("markerWidth", "14");
		m.setAttribute("markerHeight", "14");
		m.setAttribute("orient", "auto-start-reverse");
		m.setAttribute("markerUnits", "userSpaceOnUse");
		const p = document.createElementNS(SVG, "path");
		p.setAttribute("d", path);
		p.classList.add(cls);
		m.appendChild(p);
		defs.appendChild(m);
	};
	marker("cn-triangle", "M2,2 L18,10 L2,18 Z", "code-notes-uml-hollow");
	marker("cn-diamond", "M2,10 L10,4 L18,10 L10,16 Z", "code-notes-uml-filled");
	marker("cn-arrow", "M4,3 L18,10 L4,17", "code-notes-uml-open");
	return defs;
}

/** Point on the box border facing the other box. */
function anchor(p: Placed, other: Placed): { x: number; y: number; dir: "up" | "down" | "left" | "right" } {
	if (other.y + other.h <= p.y) return { x: p.x + W / 2, y: p.y, dir: "up" };
	if (other.y >= p.y + p.h) return { x: p.x + W / 2, y: p.y + p.h, dir: "down" };
	return other.x > p.x ? { x: p.x + W, y: p.y + Math.min(p.h, 24), dir: "right" } : { x: p.x, y: p.y + Math.min(p.h, 24), dir: "left" };
}

function drawEdge(svg: SVGSVGElement, e: UmlEdge, placed: Map<string, Placed>, selected: string | null): void {
	const a = placed.get(e.from);
	const b = placed.get(e.to);
	if (!a || !b) return;
	const s = anchor(a, b);
	const t = anchor(b, a);
	const pull = (pt: { x: number; y: number; dir: string }, d: number) =>
		pt.dir === "up" ? `${pt.x},${pt.y - d}` : pt.dir === "down" ? `${pt.x},${pt.y + d}` : pt.dir === "left" ? `${pt.x - d},${pt.y}` : `${pt.x + d},${pt.y}`;
	const d = Math.max(30, Math.hypot(t.x - s.x, t.y - s.y) / 3);
	const path = document.createElementNS(SVG, "path");
	path.setAttribute("d", `M${s.x},${s.y} C${pull(s, d)} ${pull(t, d)} ${t.x},${t.y}`);
	path.classList.add("code-notes-map-line", `is-${e.kind}`);
	if (e.kind === "extends" || e.kind === "implements") path.setAttribute("marker-end", "url(#cn-triangle)");
	else if (e.kind === "owns") path.setAttribute("marker-start", "url(#cn-diamond)");
	else path.setAttribute("marker-end", "url(#cn-arrow)");
	if (selected && (e.from === selected || e.to === selected)) path.classList.add("is-active");
	else if (selected) path.classList.add("is-dim");
	const title = document.createElementNS(SVG, "title");
	title.textContent = e.kind;
	path.appendChild(title);
	svg.appendChild(path);
}

function drawBox(stage: HTMLElement, p: Placed, h: UmlHandlers): void {
	const { node } = p;
	const el = stage.createDiv({ cls: "code-notes-uml" });
	el.toggleClass("is-stub", node.isStub);
	el.toggleClass("is-selected", node.id === h.selected);
	el.setCssProps({ "--code-notes-x": `${p.x}px`, "--code-notes-y": `${p.y}px`, "--code-notes-bh": `${p.h}px` });
	el.setAttribute("title", `${node.cls.file}${node.isStub ? " (outside this folder)" : ""}`);
	const box = umlBox(node.cls);
	const head = el.createDiv({ cls: "code-notes-uml-head" });
	if (box.stereotype && !node.isStub) head.createDiv({ cls: "code-notes-uml-stereo", text: box.stereotype });
	head.createDiv({ cls: `code-notes-uml-title${box.isAbstract ? " is-abstract" : ""}`, text: box.title });
	if (!node.isStub) {
		for (const section of box.sections) {
			const sec = el.createDiv({ cls: "code-notes-uml-section" });
			for (const line of section) {
				const l = sec.createDiv({ cls: "code-notes-uml-line", text: line.text });
				l.toggleClass("is-static", Boolean(line.isStatic));
				l.toggleClass("is-abstract", Boolean(line.isAbstract));
			}
		}
	}
	el.addEventListener("click", () => h.onSelect(node.id));
	el.addEventListener("dblclick", () => h.onOpen(node));
}
