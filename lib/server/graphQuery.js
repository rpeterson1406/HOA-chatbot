import neo4j from "neo4j-driver";
import { connectNeo4j, openSession } from "./neo4j.js";

const STOP_WORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
  "what", "how", "can", "could", "should", "would", "will", "do", "does",
  "did", "have", "has", "had", "i", "my", "me", "we", "our", "you", "your",
  "for", "to", "of", "in", "on", "at", "by", "with", "from", "and", "or",
  "who", "when", "where", "why", "that", "this", "these", "those", "about",
  "any", "all", "are", "hoa", "rule", "rules",
]);

const ENTITY_LIMIT = Number(process.env.GRAPH_ENTITY_LIMIT || 12);
const RELATIONSHIP_LIMIT = Number(process.env.GRAPH_RELATIONSHIP_LIMIT || 20);

function getSearchTerms(question) {
  const terms = [
    ...new Set(
      question
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((word) => word.length >= 3 && !STOP_WORDS.has(word)),
    ),
  ];

  if (terms.length > 0) {
    return terms.slice(0, 8);
  }

  const fallback = question.trim().toLowerCase();
  return fallback ? [fallback.slice(0, 80)] : [];
}

function formatGraphContext(records) {
  return records.map((record, index) => {
    const lines = [
      `[G${index + 1}] ${record.name} (${record.type})`,
      `Source: ${record.documentTitle || record.sourceFile || "Unknown document"}`,
    ];

    if (record.supportingText) {
      lines.push(`Supporting text: ${record.supportingText}`);
    }

    if (record.relationships.length > 0) {
      lines.push(
        "Relationships:",
        ...record.relationships.map(
          (rel) =>
            `- ${rel.type}: ${rel.otherName} (${rel.otherType})${
              rel.supportingText ? ` — "${rel.supportingText}"` : ""
            }`,
        ),
      );
    }

    return lines.join("\n");
  });
}

export async function retrieveGraphContext(question) {
  if (!process.env.NEO4J_URI) {
    return { records: [], contextText: "", sources: [] };
  }

  const terms = getSearchTerms(question);
  if (terms.length === 0) {
    return { records: [], contextText: "", sources: [] };
  }

  const driver = connectNeo4j();
  const session = openSession(driver);

  try {
    const result = await session.run(
      `
      UNWIND $terms AS term
      MATCH (e:Entity)
      WHERE toLower(e.name) CONTAINS toLower(term)
         OR toLower(coalesce(e.supportingText, "")) CONTAINS toLower(term)
      WITH DISTINCT e
      LIMIT $entityLimit
      OPTIONAL MATCH (e)-[rel]-(other:Entity)
      WITH e, collect(DISTINCT {
        type: type(rel),
        otherName: other.name,
        otherType: other.type,
        supportingText: coalesce(rel.supportingText, "")
      })[0..$relationshipLimit] AS relationships
      RETURN e.id AS id,
             e.name AS name,
             e.type AS type,
             e.sourceFile AS sourceFile,
             e.documentTitle AS documentTitle,
             e.supportingText AS supportingText,
             relationships
      ORDER BY size(relationships) DESC, e.name
      `,
      {
        terms,
        entityLimit: neo4j.int(ENTITY_LIMIT),
        relationshipLimit: neo4j.int(RELATIONSHIP_LIMIT),
      },
    );

    const records = result.records.map((record) => ({
      id: record.get("id"),
      name: record.get("name"),
      type: record.get("type"),
      sourceFile: record.get("sourceFile"),
      documentTitle: record.get("documentTitle"),
      supportingText: record.get("supportingText") || "",
      relationships: (record.get("relationships") || []).filter(
        (rel) => rel?.otherName,
      ),
    }));

    const contextText = records.length
      ? formatGraphContext(records).join("\n\n")
      : "No matching entities were found in the knowledge graph.";

    const sources = records.map((record) => ({
      id: `graph-${record.id}`,
      title: record.documentTitle || record.name,
    }));

    return { records, contextText, sources };
  } finally {
    await session.close();
  }
}
