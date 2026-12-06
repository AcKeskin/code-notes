/** A link from a note to code: `code:<repo>/<path>#<anchor>`. */
export interface CodeLink {
	repo: string;
	path: string;
	anchor?: string;
	/** Line in the note, 0-based. */
	noteLine?: number;
}

export const PREFIX = "code:";

/** Parses "code:repo/path#anchor" (the prefix is optional). */
export function parseCodeLink(text: string): CodeLink | null {
	let s = text.trim();
	if (s.startsWith(PREFIX)) s = s.slice(PREFIX.length);
	if (!s || /\s/.test(s)) return null;
	const hash = s.indexOf("#");
	const target = hash < 0 ? s : s.slice(0, hash);
	const anchor = hash < 0 ? undefined : s.slice(hash + 1) || undefined;
	const slash = target.indexOf("/");
	if (slash <= 0 || slash === target.length - 1) return null;
	return { repo: target.slice(0, slash), path: target.slice(slash + 1), anchor };
}

export function formatCodeLink(link: CodeLink): string {
	return `${PREFIX}${link.repo}/${link.path}${link.anchor ? `#${link.anchor}` : ""}`;
}

export function linkKey(repo: string, path: string): string {
	return `${repo}/${path}`;
}

const INLINE = /`(code:[^`\s]+)`/g;
const FIELD = /^\s*(?:[-*+]\s+)?code::\s*(\S+)\s*$/;
const FENCE = /^\s*(```|~~~)/;
export const GEN_START = "%% codemap:start %%";
export const GEN_END = "%% codemap:end %%";

/** Code links in a note: inline `code:...` and `code:: ...` field lines. Skips fenced blocks and generated module-note parts. */
export function findCodeLinks(markdown: string): CodeLink[] {
	const out: CodeLink[] = [];
	let fence: string | null = null;
	let generated = false;
	markdown.split("\n").forEach((line, i) => {
		const t = line.trim();
		if (t === GEN_START) generated = true;
		if (t === GEN_END) generated = false;
		if (generated) return;
		const f = FENCE.exec(line);
		if (f) {
			if (fence === null) fence = f[1];
			else if (f[1] === fence) fence = null;
			return;
		}
		if (fence !== null) return;
		const field = FIELD.exec(line);
		if (field) {
			const link = parseCodeLink(field[1]);
			if (link) out.push({ ...link, noteLine: i });
			return;
		}
		for (const m of line.matchAll(INLINE)) {
			const link = parseCodeLink(m[1]);
			if (link) out.push({ ...link, noteLine: i });
		}
	});
	return out;
}
