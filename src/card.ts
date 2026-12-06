import { type CodeFile, type CodeSymbol, symbolLabel } from "./codemap";

export interface CardRow {
	label: string;
	text: string;
}

const LIST = 5;

function list(items: string[] | undefined, total?: number): string {
	if (!items?.length) return "";
	const shown = items.slice(0, LIST).map((p) => p.slice(p.lastIndexOf("/") + 1));
	const count = Math.max(total ?? 0, items.length);
	return count > LIST ? `${shown.join(", ")} +${count - LIST}` : shown.join(", ");
}

/** Rows of the hover card for a file, and a symbol when the link names one. */
export function cardRows(file: CodeFile, symbol: CodeSymbol | undefined, noteCount: number): CardRow[] {
	const rows: CardRow[] = [];
	if (symbol) {
		const where = symbol.line ? ` :${symbol.line}${symbol.endLine ? `-${symbol.endLine}` : ""}` : "";
		rows.push({ label: symbol.kind, text: `${symbolLabel(symbol)}${symbol.signature ?? ""}${where}` });
	}
	if (file.purpose) rows.push({ label: "Purpose", text: file.purpose });
	if (!symbol) {
		const top = (file.symbols ?? []).filter((s) => !s.parent);
		if (top.length) rows.push({ label: "Has", text: list(top.map((s) => s.name)) });
	}
	const usedBy = list(file.importedBy);
	if (usedBy) rows.push({ label: "Used by", text: usedBy });
	const uses = list(file.imports);
	if (uses) rows.push({ label: "Uses", text: uses });
	const tests = list(file.tests, file.testsTotal);
	if (tests) rows.push({ label: "Tests", text: tests });
	if (file.lastChange) rows.push({ label: "Changed", text: `${file.lastChange}${file.commits ? ` (${file.commits} commits in 90 days)` : ""}` });
	if (noteCount) rows.push({ label: "Notes", text: `${noteCount} linking here` });
	return rows;
}
