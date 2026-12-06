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
		const { editor, start, end } = ctx;
		const line = editor.getLine(start.line);
		const inline = line.slice(0, start.ch).endsWith("`code:");
		const close = inline && line[end.ch] !== "`" ? "`" : "";
		editor.replaceRange(c.value + close, start, end);
		// After a symbol the link is done: step past the backtick. Otherwise stay inside to add #symbol.
		const done = inline && c.value.includes("#");
		editor.setCursor({ line: start.line, ch: start.ch + c.value.length + (done ? 1 : 0) });
	}
}
