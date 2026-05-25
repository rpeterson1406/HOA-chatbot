import OpenAI from "openai";
import { Pinecone } from "@pinecone-database/pinecone";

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

export async function answerHoaQuestion({ question, history = [] }) {
  const context = await retrieveHoaContext(question);
  const contextText = context.length
    ? context
        .map((item, i) => `[${i + 1}] ${item.title}\n${item.text}`)
        .join("\n\n")
    : "No matching HOA documents were found in Pinecone.";

  const openai = getOpenAI();
  const completion = await openai.chat.completions.create({
    model: process.env.OPENAI_CHAT_MODEL || DEFAULT_CHAT_MODEL,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "You are an HOA assistant. Answer using the provided HOA document context when possible. Be concise, cite source numbers like [1], and say when the documents do not contain enough information. Do not give legal advice."
      },
      {
        role: "user",
        content: `Recent chat:\n${history
          .slice(-6)
          .map((m) => `${m.role}: ${m.content}`)
          .join("\n")}\n\nHOA document context:\n${contextText}\n\nQuestion: ${question}`
      }
    ]
  });

  return {
    answer: completion.choices[0]?.message?.content || "I could not generate an answer.",
    sources: context.map((item) => ({
      id: item.id,
      title: item.title,
      score: item.score
    }))
  };
}
