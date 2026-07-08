# HOA Chatbot

Ask questions about HOA governing documents. React frontend, OpenAI answers, and Pinecone document search.

## Local development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and add your API keys.

3. Put PDFs in `docs/` and load into Pinecone:

   ```bash
   npm run load-docs
   ```

4. Run the backend and frontend (two terminals, or one command):

   ```bash
   npm run dev:all
   ```

   Or in two terminals:

   ```bash
   npm run server
   ```

   ```bash
   npm run dev
   ```

5. Open http://localhost:5173/

## Deploy to Vercel

1. Push this repo to GitHub (see below).

2. Import the repo at [vercel.com/new](https://vercel.com/new).

3. Add these environment variables in the Vercel project settings:

   - `OPENAI_API_KEY`
   - `OPENAI_CHAT_MODEL` (optional, default `gpt-4o-mini`)
   - `OPENAI_EMBEDDING_MODEL` (optional, default `text-embedding-3-small`)
   - `PINECONE_API_KEY`
   - `PINECONE_INDEX`
   - `PINECONE_NAMESPACE` (use `hoa-docs`)
   - `PINECONE_TOP_K` (optional)
   - `PINECONE_MIN_SCORE` (optional)

4. Deploy. Vercel builds the Vite app and runs `/api/chat` as a serverless function.

Documents are served from Pinecone; you do not need to upload PDFs to Vercel.

## Push to GitHub

```bash
git init
git add .
git commit -m "Initial HOA chatbot"
```

Create a new empty repo on GitHub, then:

```bash
git remote add origin https://github.com/YOUR_USERNAME/hoa-chatbot.git
git branch -M main
git push -u origin main
```

Replace `YOUR_USERNAME` and repo name with yours.
