import neo4j from "neo4j-driver";
import { normalizeRelationshipType } from "./graphExtract.js";

let driver;

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not configured.`);
  }
  return value;
}

export function connectNeo4j() {
  if (driver) return driver;

  driver = neo4j.driver(
    getRequiredEnv("NEO4J_URI"),
    neo4j.auth.basic(
      getRequiredEnv("NEO4J_USERNAME"),
      getRequiredEnv("NEO4J_PASSWORD"),
    ),
  );

  return driver;
}

export function getNeo4jDatabase() {
  return process.env.NEO4J_DATABASE || undefined;
}

export function openSession(activeDriver = driver) {
  const database = getNeo4jDatabase();
  return database
    ? activeDriver.session({ database })
    : activeDriver.session();
}

export async function closeNeo4j() {
  if (!driver) return;
  await driver.close();
  driver = undefined;
}

export async function verifyNeo4jConnection(activeDriver = driver) {
  const session = openSession(activeDriver);
  try {
    await session.run("RETURN 1 AS ok");
  } finally {
    await session.close();
  }
}

export async function saveDocumentGraph(
  activeDriver,
  { source, title, entities, relationships },
) {
  const session = openSession(activeDriver);

  try {
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MERGE (d:Document {source: $source})
        SET d.title = $title, d.updatedAt = datetime()
        `,
        { source, title },
      );

      for (const entity of entities) {
        await tx.run(
          `
          MERGE (e:Entity {id: $id})
          SET e.name = $name,
              e.type = $type,
              e.sourceFile = $sourceFile,
              e.documentTitle = $documentTitle,
              e.supportingText = $supportingText,
              e.updatedAt = datetime()
          MERGE (e)-[:MENTIONED_IN]->(d:Document {source: $source})
          `,
          {
            id: entity.id,
            name: entity.name,
            type: entity.type,
            sourceFile: entity.sourceFile,
            documentTitle: entity.documentTitle,
            supportingText: entity.supportingText || "",
            source,
          },
        );
      }

      for (const relationship of relationships) {
        const relType = normalizeRelationshipType(relationship.type);

        await tx.run(
          `
          MATCH (from:Entity {id: $fromId})
          MATCH (to:Entity {id: $toId})
          MERGE (from)-[r:${relType}]->(to)
          SET r.sourceFile = $sourceFile,
              r.documentTitle = $documentTitle,
              r.supportingText = $supportingText,
              r.updatedAt = datetime()
          `,
          {
            fromId: relationship.from,
            toId: relationship.to,
            sourceFile: relationship.sourceFile,
            documentTitle: relationship.documentTitle,
            supportingText: relationship.supportingText || "",
          },
        );
      }
    });
  } finally {
    await session.close();
  }
}
