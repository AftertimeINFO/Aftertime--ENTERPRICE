import { useEffect, useMemo, useState } from "react";
import { api, type Row } from "./api";
import { childOf, formatSize, parentOf, vmPathsInLog } from "./vmFilePaths";

// Aftertime 1.7.0: «Файли з VM» - read a folder or a file of the machine under test through its agent.
// The paths the run log names (evidence, failed setup logs) are offered as buttons; any path can be typed.

const WAIT_MS = 60_000;

async function ask(kind: "list" | "read", path: string): Promise<Row> {
  const created = await api.requestVmFile(kind, path);
  const until = Date.now() + WAIT_MS;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const row = await api.vmFile(created.id);
    if (row.status === "done" || row.status === "error") return row;
    if (Date.now() > until) {
      throw new Error(row.status === "pending"
        ? "Агент VM не забрав запит за 60 с: перевірте, що агент працює (Тести → Агенти) і що це агент версії 1.3.0+"
        : "Агент VM не відповів за 60 с");
    }
  }
}

export function VmFiles({ lines }: { lines: string[] }) {
  const found = useMemo(() => vmPathsInLog(lines), [lines]);
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Row | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!path && found.length) setPath(found[0]); }, [found, path]);

  const open = async (kind: "list" | "read", target: string) => {
    setBusy(true); setError(""); setPath(target);
    try {
      let row = await ask(kind, target);
      // a folder asked as a file (or the reverse) - the agent answers what the path really is
      if (row.status === "error" && /IsADirectoryError|PermissionError: \[Errno 13\]/.test(row.error || "") && kind === "read") row = await ask("list", target);
      setResult({ ...row, path: target });
      if (row.status === "error") setError(row.error || "помилка агента");
    } catch (exc) {
      setError(exc instanceof Error ? exc.message : String(exc));
    } finally {
      setBusy(false);
    }
  };

  return <div className="vm-files">
    <header>
      <strong>Файли з VM</strong>
      <span className="muted"> - читає агент Aftertime на VM (лише дозволені теки, лише читання)</span>
    </header>
    {found.length > 0 && <div className="links">
      {found.slice(0, 8).map((item) => <span key={item}>
        <button className="link" disabled={busy} title={item} onClick={() => open("read", item)}>{item.split("\\").pop()}</button>
        <button className="link" disabled={busy} title={"Тека " + parentOf(item)} onClick={() => open("list", parentOf(item))}>📁</button>
      </span>)}
    </div>}
    <div className="row">
      <input value={path} placeholder="C:\DEV2\E2E\vanessa\logs" onChange={(event) => setPath(event.target.value)} style={{ flex: 1 }} />
      <button disabled={busy || !path} onClick={() => open("read", path)}>Відкрити файл</button>
      <button disabled={busy || !path} onClick={() => open("list", path)}>Тека</button>
      {busy && <span className="muted">чекаю агента…</span>}
    </div>
    {error && <div className="error">{error}</div>}
    {result?.status === "done" && result.entries && <table className="vm-file-list">
      <tbody>
        <tr><td colSpan={3}><button className="link" disabled={busy} onClick={() => open("list", parentOf(result.path))}>⬑ {parentOf(result.path)}</button></td></tr>
        {result.entries.map((entry: Row) => <tr key={entry.name}>
          <td><button className="link" disabled={busy} onClick={() => open(entry.dir ? "list" : "read", childOf(result.path, entry.name))}>
            {entry.dir ? "📁 " : ""}{entry.name}</button></td>
          <td className="muted">{entry.dir ? "" : formatSize(entry.size)}</td>
          <td className="muted">{entry.modified?.replace("T", " ")}</td>
        </tr>)}
        {!result.entries.length && <tr><td className="muted">тека порожня</td></tr>}
      </tbody>
    </table>}
    {result?.status === "done" && result.content != null && <>
      <div className="muted">{result.path} · {formatSize(result.size || 0)}{result.truncated ? " · показано кінець файла (1 МБ)" : ""} · {result.encoding}</div>
      <pre className="e2e-log vm-file-content">{result.content}</pre>
    </>}
  </div>;
}
