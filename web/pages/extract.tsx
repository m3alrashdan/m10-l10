import { useRouter } from "next/router";
import { useState } from "react";

import { ExtractResponse } from "../lib/api-client";
import { API_URL, authFetch } from "../lib/api";

export default function ExtractPage() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [result, setResult] = useState<ExtractResponse | null>(null);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setResult(null);
    try {
      const res = await authFetch(`${API_URL}/extract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.status === 403) {
        setError("Insufficient scope — your credentials don't grant access to this resource.");
        return;
      }
      if (res.status === 503) {
        setError("The backend is starting up — please try again in a moment.");
        return;
      }
      if (res.status === 422) {
        const body = await res.json();
        setError(JSON.stringify(body?.detail ?? body));
        return;
      }
      if (!res.ok) {
        setError(`Request failed with status ${res.status}`);
        return;
      }

      setResult((await res.json()) as ExtractResponse);
    } catch {
      setError("Could not reach the backend.");
    }
  }

  return (
    <main>
      <h1>Extract — Named Entity Recognition</h1>
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={submit} disabled={!text}>Extract</button>
      {error && <p className="error">{error}</p>}
      {result && (
        <section>
          <h2>Entities</h2>
          <div className="entity-list">
            {result.entities.map((entity, index) => (
              <span className="entity-span" data-testid="entity-span" key={`${entity.start}-${index}`}>
                {entity.text} <small>{entity.label}</small>
              </span>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
