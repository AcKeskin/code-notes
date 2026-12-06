import { type Codemap, resolve } from "./codemap";
import type { CodeLink } from "./link";

export type LinkState = "ok" | "no-repo" | "no-map" | "no-file" | "no-symbol";

/**
 * repos: configured repo names. maps: the ones whose codemap loaded.
 * A repo with no loaded map is "no-map": the link may be fine, it can't be checked.
 */
export function linkState(link: CodeLink, repos: ReadonlySet<string>, maps: ReadonlyMap<string, Codemap>): LinkState {
	if (!repos.has(link.repo)) return "no-repo";
	const map = maps.get(link.repo);
	if (!map) return "no-map";
	return resolve(map, link.path, link.anchor).status;
}

export const STATE_TEXT: Record<LinkState, string> = {
	ok: "",
	"no-repo": "Repo not set up in settings",
	"no-map": "No codemap loaded for this repo",
	"no-file": "File not in the codemap",
	"no-symbol": "Symbol or line not found in the file",
};

export interface BrokenLink {
	note: string;
	link: CodeLink;
	state: LinkState;
}

/** Links whose file or symbol is gone, or whose repo isn't set up. */
export function brokenLinks(
	entries: Array<[string, CodeLink[]]>,
	repos: ReadonlySet<string>,
	maps: ReadonlyMap<string, Codemap>,
): BrokenLink[] {
	const out: BrokenLink[] = [];
	for (const [note, links] of entries) {
		for (const link of links) {
			const state = linkState(link, repos, maps);
			if (state === "no-repo" || state === "no-file" || state === "no-symbol") out.push({ note, link, state });
		}
	}
	return out;
}
