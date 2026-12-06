# Code Notes

An Obsidian plugin that ties notes to code. Link a note to a file or a function, see what that code does on hover, and see every note that talks about a file.

It reads the codemap that [contexture](https://github.com/AcKeskin/contexture)'s `/update-codemap` writes (`.claude/codemap.json`). Desktop only, since repos live outside the vault.

A fully vibe-coded Obsidian plugin I made for myself, built with [contexture](https://github.com/AcKeskin/contexture).

## Set up

1. Run `/update-codemap` in your repo, so it has `.claude/codemap.json`.
2. In **Settings > Code Notes**, press **Add repo** and paste the repo folder. The name fills in from the folder; the dialog tells you if the codemap is there.

The plugin reloads a codemap when it changes.

## Link to code

Write the link as inline code:

```md
The deck model is `code:canvas-deck/src/deck.ts`.
Rendering starts in `code:canvas-deck/src/deck.ts#Deck.render`.
See `code:canvas-deck/src/main.ts#42` for the line.
```

- `#Name` is a function, class or other symbol. `#Class.method` is a method. `#42` is a line.
- A `code:: canvas-deck/src/deck.ts` field line also counts (handy in Interactive Notes cards). It isn't shown as a chip.
- Type `` `code: `` and pick the repo, file and symbol from the suggestions, or run **Insert code link** (fuzzy search over every file and symbol).

Links show as chips. **Hover** for what the file does, its symbol, what uses it, what it uses, its tests, last change and how many notes link to it. **Click** to open the file in your editor at that line (VS Code by default; change the editor link in settings).

A chip with a red wavy line points at a file or symbol that is no longer in the codemap. A grey one means the repo's codemap didn't load. **List broken code links** (command) shows every broken link in the vault.

## Code panel

**Open code panel** (command or ribbon icon) shows the repo's files as a tree, with a badge for the number of notes linking to each file. Click a file for its details, the notes that link to it, **Open in editor** and **New note** (creates `Code notes/<repo>/<file>.md` with a link to it). **With notes** keeps only files that have notes.

## Module notes

**Update module notes** (command) writes one note per module of each repo into `Code notes/<repo>/modules/`: manifest, entry points, which modules it depends on and is used by (as links between module notes), its files (most used first, as code links) and the notes that link to its files.

The generated part sits between `%% codemap:start %%` and `%% codemap:end %%`. Write your own notes above or below it: an update only replaces the block. Links inside the block don't count as notes about a file.

Turn on **Keep module notes up to date** in settings to rewrite them whenever a codemap changes.

## Code map

**Open code map** (command or ribbon icon) shows one folder of a repo at a time: folders (double border) and files as boxes, with lines from a box to what it imports. Boxes that import others sit above them; dashed orange lines close a cycle. Boxes with no imports either way are listed below.

- A C/C++ header and its source (`Foo.hpp` + `Foo.cpp`) share one box.
- Click a box for its details and notes; lines that don't touch it fade out. Double-click a folder (or **Open folder**) to go in; the path on top goes back up.
- **Find file or symbol** jumps to a file's folder and selects it.
- **Notes on map** shows how many notes link into each box.

- **If I change this** (in a file's details): every file that imports it, directly or through others, the tests that reach it, and the notes about those files that may go stale. Boxes it reaches get an orange dashed outline.
- **Colour** boxes by churn, size, commits or "no tests reach it" to spot hotspots. Folders add up their files.
- **Health:** red dashed lines close an import cycle, and ⟲ marks files (or folders holding files) in one. **Changes with** adds dotted blue lines between boxes whose files change in the same commits but don't import each other.

**Classes (UML)** draws the classes under the current folder as a UML class diagram: stereotype («interface», «struct», «enum»), fields and method signatures with + - # visibility, static underlined, abstract in italics. Hollow triangle: extends (solid line) or implements (dashed). Filled diamond: owns. Arrow: uses (shown for the picked class). Classes outside the folder that they relate to show as dashed boxes. Double-click a class to open it in your editor. Needs class data in the codemap (contexture's tree-sitter deps).

It's kept small on purpose: one level at a time, up to 40 boxes.

## Compare codemaps

The first time a repo's codemap loads, the plugin keeps a copy (in its own folder, newest 10 per repo). **Save codemap snapshot** keeps another. **Compare codemap with a snapshot** writes a note `Code notes/<repo>/Changes since <time>.md`: new and removed files, files that grew or shrank, new and removed symbols.

## Exact or guessed

Import lines come from imports the codemap resolved, so they're exact; imports that matched several files are left out (the map says how many). A link like `#render` that several symbols share is marked as guessed in its hover card (use `#Class.method`). Callers matched by bare name, not by `Type.method`, are counted as "matched by name only".

## Install by hand

Build with `npm install` then `npm run build`, and copy `main.js`, `styles.css` and `manifest.json` into `<vault>/.obsidian/plugins/code-notes/`.

## Privacy

Reads the repo folders you add in settings (only their `.claude/codemap.json`). Clicking a chip opens an editor link (`vscode://…`). Nothing goes over the network.
