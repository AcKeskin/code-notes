import { type CodeLink, linkKey } from "./link";

/** Which notes link to which code files. */
export class LinkIndex {
	private byNote = new Map<string, CodeLink[]>();

	set(note: string, links: CodeLink[]): void {
		if (links.length) this.byNote.set(note, links);
		else this.byNote.delete(note);
	}

	remove(note: string): void {
		this.byNote.delete(note);
	}

	rename(oldNote: string, newNote: string): void {
		const links = this.byNote.get(oldNote);
		if (!links) return;
		this.byNote.delete(oldNote);
		this.byNote.set(newNote, links);
	}

	/** Notes linking to a file, sorted. */
	notesFor(repo: string, path: string): string[] {
		const key = linkKey(repo, path);
		const out: string[] = [];
		for (const [note, links] of this.byNote) {
			if (links.some((l) => linkKey(l.repo, l.path) === key)) out.push(note);
		}
		return out.sort();
	}

	/** Number of linking notes per file path in one repo. */
	countsFor(repo: string): Map<string, number> {
		const counts = new Map<string, number>();
		for (const links of this.byNote.values()) {
			const seen = new Set<string>();
			for (const l of links) {
				if (l.repo !== repo || seen.has(l.path)) continue;
				seen.add(l.path);
				counts.set(l.path, (counts.get(l.path) ?? 0) + 1);
			}
		}
		return counts;
	}

	entries(): Array<[string, CodeLink[]]> {
		return [...this.byNote.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	}
}
