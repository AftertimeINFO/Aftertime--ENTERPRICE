import { useEffect, useState } from "react";
import { api, type Row } from "./api";

/**
 * Agents that report test runs to Aftertime (ski_hire/DEV/env_ai_dev#34): the client on a machine under test sends its
 * steps with a token made here. The token is shown once; Aftertime keeps only its hash.
 */
export function AgentsPanel({ onError }: { onError: (message: string) => void }) {
  const [agents, setAgents] = useState<Row[] | null>(null);
  const [name, setName] = useState("");
  const [token, setToken] = useState<{ name: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.agents().then(setAgents).catch((error) => onError(String(error)));
  useEffect(() => { load(); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  const create = () => {
    setBusy(true);
    api.createAgent(name.trim()).then((item) => { setToken({ name: item.name, token: item.token }); setName(""); load(); })
      .catch((error) => onError(String(error))).finally(() => setBusy(false));
  };
  const revoke = (agent: Row) => {
    if (!window.confirm(`Відкликати токен агента «${agent.name}»? Агент більше не зможе надсилати кроки.`)) return;
    api.revokeAgent(agent.id).then(load).catch((error) => onError(String(error)));
  };

  return <section className="agents-panel" aria-label="Агенти">
    <header><b>Агенти машин під тестом</b></header>
    <p className="muted">Агент на машині тестів (VM, хост веб-тестів) надсилає кожен виконаний крок, з часом сервера. Токен створюється тут і показується один раз: запишіть його у файл <code>aftertime-agent.token</code> поруч з агентом (на VM - <code>C:\DEV2\Aftertime-agent</code>) і не пересилайте в чати.</p>
    {token && <div className="agents-token" role="status">
      Токен агента «{token.name}» (більше не буде показано): <code>{token.token}</code>
      <button onClick={() => { void navigator.clipboard?.writeText(token.token); }}>Копіювати</button>
      <button className="link" onClick={() => setToken(null)}>сховати</button>
    </div>}
    <table>
      <thead><tr><th>Агент</th><th>Створено</th><th>Останній зв'язок</th><th /></tr></thead>
      <tbody>{(agents || []).map((agent) => <tr key={agent.id} className={agent.revoked_at ? "muted" : ""}>
        <td>{agent.name}</td>
        <td>{new Date(agent.created_at).toLocaleString("uk-UA")}</td>
        <td>{agent.revoked_at ? "відкликано" : agent.last_seen ? new Date(agent.last_seen).toLocaleString("uk-UA") : "ще не звертався"}</td>
        <td>{!agent.revoked_at && <button onClick={() => revoke(agent)}>Відкликати</button>}</td>
      </tr>)}</tbody>
    </table>
    <div className="agents-new">
      <input value={name} placeholder="Назва нового агента, напр. vm-windev2407" onChange={(event) => setName(event.target.value)} />
      <button className="primary" disabled={busy || !name.trim()} onClick={create}>Створити агента й токен</button>
    </div>
  </section>;
}
