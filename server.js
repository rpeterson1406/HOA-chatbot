import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { answerHoaQuestion } from "./lib/server/hoaRag.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

app.post("/api/chat", async (req, res) => {
  try {
    const question = String(req.body.message || req.body.question || "").trim();
    const history = Array.isArray(req.body.history) ? req.body.history : [];

    if (!question) {
      return res.status(400).json({ error: "Message is required" });
    }

    const result = await answerHoaQuestion({ question, history });
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: error?.message || "Chat request failed",
    });
  }
});

app.listen(3001, () => {
  console.log("Server running on http://localhost:3001");
});
