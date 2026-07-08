import OpenAI from "openai";

const DEFAULT_CHAT_MODEL = "gpt-4o-mini";
const MAX_CHUNK_CHARS = 3000;

let openaiClient;

function getOpenAI() {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }
  if (!openaiClient) {
    openaiClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return openaiClient;
}

function chunkText(text, size = MAX_CHUNK_CHARS) {
  const chunks = text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) || [];
  return chunks.map((chunk) => chunk.trim()).filter(Boolean);
}

function normalizeId(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
}

function normalizeRelationshipType(value) {
  const cleaned = String(value || "RELATED_TO")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
    .replace(/^_+|_+$/g, "");

  return cleaned || "RELATED_TO";
}

function normalizeExtraction(raw, documentTitle, sourceFile) {
  const entities = Array.isArray(raw?.entities) ? raw.entities : [];
  const relationships = Array.isArray(raw?.relationships) ? raw.relationships : [];

  const normalizedEntities = entities
    .map((entity) => {
      const name = String(entity?.name || "").trim();
      const type = String(entity?.type || "").trim() || "Unspecified";
      const supportingText = String(
        entity?.supportingText || entity?.supporting_text || "",
      ).trim();
      const id = normalizeId(entity?.id || `${type}_${name}`);

      if (!id || !name) return null;

      return {
        id,
        name,
        type,
        sourceFile,
        documentTitle,
        supportingText,
      };
    })
    .filter(Boolean);

  const entityIds = new Set(normalizedEntities.map((entity) => entity.id));
  const entityNames = new Map(
    normalizedEntities.map((entity) => [normalizeId(entity.name), entity.id]),
  );

  const normalizedRelationships = relationships
    .map((relationship) => {
      const fromRef = normalizeId(relationship?.from);
      const toRef = normalizeId(relationship?.to);
      const from = entityIds.has(fromRef)
        ? fromRef
        : entityNames.get(fromRef) || fromRef;
      const to = entityIds.has(toRef) ? toRef : entityNames.get(toRef) || toRef;
      const type = normalizeRelationshipType(relationship?.type);
      const supportingText = String(
        relationship?.supportingText || relationship?.supporting_text || "",
      ).trim();

      if (!from || !to || !entityIds.has(from) || !entityIds.has(to)) {
        return null;
      }

      return {
        from,
        to,
        type,
        sourceFile,
        documentTitle,
        supportingText,
      };
    })
    .filter(Boolean);

  return {
    entities: normalizedEntities,
    relationships: normalizedRelationships,
  };
}

export async function extractGraphFromText(text, { documentTitle, sourceFile }) {
  const openai = getOpenAI();
  const model = process.env.OPENAI_CHAT_MODEL || DEFAULT_CHAT_MODEL;

  const response = await openai.chat.completions.create({
    model,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          'Extract a knowledge graph from document text. Return JSON with keys "entities" and "relationships" only. Infer entity name, entity type, relationship type, and a short supporting text quote for each item. Do not use a fixed taxonomy. Each entity should include: name, type, supportingText. Each relationship should include: from, to, type, supportingText. Use entity names in from/to. Only include facts explicitly supported by the text.',
      },
      {
        role: "user",
        content: `Source document title: ${documentTitle}\nSource file: ${sourceFile}\n\nExtract entities and relationships from this text:\n\n${text}`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content || "{}";
  const parsed = JSON.parse(content);
  return normalizeExtraction(parsed, documentTitle, sourceFile);
}

function mergeSupportingText(existing, incoming) {
  if (!incoming) return existing;
  if (!existing) return incoming;
  if (existing.includes(incoming)) return existing;
  return `${existing} ${incoming}`.trim().slice(0, 1000);
}

export async function extractGraphFromDocument(text, { documentTitle, sourceFile }) {
  const chunks = chunkText(text);
  const entitiesById = new Map();
  const relationshipKeys = new Set();
  const relationships = [];

  for (const chunk of chunks) {
    const extraction = await extractGraphFromText(chunk, { documentTitle, sourceFile });

    for (const entity of extraction.entities) {
      const existing = entitiesById.get(entity.id);
      if (!existing) {
        entitiesById.set(entity.id, entity);
        continue;
      }

      entitiesById.set(entity.id, {
        ...existing,
        type: existing.type === "Unspecified" ? entity.type : existing.type,
        supportingText: mergeSupportingText(existing.supportingText, entity.supportingText),
      });
    }

    for (const relationship of extraction.relationships) {
      const key = `${relationship.from}|${relationship.type}|${relationship.to}`;
      if (relationshipKeys.has(key)) continue;
      relationshipKeys.add(key);
      relationships.push(relationship);
    }
  }

  return {
    entities: [...entitiesById.values()],
    relationships,
  };
}

export { normalizeRelationshipType };
