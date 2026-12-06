export interface Folder {
	name: string;
	path: string;
	folders: Folder[];
	/** Full file paths, sorted. */
	files: string[];
	/** Files in this folder and below. */
	count: number;
}

/** Folder tree of file paths. Folders first, both sorted by name. */
export function buildTree(paths: string[]): Folder {
	const root: Folder = { name: "", path: "", folders: [], files: [], count: 0 };
	const byPath = new Map<string, Folder>([["", root]]);
	for (const p of [...paths].sort()) {
		const parts = p.split("/");
		let folder = root;
		folder.count++;
		for (let i = 0; i < parts.length - 1; i++) {
			const path = parts.slice(0, i + 1).join("/");
			let next = byPath.get(path);
			if (!next) {
				next = { name: parts[i], path, folders: [], files: [], count: 0 };
				byPath.set(path, next);
				folder.folders.push(next);
			}
			next.count++;
			folder = next;
		}
		folder.files.push(p);
	}
	for (const f of byPath.values()) f.folders.sort((a, b) => a.name.localeCompare(b.name));
	return root;
}

/** Notes per folder: sum of the counts of the files below it. */
export function folderNoteCount(folder: Folder, counts: ReadonlyMap<string, number>): number {
	let n = 0;
	for (const f of folder.files) n += counts.get(f) ?? 0;
	for (const sub of folder.folders) n += folderNoteCount(sub, counts);
	return n;
}
