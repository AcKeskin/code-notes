import { type App, type Editor, FuzzySuggestModal } from "obsidian";
import type { Item } from "./complete";

/** Fuzzy pick a file or symbol; inserts `code:...` at the cursor. */
export class InsertModal extends FuzzySuggestModal<Item> {
	constructor(
		app: App,
		private editor: Editor,
		private items: Item[],
	) {
		super(app);
		this.setPlaceholder("Find a file or symbol");
		this.limit = 100;
	}

	getItems(): Item[] {
		return this.items;
	}

	getItemText(item: Item): string {
		return item.text;
	}

	onChooseItem(item: Item): void {
		this.editor.replaceSelection(`\`${item.link}\``);
	}
}
