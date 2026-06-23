import { useRouter } from "next/router";
import { useState } from "react";

import { RAGResponse } from "../lib/api-client";
import { API_URL, authFetch } from "../lib/api";

export default function RagPage() {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<RAGResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit() {
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const response = await authFetch(`${API_URL}/rag/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
        body: JSON.stringify({ question, k: 4 }),
      });

      if (response.status === 401) {
        router.push("/login");
        setLoading(false);
        return;
      }
      if (response.status === 403) {
        setError("Insufficient scope — your credentials don't grant access to this resource.");
        setLoading(false);
        return;
      }
      if (response.status === 503) {
        setError("The backend is starting up — please try again in a moment.");
        setLoading(false);
        return;
      }
      if (response.status === 422) {
        const body = await response.json();
        setError(JSON.stringify(body.detail));
        setLoading(false);
        return;
      }
      if (!response.ok) {
        setError(`Request failed with status ${response.status}`);
        setLoading(false);
        return;
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder("utf-8");
      
      if (!reader) {
        setLoading(false);
        return;
      }
      
      let currentAnswer = "";
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.slice(6).trim();
            if (!dataStr) continue;
            try {
              const data = JSON.parse(dataStr);
              if (data.token !== undefined) {
                currentAnswer += data.token;
                // incrementally update answer without citations initially
                setResult({ answer: currentAnswer, citations: [], confidence: 0 });
              } else if (data.answer !== undefined) {
                // final payload
                setResult(data);
              }
            } catch (e) {
              console.error("Error parsing SSE JSON", e);
            }
          }
        }
      }
    } catch {
      setError("Could not reach the backend.");
    } finally {
      setLoading(false);
    }
  }

  function renderAnswer(answer: string) {
    return answer.split(/(\[\d+\])/g).map((part, index) => {
      const match = part.match(/^\[(\d+)\]$/);
      if (!match) {
        return <span key={index}>{part}</span>;
      }
      return (
        <sup className="citation-marker" data-testid="citation-marker" key={index}>
          {part}
        </sup>
      );
    });
  }

  return (
    <main>
      <h1>RAG — Cited Answer</h1>
      <input
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        placeholder="Ask a recipe question..."
      />
      <button onClick={submit} disabled={!question || loading}>{loading ? "Asking..." : "Ask"}</button>
      {error && <p className="error">{error}</p>}
      {result && (
        <section>
          <h2>Answer</h2>
          <p>{renderAnswer(result.answer)}</p>
          <p>Confidence: {result.confidence.toFixed(2)}</p>
          {result.citations.length > 0 && (
            <ul>
              {result.citations.map((citation) => (
                <li key={citation.chunk_id}>
                  Chunk {citation.chunk_id}: {citation.score.toFixed(2)}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
