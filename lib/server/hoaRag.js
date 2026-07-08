import OpenAI from "openai";
import { Pinecone } from "@pinecone-database/pinecone";
import { retrieveGraphContext } from "./graphQuery.js";

const DEFAULT_CHAT_MODEL = "gpt-4o-mini";
const DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small";

let openaiClient;
let pineconeIndex;

function getOpenAI() {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }
  if (!openaiClient) {
    openaiClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return openaiClient;
}

function getPineconeIndex() {
  if (!process.env.PINECONE_API_KEY) {
    throw new Error("PINECONE_API_KEY is not configured.");
  }
  if (!process.env.PINECONE_INDEX) {
    throw new Error("PINECONE_INDEX is not configured.");
  }
  if (!pineconeIndex) {
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    pineconeIndex = pinecone.index(process.env.PINECONE_INDEX);
  }
  return pineconeIndex;
}

export async function embedText(text) {
  const openai = getOpenAI();
  const response = await openai.embeddings.create({
    model: process.env.OPENAI_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL,
    input: text
  });
  return response.data[0].embedding;
}

export async function retrieveHoaContext(question) {
  const vector = await embedText(question);
  const namespace = process.env.PINECONE_NAMESPACE || "hoa-docs";
  const index = getPineconeIndex().namespace(namespace);
  const result = await index.query({
    vector,
    topK: Number(process.env.PINECONE_TOP_K || 5),
    includeMetadata: true
  });

  return (result.matches || [])
    .filter((match) => (match.score ?? 0) >= Number(process.env.PINECONE_MIN_SCORE || 0.2))
    .map((match, i) => ({
      id: match.id,
      score: match.score,
      title: match.metadata?.title || `HOA document ${i + 1}`,
      text: match.metadata?.text || match.metadata?.content || ""
    }))
    .filter((item) => item.text.trim().length > 0);
}

function mergeSources(vectorContext, graphSources) {
  const seen = new Set();
  const sources = [];

  for (const item of [...vectorContext, ...graphSources]) {
    const key = item.title || item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({
      id: item.id,
      title: item.title,
      ...(typeof item.score === "number" ? { score: item.score } : {}),
    });
  }

  return sources;
}

export async function answerHoaQuestion({ question, history = [] }) {
  const [vectorContext, graphResult] = await Promise.all([
    retrieveHoaContext(question),
    retrieveGraphContext(question).catch((error) => {
      console.warn("Graph retrieval failed:", error.message);
      return { records: [], contextText: "", sources: [] };
    }),
  ]);

  const vectorContextText = vectorContext.length
    ? vectorContext
        .map((item, i) => `[${i + 1}] ${item.title}\n${item.text}`)
        .join("\n\n")
    : "No matching HOA documents were found in Pinecone.";

  const graphContextText =
    graphResult.contextText ||
    "No matching entities were found in the knowledge graph.";

  const openai = getOpenAI();
  const completion = await openai.chat.completions.create({
    model: process.env.OPENAI_CHAT_MODEL || DEFAULT_CHAT_MODEL,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "You are an HOA assistant. Answer using the provided document excerpts and knowledge graph context when possible. Be concise, cite document sources like [1] and graph sources like [G1], and say when the available context does not contain enough information. Do not give legal advice."
      },
      {
        role: "user",
        content: `Recent chat:\n${history
          .slice(-6)
          .map((m) => `${m.role}: ${m.content}`)
          .join("\n")}\n\nDocument excerpts:\n${vectorContextText}\n\nKnowledge graph context:\n${graphContextText}\n\nQuestion: ${question}`
      }
    ]
  });

  return {
    answer: completion.choices[0]?.message?.content || "I could not generate an answer.",
    sources: mergeSources(vectorContext, graphResult.sources),
  };
}
