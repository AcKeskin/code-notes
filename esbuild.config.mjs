import esbuild from "esbuild";
import { copyFileSync } from "node:fs";
import { builtinModules } from "node:module";

const prod = process.argv[2] === "production";

const copyStyles = {
	name: "copy-styles",
	setup(build) {
		build.onEnd(() => copyFileSync("src/styles.css", "styles.css"));
	},
};

const ctx = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtinModules],
	format: "cjs",
	target: "es2020",
	logLevel: "info",
	sourcemap: prod ? false : "inline",
	treeShaking: true,
	minify: prod,
	outfile: "main.js",
	plugins: [copyStyles],
});

if (prod) {
	await ctx.rebuild();
	process.exit(0);
} else {
	await ctx.watch();
}
