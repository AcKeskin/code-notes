# Code Notes

An Obsidian plugin that ties notes to code. Link a note to a file or a function, see what that code does on hover, and see every note that talks about a file.

It reads the codemap that [contexture](https://github.com/AcKeskin/contexture)'s `/update-codemap` writes (`.claude/codemap.json`). Desktop only, since repos live outside the vault.

A fully vibe-coded Obsidian plugin I made for myself, built with [contexture](https://github.com/AcKeskin/contexture).

## Set up

1. Run `/update-codemap` in your repo, so it has `.claude/codemap.json`.
2. In **Settings > Code Notes**, add the repo: a short name and its folder. Press **Save**.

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

## Install by hand

Build with `npm install` then `npm run build`, and copy `main.js`, `styles.css` and `manifest.json` into `<vault>/.obsidian/plugins/code-notes/`.

## Privacy

Reads the repo folders you add in settings (only their `.claude/codemap.json`). Clicking a chip opens an editor link (`vscode://…`). Nothing goes over the network.
