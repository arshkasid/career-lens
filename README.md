# Career Lens

Paste a job posting. Career Lens researches the company, pay and culture on the web, compares everything with your resume, and gives you the missing skills, a week-by-week study path, interview prep and resume edits.

It runs on your own machine. The default model is local (Ollama), web search needs no API key, and all data stays in a local SQLite file.

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer and, for the default setup, [Ollama](https://ollama.com).

```bash
npm install
npm run setup                    # downloads the Chromium browser used for web search (once)

ollama pull llama3.1             # the chat model (any Ollama model works)
ollama pull nomic-embed-text     # the embedding model for vector search

npm run dev                      # then open http://localhost:3000
```

Then:

1. Open **Profile** and upload your resume (PDF, DOCX, TXT or Markdown).
2. Open **Settings**, pick a model and press **Test connection**.
3. Go to **Analyse**, paste a job posting or a link, and press **Analyse this job**.

For a faster app after the first try, use `npm run build` and `npm start`.

## What you get

| Section | Contents |
|---|---|
| Overview | Fit score, honest verdict, strengths, risks, red flags |
| Skills | Every requirement marked matched, partial or missing, with the resume line that proves it |
| Company | What it does, size, funding, products, recent news, culture pros and cons |
| Compensation | Low, typical and high pay for the role, level and location, with negotiation tips |
| Study path | Week-by-week plan with goals you can tick off, resources and a project per week |
| Interview | Expected process, technical questions with approach hints, behavioural questions with your own stories |
| Resume | Keywords to add and before/after rewrites of your resume lines |
| Sources | Every web page the report relied on, with numbered citations |

Each report also has a chat panel for follow-up questions, Markdown export, and print to PDF.

## Choosing a model

Settings lets you switch between providers at any time:

| Provider | Key needed | Notes |
|---|---|---|
| Ollama (default) | No | Local and private. Use the largest model your machine runs well |
| OpenAI | Yes | GPT models |
| Anthropic | Yes | Claude models |
| Google Gemini | Yes | Through the OpenAI-compatible endpoint |
| OpenAI-compatible | Optional | LM Studio, vLLM, OpenRouter, Groq and similar |

Model lists are loaded live from the provider. Keys are stored in the local database and shown masked.

Small local models (7B to 8B) work, because every agent uses schema-constrained output with validation and retries. Reports are noticeably better with a larger model.

## How it works

### Agents

An orchestrator runs ten specialist agents and streams their activity to the page while they work:

1. **Job Analyst** extracts the role's requirements from the posting.
2. **Resume Analyst** retrieves the resume passages that back up each requirement.
3. **Company Researcher**, **Culture Researcher** and **Compensation Researcher** each plan searches, read pages and write a sourced brief.
4. **Gap Analyst** scores the fit and ranks the gaps.
5. **Study Coach**, **Interview Coach** and **Resume Coach** write the advice.
6. **Critic** reviews the report and sends weak sections back to their author once.

Agents run in parallel on cloud models and one at a time on Ollama (configurable).

### Web search without keys

Searches run in a real Chromium browser on your machine through Playwright. Google is tried first, with DuckDuckGo as an automatic fallback. Results are cached for three days.

Google sometimes shows a CAPTCHA to automated browsers. When that happens the query falls back to DuckDuckGo. You can also turn on **Show the browser window** in Settings and solve the CAPTCHA yourself, after which Google usually keeps working. Automated querying is against Google's terms of service, so keep this to personal, low-volume use.

Review sites such as Glassdoor and LinkedIn block page readers. For those, the agents use the search result snippets as evidence.

### RAG and vectors

Every page read, every job posting and your resume are split into passages, embedded and stored in SQLite. Agents and the chat retrieve only the passages they need, using hybrid search: cosine similarity through [sqlite-vec](https://github.com/asg017/sqlite-vec) blended with BM25 keyword scoring.

Research is stored per company, so a second posting from the same company reuses it. If no embedding model is available, retrieval falls back to keyword search and everything keeps working.

### MCP

Career Lens works with the Model Context Protocol in both directions.

**As a server.** Other MCP clients can use Career Lens tools: `google_search`, `fetch_page`, `search_research`, `get_resume`, `list_analyses`, `get_report` and `analyze_job`. Settings shows a ready-to-copy configuration for clients such as Claude Desktop. To run it by hand:

```bash
npm run mcp
```

**As a client.** Add external MCP servers in Settings (a command or an HTTP URL). The Resume Analyst and Company Researcher can then call their tools during a run. A GitHub server, for example, lets your repositories count as skill evidence.

## Project layout

```
src/app/                 pages and API routes (Next.js App Router)
src/components/          UI: live agent view, report dashboard, chat, shell
src/lib/agents/          orchestrator, research loop, specialist agents
src/lib/llm/             provider adapters, structured output, embeddings
src/lib/search/          browser search (Google, DuckDuckGo) and page reader
src/lib/rag.ts           chunking, vector store, hybrid retrieval
src/lib/mcp/             MCP client for external servers
src/lib/tools/           tool registry shared with the MCP server
mcp/server.ts            MCP server (stdio)
data/                    your local database and browser profile (not committed)
```

## Configuration

Everything is set in the Settings page. A few environment variables exist for unusual setups:

| Variable | Purpose |
|---|---|
| `CAREER_LENS_DATA_DIR` | Where the database and browser profile live. Default: `./data` |
| `CAREER_LENS_CHROMIUM` | Path to a Chromium or Chrome binary to use instead of the Playwright download |
| `CAREER_LENS_PROXY` | HTTP proxy for the search browser |

## Troubleshooting

- **"Could not reach Ollama"**: start Ollama (`ollama serve`) and check the base URL in Settings.
- **"Ollama does not have the model"**: run `ollama pull <model>`.
- **"The built-in browser could not start"**: run `npm run setup`.
- **Research sections are empty**: both search engines failed. Turn on **Show the browser window**, run again and solve any CAPTCHA.
- **A job link fails**: many job boards block automated readers. Paste the posting text instead.
- **Runs are slow on Ollama**: a full run makes about a dozen model calls. Try a smaller model, or reduce pages read per researcher in Settings.

## Privacy

Your resume, reports and keys are stored only in `data/career-lens.db`. Nothing is sent anywhere except to the model provider you choose and the websites the agents search and read. With Ollama, model calls never leave your machine.

Career Lens is a single-user local app with no login. Do not expose it to the internet.
