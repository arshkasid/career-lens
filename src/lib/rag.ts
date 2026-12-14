import { db, hasVec } from "./db";
import { embed } from "./llm";

export type RetrievedChunk = {
  chunkId: number;
  text: string;
  url: string;
  title: string;
  kind: string;
  scope: string;
  score: number;
};

const FRESH_MS = 14 * 24 * 60 * 60 * 1000;

export function chunkText(text: string, size = 900, overlap = 120): string[] {
  const clean = text.replace(/\r/g, "").trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const pieces = clean
    .split(/\n{2,}/)
    .flatMap((p) => (p.length > size ? p.split(/(?<=[.!?])\s+/) : [p]))
    .flatMap((p) => {
      if (p.length <= size) return [p];
      const parts: string[] = [];
      for (let i = 0; i < p.length; i += size) parts.push(p.slice(i, i + size));
      return parts;
    })
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    if (current && current.length + piece.length + 1 > size) {
      chunks.push(current);
      current = `${current.slice(-overlap)} ${piece}`;
    } else {
      current = current ? `${current}\n${piece}` : piece;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

function toBlob(vector: number[]): Buffer {
  return Buffer.from(new Float32Array(vector).buffer);
}

function fromBlob(blob: Buffer): Float32Array {
  return new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4);
}

export type IndexInput = { scope: string; url: string; title: string; text: string; kind?: string; force?: boolean };

/** Chunk, embed and store a document. Fresh copies of the same URL in the same scope are reused. */
export async function indexDocument(input: IndexInput): Promise<{ documentId: number; chunks: number; reused: boolean }> {
  const database = db();
  const existing = database.prepare("SELECT id, fetched_at FROM documents WHERE scope=? AND url=?").get(input.scope, input.url) as
    | { id: number; fetched_at: number }
    | undefined;
  if (existing && !input.force && Date.now() - existing.fetched_at < FRESH_MS) {
    const count = database.prepare("SELECT count(*) c FROM chunks WHERE document_id=?").get(existing.id) as { c: number };
    if (count.c > 0) return { documentId: existing.id, chunks: count.c, reused: true };
  }
  const chunks = chunkText(input.text);
  const embedded = await embed(chunks.map((c) => `${input.title}\n${c}`));
  const write = database.transaction(() => {
    if (existing) database.prepare("DELETE FROM documents WHERE id=?").run(existing.id);
    const info = database
      .prepare("INSERT INTO documents(scope, url, title, kind, fetched_at) VALUES(?,?,?,?,?)")
      .run(input.scope, input.url, input.title.slice(0, 300), input.kind ?? "page", Date.now());
    const documentId = Number(info.lastInsertRowid);
    const insert = database.prepare("INSERT INTO chunks(document_id, scope, text, embedding, embed_model) VALUES(?,?,?,?,?)");
    chunks.forEach((text, i) => {
      insert.run(documentId, input.scope, text, embedded ? toBlob(embedded.vectors[i]) : null, embedded?.model ?? null);
    });
    return documentId;
  });
  return { documentId: write(), chunks: chunks.length, reused: false };
}

export function isDocumentFresh(scope: string, url: string): boolean {
  const row = db().prepare("SELECT fetched_at FROM documents WHERE scope=? AND url=?").get(scope, url) as
    | { fetched_at: number }
    | undefined;
  return !!row && Date.now() - row.fetched_at < FRESH_MS;
}

export function deleteScope(scope: string) {
  db().prepare("DELETE FROM documents WHERE scope=?").run(scope);
}

const STOP = new Set(
  "a an and are as at be by for from has have in is it its of on or that the to was were will with this their they you your we our not but can what how who which about into than then also more most".split(
    " ",
  ),
);

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9+#.]*/g) ?? []).map((t) => t.replace(/\.+$/, "")).filter((t) => t.length > 1 && !STOP.has(t));
}

type Row = { id: number; text: string; scope: string; embedding: Buffer | null; embed_model: string | null; url: string; title: string; kind: string };

