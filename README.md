# WERD - Local LLM IDE

WERD is an advanced, local-first Integrated Development Environment (IDE) powered by a sequential multi-agent workflow. It uses **Ollama** natively for LLM inference (optimized for Windows/GPU) and Docker for vector search and caching, ensuring maximum privacy and performance.

![WERD UI](https://via.placeholder.com/800x450.png?text=WERD+IDE+Screenshot)

## 🚀 Key Features

- **Sequential Agent Pipeline**: Planner → Developer → Tester → Reviewer → QA. Agents run sequentially to prevent VRAM exhaustion on consumer GPUs (e.g., RTX 3060 12GB).
- **Human-In-The-Loop**: The Orchestrator agent pauses execution for your review before modifying any files, ensuring you remain in control (Idempotent side-effects).
- **Obsidian Vault Integration**: Automatically indexes your markdown notes (`HOME.md` index) and makes them available as "Skills" for the agents to use as context via Weaviate RAG.
- **Glassmorphism UI**: Beautiful, dark-mode focused React + Tailwind v4 interface built inside Electron.
- **Integrated Terminal**: Native terminal feel using `xterm.js`.
- **Code Editor**: Powered by `@monaco-editor/react`.

---

## 🛠️ Prerequisites

1. **Node.js** (v18+) & **npm**
2. **Python** (3.11+) & `pip`
3. **Docker Desktop** (Virtualization / WSL2 must be enabled in your BIOS/Windows features)
4. **Ollama** (Installed natively on Windows for direct GPU access)
   - Download model: `ollama run qwen2.5-coder:7b`

---

## ⚙️ Installation & Setup

### 1. Environment Configuration

Copy the example environment file and adjust the paths (especially the Obsidian Vault path):

```bash
cp .env.example .env
```

### 2. Start Infrastructure (Docker)

Ensure Docker Desktop is running, then start Redis and Weaviate:

```bash
docker-compose up -d
```
*(Note: The `t2v-transformers` container runs on CPU to save GPU VRAM for Ollama).*

### 3. Start Backend Services

The backend powers the LangGraph agents, FastAPI, and Socket.IO.

```bash
# Instale as dependências
pip install -r backend/requirements.txt

# Execute a partir da raiz do projeto (onde a pasta backend se encontra)
uvicorn backend.api.main:socket_app --host 0.0.0.0 --port 8000 --reload
```

### 4. Start Frontend Application

The frontend is an Electron app wrapping a Vite + React UI.

```bash
cd frontend
npm install
npm run dev
```

---

## 🧠 Architecture Overview

- **Frontend**: Electron, React 18, Tailwind CSS v4, Zustand, Socket.IO Client.
- **Backend**: FastAPI, LangGraph, SQLite (Checkpointer/Memory), Redis (Caching), Weaviate (Vector DB), Watchdog (File Sync).
- **LLM Engine**: Ollama (REST API), defaulting to `qwen2.5-coder:7b`.

### Feedback Loop
If an agent encounters an error, the pipeline will automatically retry up to 3 times before pausing and asking for Human intervention. No file is written to your workspace until you explicitly approve the orchestrator's request.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl + P` | Open File Search (Coming Soon) |
| `Ctrl + S` | Save active file |
| `Ctrl + B` | Toggle Sidebar |
| `Ctrl + \`` | Toggle Terminal Panel |
| `Ctrl + Enter` | Run Spec-Kit Workflow |

---

## 📄 License
MIT
