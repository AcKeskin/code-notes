import { syntaxTree } from "@codemirror/language";
import { type EditorState, type Range, RangeSetBuilder } from "@codemirror/state";
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate, WidgetType } from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import { createChip, type Host } from "./chip";
import { type CodeLink, formatCodeLink, parseCodeLink } from "./link";

const INLINE = /`(code:[^`\s]+)`/g;

class ChipWidget extends WidgetType {
	constructor(
		private link: CodeLink,
		private host: Host,
	) {
		super();
	}
	eq(other: ChipWidget): boolean {
		return formatCodeLink(other.link) === formatCodeLink(this.link);
	}
	toDOM(): HTMLElement {
		return createChip(this.link, this.host);
	}
	/** CodeMirror leaves clicks to the chip, so the cursor doesn't jump in and unrender it. */
	ignoreEvent(): boolean {
		return true;
	}
}

function inCodeBlock(state: EditorState, pos: number): boolean {
	return syntaxTree(state).resolveInner(pos, 1).name.includes("codeblock");
}

function build(view: EditorView, host: Host): DecorationSet {
	const ranges: Range<Decoration>[] = [];
	const sel = view.state.selection;
	for (const { from, to } of view.visibleRanges) {
		const text = view.state.doc.sliceString(from, to);
		for (const m of text.matchAll(INLINE)) {
			const start = from + (m.index ?? 0);
			const end = start + m[0].length;
			if (sel.ranges.some((r) => r.from <= end && r.to >= start)) continue;
			if (inCodeBlock(view.state, start)) continue;
			const link = parseCodeLink(m[1]);
			if (!link) continue;
			ranges.push(Decoration.replace({ widget: new ChipWidget(link, host) }).range(start, end));
		}
	}
	const builder = new RangeSetBuilder<Decoration>();
	for (const r of ranges) builder.add(r.from, r.to, r.value);
	return builder.finish();
}

/** Shows `code:...` as chips in live preview, except where the cursor is. */
export function livePreview(host: Host) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = this.make(view);
			}
			update(u: ViewUpdate): void {
				if (u.docChanged || u.viewportChanged || u.selectionSet || u.startState.field(editorLivePreviewField) !== u.state.field(editorLivePreviewField)) {
					this.decorations = this.make(u.view);
				}
			}
			make(view: EditorView): DecorationSet {
				return view.state.field(editorLivePreviewField) ? build(view, host) : Decoration.none;
			}
		},
		{ decorations: (v) => v.decorations },
	);
}
