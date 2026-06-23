"""RAG composer — retrieve → assemble → generate → cite → grounding check.

Per the Evaluation Methodology Rule, the grounding criterion is:
`len(citations) > 0` is required when `answer` is not the empty-
retrieval sentinel. Every cited `chunk_id` must correspond to a
chunk in the top-`k` retrieved from Weaviate.

The generator call uses `do_sample=False` so retrieval and metric
reproducibility hold across runs.
"""
import re
import math
import json
import asyncio
from typing import Tuple

PROMPT_TEMPLATE = """\
You are answering a recipe question. Use ONLY the numbered sources below.
Cite each claim with the source number in square brackets, e.g. [1].
If the sources do not contain the answer, say: I cannot answer this from the available sources.

Sources:
{sources}

Question: {question}
Answer:"""

SENTINEL = "I cannot answer this from the available sources"
CITATION_PATTERN = re.compile(r"\[(\d+)\]")


def assemble_prompt(question: str, chunks: list[dict]) -> Tuple[str, dict[int, dict]]:
    """Number the retrieved chunks 1..k and substitute into the prompt template.

    Returns (prompt_str, {citation_index: chunk_dict}).
    """
    numbered: dict[int, dict] = {}
    source_lines = []
    for index, chunk in enumerate(chunks, start=1):
        numbered[index] = chunk
        source_lines.append(f"[{index}] {chunk.get('text', '')}")
    prompt = PROMPT_TEMPLATE.format(
        sources="\n".join(source_lines),
        question=question,
    )
    return prompt, numbered


def extract_citations(answer: str, numbered: dict[int, dict]) -> list[dict]:
    """Pull [N]-style markers from `answer` and resolve to retrieved chunks.

    Each return value is shaped {"chunk_id": int, "score": float}. Only
    indices that are present in `numbered` are returned; duplicates are
    de-duplicated.
    """
    citations = []
    seen = set()
    for match in CITATION_PATTERN.finditer(answer):
        index = int(match.group(1))
        if index in seen or index not in numbered:
            continue
        seen.add(index)
        chunk = numbered[index]
        score = float(chunk.get("rerank_score", max(0.0, min(1.0, 1.0 - float(chunk.get("_additional", {}).get("distance", 1.0))))))
        citations.append({"chunk_id": int(chunk["chunk_id"]), "score": score})
    return citations


def sigmoid(x: float) -> float:
    return 1 / (1 + math.exp(-x))


_STREAM_SENTINEL = object()


async def _aiter_streamer(streamer):
    """Yield streamer tokens without blocking the event loop.

    `TextIteratorStreamer.__next__` blocks until the background
    generation thread produces the next token. Calling it directly from
    the coroutine would freeze the event loop *before* the generation
    task gets a chance to run — a deadlock. Pulling each token through
    `asyncio.to_thread` keeps the loop free to schedule that task.
    """
    iterator = iter(streamer)
    while True:
        token = await asyncio.to_thread(next, iterator, _STREAM_SENTINEL)
        if token is _STREAM_SENTINEL:
            break
        yield token


async def do_retrieval(question: str, embedder, weaviate_client, reranker, k: int, limit: int = 20) -> list[dict]:
    vector = await asyncio.to_thread(embedder.encode, question)
    vector_list = vector.tolist()
    
    def fetch_weaviate():
        return (
            weaviate_client.query.get("Chunk", ["text", "chunk_id"])
            .with_near_vector({"vector": vector_list})
            .with_additional(["distance"])
            .with_limit(limit)
            .do()
        )
    
    result = await asyncio.to_thread(fetch_weaviate)
    retrieved = result.get("data", {}).get("Get", {}).get("Chunk", [])
    if not retrieved:
        return []
        
    pairs = [[question, chunk["text"]] for chunk in retrieved]
    scores = await asyncio.to_thread(reranker.predict, pairs)
    
    for chunk, score in zip(retrieved, scores):
        chunk["rerank_score"] = sigmoid(float(score))
        
    retrieved.sort(key=lambda x: x["rerank_score"], reverse=True)
    return retrieved[:k]


async def compose_rag(question: str, embedder, weaviate_client, generator, reranker, k: int = 4):
    """Run the four-stage RAG pipeline with reranking and multi-hop.

    Returns an async generator of SSE JSON strings.
    """
    from transformers import TextIteratorStreamer
    
    retrieved = await do_retrieval(question, embedder, weaviate_client, reranker, k, limit=20)
    
    if not retrieved:
        yield f"data: {json.dumps({'answer': SENTINEL, 'citations': [], 'confidence': 0.0})}\n\n"
        return

    prompt, numbered = assemble_prompt(question, retrieved)
    streamer = TextIteratorStreamer(generator.tokenizer, skip_prompt=True, skip_special_tokens=True)
    
    # Run generator in background
    def run_generation():
        generator(prompt, max_new_tokens=256, do_sample=False, streamer=streamer)
        
    task = asyncio.create_task(asyncio.to_thread(run_generation))
    
    generated_text = ""
    async for new_text in _aiter_streamer(streamer):
        generated_text += new_text
        yield f"data: {json.dumps({'token': new_text})}\n\n"

    await task
    
    citations = extract_citations(generated_text, numbered)
    if not citations:
        yield f"data: {json.dumps({'answer': SENTINEL, 'citations': [], 'confidence': 0.0})}\n\n"
        return
        
    confidence = sum(citation["score"] for citation in citations) / len(citations)
    confidence = max(0.0, min(1.0, confidence))
    
    if confidence < 0.6:
        yield f"data: {json.dumps({'token': '\n\n[Low confidence. Performing multi-hop retrieval...]\n\n'})}\n\n"
        
        # Multi-hop retrieval
        # Extract text of cited chunks
        cited_texts = [numbered[c["chunk_id"]]["text"] for c in citations if c["chunk_id"] in numbered]
        follow_up_query = question + " " + " ".join(cited_texts)
        
        retrieved_hop = await do_retrieval(follow_up_query, embedder, weaviate_client, reranker, k, limit=20)
        
        if not retrieved_hop:
            yield f"data: {json.dumps({'answer': SENTINEL, 'citations': [], 'confidence': 0.0})}\n\n"
            return
            
        prompt_hop, numbered_hop = assemble_prompt(question, retrieved_hop)
        streamer_hop = TextIteratorStreamer(generator.tokenizer, skip_prompt=True, skip_special_tokens=True)
        
        def run_generation_hop():
            generator(prompt_hop, max_new_tokens=256, do_sample=False, streamer=streamer_hop)
            
        task_hop = asyncio.create_task(asyncio.to_thread(run_generation_hop))
        
        generated_text_hop = ""
        async for new_text in _aiter_streamer(streamer_hop):
            generated_text_hop += new_text
            yield f"data: {json.dumps({'token': new_text})}\n\n"

        await task_hop
        
        citations_hop = extract_citations(generated_text_hop, numbered_hop)
        if not citations_hop:
            yield f"data: {json.dumps({'answer': SENTINEL, 'citations': [], 'confidence': 0.0})}\n\n"
            return
            
        confidence_hop = sum(c["score"] for c in citations_hop) / len(citations_hop)
        confidence_hop = max(0.0, min(1.0, confidence_hop))
        
        yield f"data: {json.dumps({'answer': generated_text_hop, 'citations': citations_hop, 'confidence': confidence_hop})}\n\n"
    else:
        yield f"data: {json.dumps({'answer': generated_text, 'citations': citations, 'confidence': confidence})}\n\n"

