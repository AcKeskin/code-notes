/** Suggested link name from a folder path: its last part, lowercased, spaces to dashes. */
export function repoNameFrom(folder: string): string {
	const last = folder.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
	return last.trim().toLowerCase().replace(/\s+/g, "-");
}

/** Why the repo can't be saved, or null when it can. */
export function repoError(name: string, folder: string, otherNames: string[]): string | null {
	if (!folder.trim()) return "Enter the repo folder.";
	if (!name.trim()) return "Enter a name.";
	if (/[\s/#`]/.test(name)) return "The name can't have spaces, /, # or `.";
	if (otherNames.includes(name)) return `Another repo is already called "${name}".`;
	return null;
}
