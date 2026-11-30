import { useEffect, useState } from "react";

/**
 * 1.28.0: an open tab keeps the code it was loaded with - after an update of Aftertime it went on with the old interface
 * (30.11: the raw «502 Bad Gateway» page in the error line after the fix was already deployed). Once a minute the tab
 * reads index.html and compares the script of the build with its own; a new build shows a line with «Оновити сторінку».
 * No reload by itself: a person may be typing an answer to an agent.
 */
export const CHECK_EVERY_MS = 60_000;

export function buildOf(html: string): string | null {
  const found = /<script[^>]+src="([^"]*\/assets\/index-[^"]+\.js)"/.exec(html);
  return found ? found[1].replace(/^.*\/assets\//, "") : null;
}

export function currentBuild(doc: Document = document): string | null {
  const script = [...doc.querySelectorAll<HTMLScriptElement>("script[src]")].find((item) => /\/assets\/index-[^/]+\.js$/.test(item.src));
  return script ? script.src.replace(/^.*\/assets\//, "") : null;
}

export function UpdateNotice() {
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    const mine = currentBuild();
    if (!mine) return;  // the dev server (Vite) has no built index
    let stopped = false;
    const check = async () => {
      try {
        const html = await fetch(`/?build-check=${Date.now()}`, { cache: "no-store" }).then((response) => response.ok ? response.text() : "");
        const served = buildOf(html);
        if (!stopped && served && served !== mine) setFresh(served);
      } catch { /* Aftertime is being updated: next minute */ }
    };
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    const onFocus = () => { void check(); };
    window.addEventListener("focus", onFocus);
    return () => { stopped = true; window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, []);
  if (!fresh) return null;
  return <div className="update-notice" role="status">
    Aftertime оновлено - ця вкладка працює зі старим інтерфейсом.
    <button onClick={() => window.location.reload()}>Оновити сторінку</button>
    <button className="ghost" onClick={() => setFresh(null)} title="Нагадати пізніше">Пізніше</button>
  </div>;
}
