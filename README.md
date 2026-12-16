# Code Notes

Tie your Obsidian notes to code. Link a note to a file, a class or a function, see what that code does on hover, and see every note that talks about a file. Plus module notes that keep themselves current and a small map of how your code fits together.

A fully vibe-coded Obsidian plugin I made for myself, built with [contexture](https://github.com/AcKeskin/contexture).

![Code links in a note, with a hover card and the code panel](docs/screens/note.png)

## How it works

Code Notes doesn't parse your code. It reads the codemap that contexture's `/update-codemap` writes into a repo (`.claude/codemap.json`): files, symbols, imports, tests and git history. When the codemap changes, the plugin reloads it, so chips, cards and maps stay current.

Desktop only, since your repos live outside the vault.

## Install

**From Obsidian:** Settings > Community plugins > Browse, search for "Code Notes". (Once it's listed.)

**By hand:** download `main.js`, `styles.css` and `manifest.json` from the [latest release](https://github.com/AcKeskin/code-notes/releases/latest) into `<vault>/.obsidian/plugins/code-notes/`, then turn it on in Settings > Community plugins.

## Quick start

1. In **Settings > Code Notes**, press **Add repo** and paste the repo folder. The dialog tells you if the codemap is there.
2. No codemap yet? Run **Generate codemap** (or `/update-codemap` in Claude Code). It writes `.claude/codemap.json` into the repo.
3. In a note, type `` `code: `` and pick a file and symbol from the suggestions.

## Features

### Generate codemap

**Generate codemap** (command, or the play button on a repo in settings) runs contexture's `codemap.mjs` on the repo with Node, the same as `/update-codemap`, then reloads. It finds the newest `codemap.mjs` of an installed contexture under `~/.claude/plugins`. Set **Codemap script** in settings to use another one (for example a `claude-config` checkout), and **Node command** if Obsidian can't find `node`.

Needs [Node.js](https://nodejs.org) and contexture installed. Class data needs contexture's tree-sitter deps (see Classes below).

### Version check

If a repo's codemap is in a newer layout than Code Notes reads, you get a notice and a warning on the repo in settings. Update Code Notes, or regenerate the codemap.

### Code links

Write a link as inline code:

```md
The deck model is `code:canvas-deck/src/deck.ts`.
Rendering starts in `code:canvas-deck/src/deck.ts#Deck.render`.
See `code:canvas-deck/src/main.ts#42` for the line.
```

- `#Name` is a function, class or other symbol, `#Class.method` a method, `#42` a line.
- Links show as chips. **Hover** for what the file does, the symbol, what uses it, what it uses, its tests, its last change and how many notes link to it. **Click** to open it in your editor at that line (VS Code by default, any editor with a link scheme works).
- **Insert code link** searches every file and symbol in your repos.
- A red chip points at code that is gone. **List broken code links** finds them all.
- A `code:: repo/path` field line counts too.

### Code panel

A side panel with the repo's files as a tree and a badge for how many notes link to each. Click a file for its details, its notes, **Open in editor** and **New note**. **With notes** keeps only files you've written about.

### Module notes

**Update module notes** writes one note per module: manifest, entry points, which modules it uses and is used by (linked to each other), its files and the notes about them. The generated part sits between `%% codemap:start %%` and `%% codemap:end %%`. Write your own text around it and updates leave it alone. Turn on **Keep module notes up to date** to rewrite them when a codemap changes.

### Code map

![Code map coloured by churn, with the impact of a change](docs/screens/map.png)

One folder at a time: folders and files as boxes, lines for imports, importers on top. Double-click a folder to go in.

- **If I change this:** every file that imports the picked file (directly or through others), the tests that reach it, and the notes that may go stale.
- **Colour** by churn, size, commits or "no tests reach it" to spot hotspots.
- **Health:** import cycles in red, and **Changes with** shows files that change together but don't import each other.
- A C/C++ header and its source share one box.
- **Notes on map** shows how many notes link into each box.

### Classes (UML)

![UML class diagram of a folder](docs/screens/uml.png)

The classes under a folder as a UML class diagram: stereotypes, fields and methods with visibility, extends, implements, owns and uses. Needs class data in the codemap (contexture's tree-sitter deps: `npm install` in its `skills/update-codemap` folder, then `/update-codemap`).

The toolbar above the diagram trims it down. Changes are saved and also live in Settings > Class diagram.

- **Members**: names only, public members (default) or all members.
- **Focus**: picking a class shows only it and classes 1 or 2 lines away.
- **Collapse**: boxes show only the name; the picked box opens.
- **Hide tests** (on by default), **Hide loose** (classes with no lines), **Group by folder** (one band per subfolder).
- **Lines**: show or hide extends, implements and owns. Uses lines show for the picked class, or all of them with Uses on.
- **Zoom**: −, +, Fit, or Ctrl+wheel. Drag empty space to pan.

Settings also set rows per box section and the most classes drawn.

### Compare codemaps

The plugin keeps a copy of each codemap when it first loads (newest 10 per repo). **Compare codemap with a snapshot** writes a note with new and removed files and symbols, and files that grew or shrank.

### Exact or guessed

Import lines are exact: they come from imports the codemap resolved. A link like `#render` that several symbols share is marked as a guess on its card (use `#Class.method`), and so are callers matched by name only.

## Commands

| Command | What it does |
| --- | --- |
| Open code panel | File tree with notes per file |
| Open code map | Folder map and UML view |
| Insert code link | Search files and symbols, insert a link |
| Update module notes | Write or refresh module notes |
| Save codemap snapshot | Keep a copy of each codemap now |
| Compare codemap with a snapshot | Write a note of what changed |
| List broken code links | Every link to code that is gone |
| Generate codemap | Run contexture's codemap.mjs on a repo |
| Reload codemaps | Read all codemaps again |

## Files and network

- **Reads outside your vault:** uses Node's `fs` (desktop only) to read `.claude/codemap.json` in the repo folders you add in settings, and to check that file exists when you add a repo. It watches that `.claude` folder to reload on change. The plugin itself never writes outside your vault.
- **Reads your vault:** lists all Markdown notes and reads them to find code links (for badges, backlinks and broken link checks).
- **Writes:** module notes and compare notes into your vault (default folder `Code notes`), and codemap snapshots into the plugin's own folder.
- **Runs** `node <codemap.mjs> --root <repo>` (Node's `child_process`) only when you use Generate codemap. That script writes the repo's `.claude/codemap.json`. The plugin reads `~/.claude/plugins` to find it.
- **Opens** an editor link (`vscode://…` by default) when you click a chip.
- **No network.** Nothing leaves your computer.

## Known limits

- Desktop only.
- Needs a contexture codemap. Without one, links show grey and there is nothing to map. Generate codemap needs contexture and Node.js installed.
- Line numbers and symbols are as fresh as the last `/update-codemap`.
- The map shows up to 40 boxes per folder. It's meant to be small.

## Development

```sh
npm install
npm run dev     # watch build
npm run build   # type check + production build
npm test
```

Copy `main.js`, `styles.css` and `manifest.json` into a test vault's `.obsidian/plugins/code-notes/`.

Releasing: bump the version in `manifest.json`, `package.json` and `versions.json`, and merge to `main`. A GitHub Action builds and publishes the release (tag = version, no "v").

## License

[MIT](LICENSE)
