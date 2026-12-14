import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { CODEMAP_VERSION, versionWarning } from "../src/codemap";
import { findScript, generatorError, newestScript, runGenerator, scriptCandidates } from "../src/generate";

describe("versionWarning", () => {
	it("is quiet for the known version and for old codemaps without one", () => {
		expect(versionWarning({ version: CODEMAP_VERSION, files: {} })).toBeUndefined();
		expect(versionWarning({ files: {} })).toBeUndefined();
	});
	it("warns on a newer or unknown version", () => {
		expect(versionWarning({ version: 2, files: {} })).toMatch(/version 2, Code Notes reads version 1/);
		expect(versionWarning({ version: "x" as unknown as number, files: {} })).toMatch(/not one Code Notes knows/);
	});
});

describe("finding codemap.mjs", () => {
	const tree: Record<string, string[]> = {
		[join("/h", ".claude", "plugins", "cache")]: ["contexture"],
		[join("/h", ".claude", "plugins", "cache", "contexture")]: ["contexture", "contexture-ui"],
		[join("/h", ".claude", "plugins", "cache", "contexture", "contexture")]: ["0.8.1"],
		[join("/h", ".claude", "plugins", "cache", "contexture", "contexture-ui")]: ["0.8.1"],
		[join("/h", ".claude", "plugins", "marketplaces")]: ["contexture"],
	};
	const script = (...p: string[]) => join("/h", ".claude", "plugins", ...p, "skills", "update-codemap", "codemap.mjs");

	it("lists installed versions, then marketplace clones", () => {
		expect(scriptCandidates("/h", (d) => tree[d] ?? [])).toEqual([
			script("cache", "contexture", "contexture", "0.8.1"),
			script("cache", "contexture", "contexture-ui", "0.8.1"),
			script("marketplaces", "contexture"),
		]);
	});
	it("picks the newest file that exists", () => {
		const times: Record<string, number> = { a: 1, c: 3 };
		expect(newestScript(["a", "b", "c"], (p) => times[p])).toBe("c");
		expect(newestScript(["b"], () => undefined)).toBeUndefined();
	});
	it("uses the set path, and says when it is missing", () => {
		expect(findScript(join(tmpdir(), "no-such-codemap.mjs"), "/h")).toEqual({
			error: expect.stringMatching(/Codemap script not found/),
		});
		expect(findScript("", join(tmpdir(), "no-such-home"))).toEqual({ error: expect.stringMatching(/not found under ~\/.claude\/plugins/) });
	});
});

describe("runGenerator", () => {
	it("runs the script with --root and the repo as cwd", async () => {
		const dir = mkdtempSync(join(tmpdir(), "code-notes-"));
		const fake = join(dir, "codemap.mjs");
		writeFileSync(
			fake,
			`import fs from "fs"; import path from "path";
const root = process.argv[process.argv.indexOf("--root") + 1];
fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
fs.writeFileSync(path.join(root, ".claude", "codemap.json"), JSON.stringify({ version: 1, cwd: process.cwd(), files: {} }));`,
		);
		await runGenerator(process.execPath, fake, dir);
		const out = JSON.parse(readFileSync(join(dir, ".claude", "codemap.json"), "utf8"));
		expect(out.version).toBe(1);
		expect(realpathSync(out.cwd)).toBe(realpathSync(dir));
	});
	it("reports the script's last error line", async () => {
		const dir = mkdtempSync(join(tmpdir(), "code-notes-"));
		const fake = join(dir, "codemap.mjs");
		writeFileSync(fake, `console.error("first"); console.error("root not found: x"); process.exit(1);`);
		await expect(runGenerator(process.execPath, fake, dir)).rejects.toThrow("root not found: x");
	});
	it("says when node is missing", async () => {
		await expect(runGenerator("no-such-node-cmd", "x.mjs", tmpdir())).rejects.toThrow(/Node not found \("no-such-node-cmd"\)/);
	});
	it("explains a timeout", () => {
		expect(generatorError("node", { killed: true, message: "" }, "")).toMatch(/over 5 minutes/);
	});
});
