import { useState } from "react";

import { DefaultService, ExtractResponse, ApiError } from "../lib/api-client";

export default function ExtractPage() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ExtractResponse | null>(null);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setResult(null);
    try {
      const response = await DefaultService.extractExtractPost({ text });
      setResult(response);
    } catch (err: any) {
      if (err instanceof ApiError) {
        if (err.status === 503) {
          setError("The backend is starting up — please try again in a moment.");
        } else if (err.status === 422) {
          setError(JSON.stringify(err.body?.detail || err.body));
        } else {
          setError(`Request failed with status ${err.status}`);
        }
      } else {
        setError("Could not reach the backend.");
      }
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
