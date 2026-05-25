require("dotenv").config();

const fs = require("fs");
const path = require("path");
const pdf = require("pdf-parse");

const { Pinecone } = require("@pinecone-database/pinecone");
const OpenAI = require("openai");

const pineconeApiKey =
  process.env.PINECONE_API_KEY || process.env.pinecone_api_key;
const pineconeIndexName =
  process.env.PINECONE_INDEX || process.env.PINECONE_INDEX_NAME;
const pineconeNamespace = process.env.PINECONE_NAMESPACE || "hoa-docs";
const docsPath = process.env.DOCS_PATH
  ? path.resolve(process.env.DOCS_PATH)
  : path.join(__dirname, "docs");

if (!process.env.OPENAI_API_KEY) {
  console.error("Missing OPENAI_API_KEY in .env");
  process.exit(1);
}

if (!pineconeApiKey) {
  console.error("Missing PINECONE_API_KEY in .env");
  process.exit(1);
}

if (!pineconeIndexName) {
  console.error("Missing PINECONE_INDEX (or PINECONE_INDEX_NAME) in .env");
  process.exit(1);
}

if (!fs.existsSync(docsPath)) {
  console.error(`Docs folder not found: ${docsPath}`);
  process.exit(1);
}

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const pinecone = new Pinecone({
  apiKey: pineconeApiKey,
});

const index = pinecone.index(pineconeIndexName);

function toRecordId(file, chunkIndex) {
  const base = path.parse(file).name.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${base}-${chunkIndex}`;
}

async function loadDocs() {
  const files = fs.readdirSync(docsPath);
  const pdfFiles = files.filter((file) => file.toLowerCase().endsWith(".pdf"));

  if (pdfFiles.length === 0) {
    console.log(`No PDF files found in ${docsPath}`);
    return;
  }

  console.log(`Index: ${pineconeIndexName}`);
  console.log(`Namespace: ${pineconeNamespace}`);
  console.log(`Docs path: ${docsPath}`);

  for (const file of pdfFiles) {
    console.log(`Reading ${file}...`);

    const fullPath = path.join(docsPath, file);
    const dataBuffer = fs.readFileSync(fullPath);
    const pdfData = await pdf(dataBuffer);
    const text = pdfData.text || "";

    if (!text.trim()) {
      console.log(`Skipping ${file}: no readable text found.`);
      continue;
    }

    const chunks = text.match(/[\s\S]{1,1000}/g) || [];

    if (chunks.length === 0) {
      console.log(`Skipping ${file}: no chunks created.`);
      continue;
    }

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];

      if (!chunk || !chunk.trim()) continue;

      const embeddingResponse = await openai.embeddings.create({
        model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
        input: chunk,
      });

      const embedding = embeddingResponse.data[0].embedding;

      await index.upsert({
        records: [
          {
            id: toRecordId(file, i),
            values: embedding,
            metadata: {
              text: chunk,
              title: path.parse(file).name,
              source: file,
            },
          },
        ],
        namespace: pineconeNamespace,
      });

      console.log(`Uploaded chunk ${i + 1}/${chunks.length} from ${file}`);
    }
  }

  console.log("Done loading documents.");
}

loadDocs().catch((error) => {
  console.error("Failed to load documents:", error.message);
  process.exit(1);
});
