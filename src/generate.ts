import { execFile } from "child_process";
import { existsSync, readdirSync, statSync } from "fs";
import { join } from "path";

const SCRIPT = join("skills", "update-codemap", "codemap.mjs");
const TIMEOUT_MS = 5 * 60 * 1000;

/** Where Claude Code keeps contexture's codemap.mjs: installed plugin versions, then marketplace clones. */
export function scriptCandidates(home: string, list: (dir: string) => string[]): string[] {
	const plugins = join(home, ".claude", "plugins");
	const cache = join(plugins, "cache");
	const out: string[] = [];
	for (const market of list(cache)) {
		for (const plugin of list(join(cache, market))) {
			for (const version of list(join(cache, market, plugin))) out.push(join(cache, market, plugin, version, SCRIPT));
		}
	}
	const markets = join(plugins, "marketplaces");
	for (const market of list(markets)) out.push(join(markets, market, SCRIPT));
	return out;
}

/** The newest existing script, or undefined. */
export function newestScript(paths: string[], mtime: (path: string) => number | undefined): string | undefined {
	let best: { path: string; time: number } | undefined;
	for (const path of paths) {
		const time = mtime(path);
		if (time !== undefined && (!best || time > best.time)) best = { path, time };
	}
	return best?.path;
}

function listDirs(dir: string): string[] {
	try {
		return readdirSync(dir, { withFileTypes: true })
			.filter((d) => d.isDirectory())
			.map((d) => d.name);
	} catch {
		return [];
	}
}

function fileTime(path: string): number | undefined {
	try {
		const s = statSync(path);
		return s.isFile() ? s.mtimeMs : undefined;
	} catch {
		return undefined;
	}
}

/** The codemap.mjs to run: the one set in settings, else the newest one from an installed contexture. */
export function findScript(setting: string, home: string): { path: string } | { error: string } {
	if (setting) {
		return existsSync(setting) ? { path: setting } : { error: `Codemap script not found: ${setting}. Fix it in Code Notes settings.` };
	}
	const path = newestScript(scriptCandidates(home, listDirs), fileTime);
	return path
		? { path }
		: { error: "Contexture's codemap.mjs not found under ~/.claude/plugins. Install contexture or set the script path in Code Notes settings." };
}

/** Runs `node codemap.mjs --root <folder>`, which writes <folder>/.claude/codemap.json. */
export function runGenerator(node: string, script: string, folder: string): Promise<void> {
	return new Promise((resolve, reject) => {
		execFile(
			node,
			[script, "--root", folder, "--quiet"],
			{ cwd: folder, timeout: TIMEOUT_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
			(err, _stdout, stderr) => {
				if (!err) return resolve();
				reject(new Error(generatorError(node, err as NodeJS.ErrnoException & { killed?: boolean }, String(stderr))));
			},
		);
	});
}

export function generatorError(node: string, err: { code?: string | number | null; killed?: boolean; message: string }, stderr: string): string {
	if (err.code === "ENOENT") return `Node not found ("${node}"). Install Node.js or set the Node path in Code Notes settings.`;
	if (err.killed) return "Codemap generation took over 5 minutes and was stopped.";
	const last = stderr.trim().split(/\r?\n/).filter(Boolean).pop();
	return last ?? err.message;
}
