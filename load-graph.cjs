require("dotenv").config();

const fs = require("fs");
const path = require("path");
const pdf = require("pdf-parse");

const docsPath = process.env.DOCS_PATH
  ? path.resolve(process.env.DOCS_PATH)
  : path.join(__dirname, "docs");

function validateEnv() {
  const required = [
    "OPENAI_API_KEY",
    "NEO4J_URI",
    "NEO4J_USERNAME",
    "NEO4J_PASSWORD",
  ];

  for (const name of required) {
    if (!process.env[name]) {
      console.error(`Missing ${name} in .env`);
      process.exit(1);
    }
  }

  if (!fs.existsSync(docsPath)) {
    console.error(`Docs folder not found: ${docsPath}`);
    process.exit(1);
  }
}

async function loadGraph() {
  validateEnv();

  const { extractGraphFromDocument } = await import("./lib/server/graphExtract.js");
  const {
    connectNeo4j,
    closeNeo4j,
    verifyNeo4jConnection,
    saveDocumentGraph,
  } = await import("./lib/server/neo4j.js");

  const files = fs.readdirSync(docsPath);
  const pdfFiles = files.filter((file) => file.toLowerCase().endsWith(".pdf"));

  if (pdfFiles.length === 0) {
    console.log(`No PDF files found in ${docsPath}`);
    return;
  }

  const driver = connectNeo4j();
  await verifyNeo4jConnection(driver);

  console.log(`Docs path: ${docsPath}`);
  console.log(`Neo4j URI: ${process.env.NEO4J_URI}`);
  console.log(`Processing ${pdfFiles.length} PDF file(s)...`);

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

    const documentTitle = path.parse(file).name;
    const extraction = await extractGraphFromDocument(text, {
      documentTitle,
      sourceFile: file,
    });

    await saveDocumentGraph(driver, {
      source: file,
      title: documentTitle,
      entities: extraction.entities,
      relationships: extraction.relationships,
    });

    console.log(
      `Saved graph for ${file}: ${extraction.entities.length} entities, ${extraction.relationships.length} relationships`,
    );
  }

  await closeNeo4j();
  console.log("Done loading graph data.");
}

loadGraph().catch(async (error) => {
  console.error("Failed to load graph:", error.message);
  process.exit(1);
});
