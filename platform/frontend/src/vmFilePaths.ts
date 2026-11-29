// Aftertime 1.7.0: paths of the machine under test named in a run log (the runner prints where its evidence is).

const PATH_RE = /[A-Za-z]:\\(?:[^\s"'<>|?*()\[\]]+\\)*[^\s"'<>|?*()\[\],;]*/g;
// only what the agent may read; the agent checks again with its own roots
const VM_ROOTS = [/^C:\\DEV2\\E2E\\/i, /^C:\\DEV2\\Stage(\\|$)/i, /^C:\\DEV2\\Aftertime-agent(\\|$)/i];

/** VM paths in the log lines, newest mention first, without duplicates; trailing dots and colons are dropped. */
export function vmPathsInLog(lines: string[]): string[] {
  const seen = new Set<string>();
  const found: string[] = [];
  for (let index = lines.length - 1; index >= 0; index--) {
    for (const match of lines[index].matchAll(PATH_RE)) {
      const path = match[0].replace(/[.:]+$/, "").replace(/\\+$/, "");
      if (!VM_ROOTS.some((root) => root.test(path))) continue;
      const key = path.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(path);
    }
  }
  return found;
}

/** The folder of a file path (for "Показати теку"). */
export function parentOf(path: string): string {
  const index = path.lastIndexOf("\\");
  return index > 2 ? path.slice(0, index) : path;
}

/** A child path of a folder listing. */
export function childOf(folder: string, name: string): string {
  return folder.replace(/\\+$/, "") + "\\" + name;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}
