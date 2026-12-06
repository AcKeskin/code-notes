import {
	type App,
	type Editor,
	type EditorPosition,
	EditorSuggest,
	type EditorSuggestContext,
	type EditorSuggestTriggerInfo,
} from "obsidian";
import type { Codemap } from "./codemap";
import { type Completion, complete } from "./complete";

const TRIGGERS = [/`code:([^`\s]*)$/, /code::\s*(\S*)$/];

/** Suggests repos, files and symbols after `code: or code:: */
export class CodeSuggest extends EditorSuggest<Completion> {
	constructor(
		app: App,
		private maps: () => ReadonlyMap<string, Codemap>,
	) {
		super(app);
	}

	onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
		const before = editor.getLine(cursor.line).slice(0, cursor.ch);
		for (const re of TRIGGERS) {
			const m = re.exec(before);
			if (m) return { start: { line: cursor.line, ch: cursor.ch - m[1].length }, end: cursor, query: m[1] };
		}
		return null;
	}

	getSuggestions(ctx: EditorSuggestContext): Completion[] {
		return complete(ctx.query, this.maps());
	}

	renderSuggestion(c: Completion, el: HTMLElement): void {
		el.addClass("code-notes-suggestion");
		el.createDiv({ text: c.label });
		if (c.detail) el.createDiv({ cls: "code-notes-suggestion-detail", text: c.detail });
	}

	selectSuggestion(c: Completion): void {
		const ctx = this.context;
		if (!ctx) return;
		ctx.editor.replaceRange(c.value, ctx.start, ctx.end);
		ctx.editor.setCursor({ line: ctx.start.line, ch: ctx.start.ch + c.value.length });
	}
}