function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * Hybrid retrieval: cosine similarity over embeddings (through sqlite-vec when
 * it is loaded) blended with BM25 keyword scoring. Works with keywords alone
 * when no embedding model is available.
 */
export async function retrieve(opts: { scopes: string[]; query: string; k?: number; perDocument?: number }): Promise<RetrievedChunk[]> {
  const k = opts.k ?? 8;
  const perDocument = opts.perDocument ?? 3;
  if (opts.scopes.length === 0) return [];
  const database = db();
  const marks = opts.scopes.map(() => "?").join(",");
  const rows = database
    .prepare(
      `SELECT c.id, c.text, c.scope, c.embedding, c.embed_model, d.url, d.title, d.kind
       FROM chunks c JOIN documents d ON d.id = c.document_id WHERE c.scope IN (${marks})`,
    )
    .all(...opts.scopes) as Row[];
  if (rows.length === 0) return [];

  // --- keyword side (BM25)
  const queryTerms = [...new Set(tokenize(opts.query))];
  const docs = rows.map((r) => tokenize(`${r.title} ${r.text}`));
  const avgLen = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const term of queryTerms) df.set(term, docs.reduce((n, d) => n + (d.includes(term) ? 1 : 0), 0));
  const lexical = docs.map((tokens) => {
    let score = 0;
    for (const term of queryTerms) {
      const n = df.get(term) ?? 0;
      if (!n) continue;
      const tf = tokens.reduce((c, t) => c + (t === term ? 1 : 0), 0);
      if (!tf) continue;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * tokens.length) / avgLen));
    }
    return score;
  });
  const maxLex = Math.max(...lexical, 1e-9);

  // --- vector side
  const vector = new Map<number, number>();
  if (rows.some((r) => r.embedding)) {
    const q = await embed([opts.query]);
    if (q) {
      const qv = new Float32Array(q.vectors[0]);
      let done = false;
      if (hasVec()) {
        try {
          const hits = database
            .prepare(
              `SELECT id, vec_distance_cosine(embedding, ?) AS distance FROM chunks
               WHERE scope IN (${marks}) AND embed_model = ? AND embedding IS NOT NULL`,
            )
            .all(Buffer.from(qv.buffer), ...opts.scopes, q.model) as { id: number; distance: number }[];
          for (const h of hits) vector.set(h.id, 1 - h.distance);
          done = true;
        } catch {
          done = false;
        }
      }
      if (!done) {
        for (const r of rows) {
          if (r.embedding && r.embed_model === q.model) vector.set(r.id, cosine(qv, fromBlob(r.embedding)));
        }
      }
    }
  }

  const scored = rows.map((r, i) => {
    const lex = lexical[i] / maxLex;
    const vec = vector.get(r.id);
    const score = vec === undefined ? lex : 0.7 * Math.max(vec, 0) + 0.3 * lex;
    return { row: r, score };
  });
  scored.sort((a, b) => b.score - a.score);

  const perDoc = new Map<string, number>();
  const out: RetrievedChunk[] = [];
  for (const { row, score } of scored) {
    const key = `${row.scope}|${row.url}`;
    const used = perDoc.get(key) ?? 0;
    if (used >= perDocument) continue;
    perDoc.set(key, used + 1);
    out.push({ chunkId: row.id, text: row.text, url: row.url, title: row.title, kind: row.kind, scope: row.scope, score });
    if (out.length >= k) break;
  }
  return out;
}

export function ragStats() {
  const database = db();
  const documents = (database.prepare("SELECT count(*) c FROM documents").get() as { c: number }).c;
  const chunks = (database.prepare("SELECT count(*) c FROM chunks").get() as { c: number }).c;
  const embedded = (database.prepare("SELECT count(*) c FROM chunks WHERE embedding IS NOT NULL").get() as { c: number }).c;
  return { documents, chunks, embedded, nativeVectorSearch: hasVec() };
}
