import dotenv from "dotenv";
import neo4j from "neo4j-driver";
import { getNeo4jDatabase } from "./lib/server/neo4j.js";

dotenv.config();

const uri = process.env.NEO4J_URI;
const username = process.env.NEO4J_USERNAME;
const password = process.env.NEO4J_PASSWORD;

const database = getNeo4jDatabase();

console.log("URI:", uri);
console.log("Username:", username);
console.log("Password length:", password ? password.length : 0);
console.log("Database:", database || "(default)");

let driver;
let session;

try {
  if (!uri || !username || !password) {
    throw new Error(
      "Missing required Neo4j environment variables. Set NEO4J_URI, NEO4J_USERNAME, and NEO4J_PASSWORD in .env",
    );
  }

  driver = neo4j.driver(uri, neo4j.auth.basic(username, password));
  session = database ? driver.session({ database }) : driver.session();

  await session.run("RETURN 1 AS test");

  console.log("✅ Neo4j connection successful.");
} catch (error) {
  console.error("Error name:", error?.name);
  console.error("Error code:", error?.code);
  console.error("Error message:", error?.message);
  console.error("Stack trace:", error?.stack);
  process.exitCode = 1;
} finally {
  if (session) {
    await session.close();
  }
  if (driver) {
    await driver.close();
  }
}
