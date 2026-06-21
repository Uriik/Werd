# WERD - Local LLM IDE with Sequential Multi-Agent Workflow
## Final Specification Document (English) - Implementation Ready

---

## 1. OVERVIEW

**What is WERD?**
A desktop IDE integrated with local LLM (qwen2.5-coder 7B) that automates development workflows through specialized agents (Planner, Developer, Tester, Reviewer, QA) operating in a strict sequential pipeline with intelligent feedback loops to maximize code quality while respecting VRAM constraints (RTX 3060 12GB).

**Primary Objective:**
Enable developers to specify features in natural language while agents automatically implement, test, review, and validate code in a feedback loop that maximizes quality without hallucinations or VRAM exhaustion.

**Key Differentiators:**
- ✅ Sequential (non-parallel) to prevent VRAM thrashing
- ✅ Dynamic RAG via Weaviate for real-time context injection
- ✅ Automatic model selection with on-demand downloading
- ✅ Retry logic (3x) before user fallback
- ✅ Under-demand skills loading (no automatic token waste)
- ✅ Dev↔Tester↔Reviewer↔QA feedback loop (max 3 iterations)

---

## 2. TECHNICAL STACK

### Hardware Requirements
```
GPU: NVIDIA RTX 3060 12GB (minimum)
RAM: 16GB
Storage: SSD 256GB
Context Window: 32k tokens (max per RTX 3060 capacity)
```

### Backend Stack
```
Framework: LangGraph + Python 3.11+ (sequential linear execution)
API: FastAPI (localhost:8000)
LLM Engine: Ollama (localhost:11434, OLLAMA_NUM_PARALLEL=1)
Default Model: qwen2.5-coder:7b (7B parameters)
Alternative Models: CodeLlama 7B, DeepSeek Coder 7B (≤8B max)
Persistence: SQLite (workflows, executions, tests)
Cache Layer: Redis (state cache, session management)
Vector DB: Weaviate (semantic RAG, on-demand skills)
Task Queue: Celery (optional, future scaling)
```

### Frontend Stack
```
Framework: Electron + React 18
Styling: Tailwind CSS + CSS Variables (Material Design 3 / Antigravity)
State Management: Zustand
Real-time: WebSocket (Socket.IO)
Editor: Monaco Editor (VSCode-like)
Terminal: xterm.js (bottom embedded)
Icons: Material Design Icons or Lucide
```

### Infrastructure
```
Container Orchestration: Docker Compose (Redis + Weaviate + Ollama)
Version Control: Git (integrated)
Command Execution: Python subprocess (isolated, timeout)
Async Orchestration: asyncio (linear pipeline enforcement)
```

---

## 3. SEQUENTIAL WORKFLOW ARCHITECTURE

### 3.1 Strict Linear Pipeline (Anti-VRAM Thrashing)

```
USER INPUT (Natural language spec in chat)
    ↓
[PLANNER AGENT] - Task decomposition
    ├─ Extract requirements
    ├─ Identify modules to create
    └─ Return structured plan (JSON)
    ↓
[RAG RETRIEVAL NODE] - Dynamic context injection
    ├─ Search Weaviate for relevant docs/skills
    ├─ Retrieve user-loaded skills if any
    └─ Inject context into state.dynamic_rag_context
    ↓
[DEVELOPER AGENT] - Code implementation
    ├─ Read plan from Planner
    ├─ Inject dynamic RAG context
    ├─ Generate code (multiple files)
    └─ Return code_output
    ↓
╔═══════════════════════════════════════════════════════════════╗
║              DEV ↔ TESTER ↔ REVIEWER ↔ QA FEEDBACK LOOP      ║
║                     (Max 3 iterations)                        ║
╚═══════════════════════════════════════════════════════════════╝
    ↓
[TESTER AGENT] - Unit test generation & execution
    ├─ Generate test cases based on code
    ├─ Execute tests via subprocess (timeout 60s)
    ├─ Collect coverage % and test results
    └─ IF tests_failed == 0 → pass to REVIEWER
       ELSE → summarize failures → return to DEVELOPER
    ↓
[REVIEWER AGENT] - Static code analysis
    ├─ Scan for logical bugs, security issues, pattern violations
    ├─ Generate JSON report with severity levels
    ├─ IF critical_bugs == 0 → pass to QA
       ELSE → summarize findings → return to DEVELOPER
    ↓
[QA AGENT] - Quality gates validation
    ├─ Cross-check Tester results + Reviewer findings
    ├─ Validate: coverage >= 80%, critical_bugs == 0, security OK
    ├─ IF all criteria met → PROCEED TO ORCHESTRATOR
       ELSE → summarize blockers → return to DEVELOPER
    ↓
[ORCHESTRATOR] - Final decision
    ├─ IF iteration < 3 AND (tests_failed > 0 OR critical_bugs > 0)
    │  └─ FEEDBACK to DEVELOPER (error summary only, <200 tokens)
    │     └─ Loop back to DEVELOPER (iteration++)
    ├─ ELSE IF iteration >= 3
    │  └─ STOP workflow, notify user of blockers
    ├─ ELSE
    │  └─ SAVE all files + update memory
    │     └─ WORKFLOW COMPLETE ✓
```

### 3.2 AgentState TypedDict (Token-Efficient)

```python
from typing import TypedDict, Annotated

class AgentState(TypedDict):
    # Workflow identification
    workflow_id: str
    spec: str                      # Original user spec (EN)
    task_type: str                 # "feature", "refactor", "test", "bugfix"
    
    # Execution control (linear only)
    iteration: int                 # Current iteration (0-3)
    max_iterations: int            # Hard limit = 3
    current_node: str              # "planner", "developer", "tester", "reviewer", "qa", "orchestrator"
    
    # Agent outputs
    plan: dict                     # Planner output (JSON)
    code_output: dict              # {filename: code}
    test_output: dict              # {test_filename: code}
    test_results: dict             # {test_name: status, coverage: float}
    review_findings: dict          # {severity: [...findings]}
    qa_report: dict                # Quality gates report
    
    # Dynamic RAG context (anti-hallucination)
    dynamic_rag_context: str       # Injected docs/skills from Weaviate
    loaded_skills: list            # User-loaded skill files (on-demand)
    rag_sources: list              # Provenance of RAG chunks
    
    # Error feedback (concise)
    error_summary: str             # <200 tokens, human-readable
    error_count: int               # Tracks failures per iteration
    
    # Persistence & memory
    compressed_context: str        # CLAUDE.md (static patterns)
    conversation_history: list     # Last 5 messages only (token economy)
    
    # Metadata
    created_at: str
    updated_at: str
    model_used: str                # "qwen2.5-coder", "codellama", "deepseek"
    tokens_used: int               # Track cumulative usage
```

---

## 4. MODEL SELECTION & AUTO-DOWNLOAD

### 4.1 Frontend - Model Selector (Top Bar)

```
┌─────────────────────────────────────────┐
│  WERD [W] | File | Edit | Tools | Help  │
│  ┌──────────────────────────────────┐  │
│  │ Model: [Qwen2.5-Coder ▼]         │  │
│  │ ├─ Qwen2.5-Coder (7B) ✓ Active  │  │
│  │ ├─ CodeLlama (7B)   [Download]  │  │
│  │ ├─ DeepSeek Coder (7B) [Download]│  │
│  │ └─ Others...                    │  │
│  │ ───────────────────────────────  │  │
│  │ 📥 [Download Model]  [Settings]  │  │
│  └──────────────────────────────────┘  │
```

### 4.2 Download Flow (When Model Missing)

**User clicks "Download CodeLlama"**
```
1. Frontend triggers POST /api/models/download
2. Backend spawns subprocess: ollama pull codellama:7b
3. Opens embedded terminal (center-bottom, VSCode style)
4. Streams logs to terminal in real-time
5. On completion → model available in dropdown
6. Auto-switch to new model (user can override)
```

**Implementation:**

```python
# backend/api/endpoints.py
@app.post("/api/models/download")
async def download_model(model_name: str):
    """
    model_name: "codellama:7b", "deepseek-coder:7b", etc
    Returns: WebSocket URL for real-time logs
    """
    import asyncio
    import subprocess
    
    ws_url = f"ws://localhost:8000/ws/download/{model_name}"
    
    async def stream_download():
        proc = subprocess.Popen(
            ["ollama", "pull", model_name],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True
        )
        
        for line in proc.stdout:
            yield line  # Send to WebSocket
    
    return {"ws_url": ws_url, "task": "downloading"}

@app.websocket("/ws/download/{model_name}")
async def ws_download(websocket: WebSocket, model_name: str):
    await websocket.accept()
    
    proc = subprocess.Popen(
        ["ollama", "pull", model_name],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True
    )
    
    try:
        while True:
            line = proc.stdout.readline()
            if not line:
                break
            await websocket.send_json({
                "type": "log",
                "message": line.strip()
            })
        
        await websocket.send_json({
            "type": "complete",
            "message": f"Model {model_name} ready!"
        })
    except Exception as e:
        await websocket.send_json({"type": "error", "message": str(e)})
    finally:
        await websocket.close()
```

**Frontend (React):**

```javascript
// components/ModelSelector.jsx
import { useState } from 'react';

export function ModelSelector() {
  const [activeModel, setActiveModel] = useState('qwen2.5-coder:7b');
  const [downloading, setDownloading] = useState(null);
  const [logs, setLogs] = useState([]);
  
  const downloadModel = async (modelName) => {
    setDownloading(modelName);
    setLogs([]);
    
    const ws = new WebSocket(`ws://localhost:8000/ws/download/${modelName}`);
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      if (data.type === 'log') {
        setLogs(prev => [...prev, data.message]);
      } else if (data.type === 'complete') {
        setDownloading(null);
        setActiveModel(modelName);
      } else if (data.type === 'error') {
        setLogs(prev => [...prev, `❌ Error: ${data.message}`]);
        setDownloading(null);
      }
    };
  };
  
  return (
    <div className="model-selector">
      <select value={activeModel} onChange={(e) => setActiveModel(e.target.value)}>
        <option value="qwen2.5-coder:7b">Qwen2.5-Coder (7B)</option>
        <option value="codellama:7b">CodeLlama (7B)</option>
        <option value="deepseek-coder:7b">DeepSeek Coder (7B)</option>
      </select>
      
      {!downloading ? (
        <button onClick={() => downloadModel('codellama:7b')}>
          📥 Download
        </button>
      ) : (
        <div className="download-progress">
          Downloading {downloading}...
          <div className="terminal-logs">
            {logs.map((log, i) => <div key={i}>{log}</div>)}
          </div>
        </div>
      )}
    </div>
  );
}
```

---

## 5. RETRY LOGIC & FALLBACK (Robustness)

### 5.1 LLM Invocation with 3x Retry

```python
# backend/core/llm_client.py
import anthropic
import time

class OllamaClient:
    def __init__(self, model: str = "qwen2.5-coder:7b", max_retries: int = 3):
        self.model = model
        self.max_retries = max_retries
        self.client = anthropic.Anthropic(
            base_url="http://localhost:11434/v1",
            api_key="ollama"
        )
    
    async def generate(self, prompt: str, max_tokens: int = 2000) -> str:
        """
        Invoke LLM with retry logic.
        If Ollama returns empty/error 3x → notify user to check Ollama
        """
        for attempt in range(1, self.max_retries + 1):
            try:
                response = self.client.messages.create(
                    model=self.model,
                    max_tokens=max_tokens,
                    messages=[
                        {"role": "user", "content": prompt}
                    ]
                )
                
                if response.content and response.content[0].text:
                    return response.content[0].text
                else:
                    # Empty response (possible VRAM issue)
                    raise ValueError("LLM returned empty response")
            
            except Exception as e:
                print(f"[Retry {attempt}/{self.max_retries}] Error: {e}")
                
                if attempt < self.max_retries:
                    # Wait before retry (exponential backoff)
                    wait_time = 2 ** attempt
                    print(f"Retrying in {wait_time}s...")
                    await asyncio.sleep(wait_time)
                else:
                    # Max retries exceeded
                    return f"ERROR: LLM failed after {self.max_retries} attempts. Details: {str(e)}"
        
        return None
```

### 5.2 Error Handling in Orchestrator

```python
# backend/agents/orchestrator_agent.py

async def orchestrator_agent(state: AgentState) -> AgentState:
    """
    Decision logic: CONTINUE (feedback loop) or STOP
    """
    
    # Check for LLM errors
    if "ERROR:" in state.get('error_summary', ''):
        state['status'] = 'failed'
        state['error_summary'] = (
            f"LLM communication failed after 3 retries. "
            f"Check: 1) Ollama running? 2) Model downloaded? "
            f"3) GPU VRAM stable? Restart Ollama and try again."
        )
        return state
    
    # Check iteration limit
    if state['iteration'] >= state['max_iterations']:
        state['status'] = 'max_iterations_reached'
        state['error_summary'] = (
            f"Max iterations ({state['max_iterations']}) reached. "
            f"Last blockers: {list(state['review_findings'].keys())}"
        )
        return state
    
    # Check quality gates
    has_failures = (
        state['test_results'].get('tests_failed', 0) > 0 or
        len(state['review_findings'].get('critical', [])) > 0
    )
    
    if has_failures:
        state['iteration'] += 1
        state['error_summary'] = format_error_summary(
            state['test_results'],
            state['review_findings']
        )
        state['next_node'] = 'developer'  # Loop back
        return state
    
    # All checks passed
    state['status'] = 'completed'
    state['next_node'] = 'save'
    return state

def format_error_summary(test_results: dict, review_findings: dict) -> str:
    """
    Create concise <200 token error summary for Developer
    """
    summary = []
    
    if test_results.get('tests_failed', 0) > 0:
        summary.append(
            f"❌ {test_results['tests_failed']} tests failing. "
            f"Fix: {', '.join(test_results.get('failing_test_names', [])[:3])}"
        )
    
    critical = review_findings.get('critical', [])
    if critical:
        summary.append(
            f"🔴 {len(critical)} critical bugs. "
            f"First: {critical[0].get('title', 'Unknown')[:80]}"
        )
    
    return " | ".join(summary[:2])  # Max 2 issues in summary
```

---

## 6. UNDER-DEMAND SKILLS LOADING

### 6.1 Skill Management UI

```
Left Panel → SKILLS Tab

┌─────────────────────┐
│ SKILLS              │
├─────────────────────┤
│ ☑ Python            │
│ ☑ JavaScript        │
│ ☐ Testing           │
│ ☐ DevOps            │
│ ☐ Security          │
│                     │
│ [+ Add Custom Skill]│
│ [↻ Refresh]         │
└─────────────────────┘

When user checks "Testing":
→ Load from /skills/testing.md
→ Store in Weaviate
→ Inject to next workflow
```

### 6.2 Backend - Skill Loader

```python
# backend/core/skill_manager.py
from pathlib import Path
import asyncio

class SkillManager:
    def __init__(self, skills_dir: str = "./skills"):
        self.skills_dir = Path(skills_dir)
        self.loaded_skills = {}
    
    async def load_skill(self, skill_name: str) -> str:
        """
        Load skill from disk into memory (not auto-injected)
        """
        skill_path = self.skills_dir / f"{skill_name}.md"
        
        if not skill_path.exists():
            raise FileNotFoundError(f"Skill {skill_name} not found")
        
        with open(skill_path, 'r') as f:
            content = f.read()
        
        self.loaded_skills[skill_name] = content
        
        # Store in Weaviate for semantic search
        await weaviate_client.add_pattern(
            pattern_name=f"skill_{skill_name}",
            content=content,
            metadata={"type": "skill", "name": skill_name}
        )
        
        return content
    
    def get_loaded_skills(self) -> dict:
        """Return currently loaded skills"""
        return self.loaded_skills
    
    async def unload_skill(self, skill_name: str):
        """Remove skill from memory"""
        if skill_name in self.loaded_skills:
            del self.loaded_skills[skill_name]

@app.post("/api/skills/load")
async def load_skill_endpoint(skill_name: str):
    """API endpoint to load skill on demand"""
    try:
        content = await skill_manager.load_skill(skill_name)
        return {"status": "loaded", "name": skill_name, "size": len(content)}
    except Exception as e:
        return {"status": "error", "message": str(e)}, 400

@app.get("/api/skills/loaded")
async def get_loaded_skills():
    """Get list of currently loaded skills"""
    return {"skills": list(skill_manager.get_loaded_skills().keys())}
```

### 6.3 Skill Injection in Agents (Only if Loaded)

```python
# backend/agents/developer_agent.py

async def developer_agent(state: AgentState) -> AgentState:
    # Build prompt
    prompt = f"""
You are a senior developer implementing features in code.

INSTRUCTIONS (READ FIRST):
1. Implement the task below strictly as specified.
2. Output ONLY code. No explanations.
3. Use the injected context for API signatures and patterns.

SPEC:
{state['spec']}

PLAN:
{json.dumps(state['plan'], indent=2)}

DYNAMIC RAG CONTEXT (from docs/search):
{state['dynamic_rag_context']}
"""
    
    # Append loaded skills ONLY if user loaded them
    if state['loaded_skills']:
        prompt += "\n\nLOADED SKILLS:\n"
        for skill_name in state['loaded_skills']:
            skill_content = skill_manager.get_loaded_skills().get(skill_name, "")
            prompt += f"\n## {skill_name.upper()}\n{skill_content}\n"
    
    # Invoke LLM with retry logic
    code_output = await llm_client.generate(prompt)
    
    state['code_output'] = parse_code_blocks(code_output)
    return state
```

---

## 7. IMPLEMENTATION ROADMAP (5 PHASES)

### PHASE 1: Foundation & Infrastructure Setup (Week 1)
**Goal:** Core backend + Docker infrastructure

**Deliverables:**
- [x] FastAPI server skeleton
- [x] Docker Compose (Redis + Weaviate + Ollama)
- [x] LangGraph sequential pipeline structure
- [x] Basic AgentState TypedDict
- [x] SQLite schema creation
- [x] Ollama client with retry logic (3x)

**Acceptance Criteria:**
- `docker-compose up` starts all services
- `ollama pull qwen2.5-coder:7b` downloads model
- FastAPI server responds on :8000
- SQLite creates workflow table on startup

---

### PHASE 2: Agent Implementation & Core Workflow (Week 2-3)
**Goal:** Planner + Developer agents working end-to-end

**Deliverables:**
- [x] Planner Agent (task decomposition)
- [x] RAG Retrieval Node (Weaviate integration)
- [x] Developer Agent (code generation)
- [x] Orchestrator (basic decision logic)
- [x] LangGraph linear builder
- [x] WebSocket communication (backend → frontend)

**Acceptance Criteria:**
- User enters `/goal create REST API` in UI
- Planner returns structured plan
- Developer generates 3+ files
- Files saved to workspace
- LLM retries 3x on failure (observable in logs)

---

### PHASE 3: Test-Driven Loop Implementation (Week 4)
**Goal:** Tester, Reviewer, QA agents + feedback loop

**Deliverables:**
- [x] Tester Agent (test generation + execution)
- [x] Reviewer Agent (static analysis)
- [x] QA Agent (quality gates)
- [x] Feedback loop: Dev ↔ Tester ↔ Reviewer ↔ QA
- [x] Error summary formatter (<200 tokens)
- [x] Iteration counter + max 3 limit

**Acceptance Criteria:**
- Tester generates 20+ unit tests
- Tests execute via subprocess with timeout
- Reviewer finds simulated bugs
- Dev receives concise error summary
- Loop runs max 3 times
- On success → files saved + CLAUDE.md updated

---

### PHASE 4: Frontend (Model Selection + Download) (Week 5-6)
**Goal:** Electron app + model management UI

**Deliverables:**
- [x] Electron main process
- [x] React layout (VSCode-style)
- [x] Model selector dropdown
- [x] Auto-download UI (embedded terminal)
- [x] File explorer + editor (Monaco)
- [x] Chat interface
- [x] Terminal widget (xterm.js)

**Acceptance Criteria:**
- App launches with `npm start`
- Model selector shows available models
- Clicking "Download CodeLlama" opens terminal + streams logs
- Terminal in bottom-center (VSCode style)
- After download → model selectable
- Switching models works seamlessly

---

### PHASE 5: Polish & Optimization (Week 7)
**Goal:** UI/UX refinement + token economy + Antigravity design

**Deliverables:**
- [x] Antigravity color scheme (Material Design 3)
- [x] Dashboard with LLM health metrics
- [x] Skills loader UI (left panel)
- [x] Token counter + context monitor
- [x] Error handling + user feedback messages
- [x] Performance optimization
- [x] Documentation + user guide

**Acceptance Criteria:**
- UI matches Antigravity design (grays, subtle purple accents)
- Skills tab loads/unloads without injecting unused context
- Health dashboard shows hallucination rate, response time
- Token usage tracked per workflow
- All error messages user-friendly + actionable
- README + setup guide complete

---

## 8. DESIGN SYSTEM (Antigravity / Material Design 3)

### Color Palette
```css
--color-surface-primary: #121212;     /* Dark background */
--color-surface-secondary: #1e1e1e;   /* Raised surface */
--color-surface-tertiary: #262626;    /* Hovered surface */

--color-primary: #b8a89c;             /* Warm gray-brown (accent) */
--color-primary-dim: #8b8076;         /* Darker version */
--color-secondary: #9b8b7d;           /* Secondary warm */

--color-accent: #a89dc9;              /* Purple subtle (details only) */
--color-success: #6eb89c;             /* Teal for success */
--color-warning: #e8c04e;             /* Amber for warning */
--color-error: #d67a7a;               /* Red for critical */
--color-info: #7db8c9;                /* Blue for info */

--color-text-primary: #e0e0e0;        /* Main text */
--color-text-secondary: #9e9e9e;      /* Secondary text */
--color-text-tertiary: #616161;       /* Disabled text */

--color-border: #3a3a3a;              /* Border stroke */
--color-divider: #2a2a2a;             /* Divider line */
```

### Typography
```css
--font-ui: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
--font-mono: "Fira Code", "Consolas", monospace;

--text-xs: 11px / 1.4;
--text-sm: 12px / 1.5;
--text-base: 14px / 1.5;
--text-lg: 16px / 1.6;
--text-xl: 18px / 1.6;

--weight-normal: 400;
--weight-medium: 500;
--weight-semibold: 600;
--weight-bold: 700;
```

### Component Spacing
```css
--space-xs: 4px;
--space-sm: 8px;
--space-base: 12px;
--space-md: 16px;
--space-lg: 24px;
--space-xl: 32px;

--radius-sm: 4px;
--radius-md: 8px;
--radius-lg: 12px;
```

---

## 9. ENGLISH PROMPTS FOR AGENTS

### Planner Agent System Prompt (EN)

```
You are an expert software architect analyzing development tasks.

TASK:
{user_spec}

REQUIREMENTS:
1. Break down the spec into implementation modules
2. Identify dependencies and risks
3. Estimate complexity (1-5 scale)
4. Return ONLY valid JSON (no markdown, no comments)

OUTPUT FORMAT:
{
  "modules": ["module_name", ...],
  "complexity": 3,
  "risks": ["risk_1", "risk_2"],
  "recommended_tests": ["test_pattern_1", ...]
}
```

### Developer Agent System Prompt (EN)

```
You are a senior developer implementing code in a local environment.

CRITICAL RULES:
1. Read the PLAN from Planner
2. Read DYNAMIC_RAG_CONTEXT (injected documentation)
3. Read LOADED_SKILLS (only if user enabled them)
4. DO NOT invent API signatures - use only what's in the context

SPEC:
{spec}

PLAN:
{plan_json}

DYNAMIC CONTEXT (Docs/Examples):
{rag_context}

TASK:
Implement the features above strictly as specified.

OUTPUT:
Return ONLY code blocks. No explanations.
Format each file as: ### FILE: path/to/file.py
```

### Tester Agent System Prompt (EN)

```
You are an expert in writing comprehensive unit tests.

CODE TO TEST:
{code_output}

REQUIREMENTS:
1. Generate tests that cover >80% of code paths
2. Test happy path + edge cases + error conditions
3. Use standard libraries (pytest for Python, Jest for JS)
4. Name tests: test_should_<action>_when_<condition>_then_<result>

OUTPUT:
Return ONLY test code. No explanations.
Format each file as: ### FILE: tests/test_<module>.py
```

---

## 7. UI LAYOUT ARCHITECTURE (VSCode + Copilot Style with Spec-Kit)

### 7.1 Overall Layout Structure

```
┌─────────────────────────────────────────────────────────────────────┐
│ WERD [W]  | File | Edit | Tools | Help  [Model: Qwen2.5-Coder ▼]  │
├──────┬───────────────────────────────┬──────────────┬───────────────┤
│ Left │                               │              │  Right Panel  │
│Panel │  [📁 Explorer | 📋 Spec-Kit]  │   EDITOR     │  💬 Chat      │
│ Tabs │                               │   (Monaco)   │  (Copilot)    │
│      │  Explorer (Auto-Sync):        │              │               │
│      │  ▼ CogniQuest                 │              │  [@agent] ... │
│      │  ├─ .claude/                  │              │               │
│      │  ├─ src/                      │              │  ✓ Spec OK    │
│      │  ├─ tests/                    │              │  ✓ Created 3  │
│      │  └─ package.json              │              │    files      │
│      │                               │              │               │
│      │  [🔄 Refresh] [⋯]             │              │  [Tester]     │
│      │                               │              │  ✓ 45 passed  │
│      │                               │              │               │
│      │  OR (Spec-Kit Tab):           │              │  [Reviewer]   │
│      │  TASK: Create REST API...     │              │  ⚠️  1 issue  │
│      │  Skills: ☑ Java 21            │              │               │
│      │  Rules: • Controller pattern  │              │  [Chat input] │
│      │  [⚡ Run] [🗑️ Clear]           │              │  [🤖|❓] [⏹]   │
├──────┴───────────────────────────────┴──────────────┴───────────────┤
│  TERMINAL (Smart Streaming)              [⊗] [⌛ 2m 34s]           │
│  > [Dev] ✓ MILESTONE: UserController (45 lines)                   │
│  > [Tester] ❌ test_validate FAILED | ✓ Coverage: 82%             │
└─────────────────────────────────────────────────────────────────────┘
```

### 7.2 Left Sidebar - Explorer Tab (Auto-Sync)

```
┌──────────────────────────────┐
│ 📁 Explorer | Spec-Kit       │
├──────────────────────────────┤
│ [🔄 Refresh] [⋯]             │
│                              │
│ ▼ CogniQuest (loaded)        │
│   ├─ .claude/                │
│   │  └─ claude.md            │
│   ├─ src/                    │
│   │  ├─ main/java/           │
│   │  │  ├─ User.java         │
│   │  │  ├─ Order.java [NEW]● │
│   │  │  └─ Service.java [M]  │
│   │  └─ resources/           │
│   ├─ tests/                  │
│   ├─ package.json [M]        │
│   └─ docker-compose.yml      │
│                              │
│ [⊕ New File]  [⊕ Folder]    │
└──────────────────────────────┘

Auto-Sync: Real-time monitoring
[NEW] ● = Created in workflow
[M] = Modified (git indicator)
Refresh: 0.5s debounce
```

### 7.3 Left Sidebar - Spec-Kit Tab

```
┌───────────────────────────────┐
│ 📁 Explorer | 📋 Spec-Kit     │
├───────────────────────────────┤
│                               │
│ ⚙️  TASK DEFINITION           │
│ ┌─────────────────────────┐   │
│ │ Create REST API with    │   │
│ │ Java 21. Need controller│   │
│ │ with CRUD + Service     │   │
│ │ layer + DTOs with val   │   │
│ └─────────────────────────┘   │
│                               │
│ 🎓 SKILLS NEEDED              │
│ ☑ Java 21                     │
│ ☑ Spring Boot 3.x             │
│ ☐ Testing (JUnit5)            │
│ ☐ Docker                      │
│ [+ Load Custom Skill]          │
│                               │
│ 📋 PATTERNS & RULES            │
│ • @RestController pattern     │
│ • Service layer only          │
│ • DTO immutable               │
│ [+ Add Rule] [✕ Remove]       │
│                               │
│ [⚡ Run] [🗑️ Clear]           │
│                               │
│ Saves to:                     │
│ ~/.werd/workflows/{id}.json   │
└───────────────────────────────┘
```

### 7.4 Right Panel - Chat (Copilot Style)

```
┌─────────────────────────────────┐
│ 💬 Chat (Workflow Status) [⋯][⊗] │
├─────────────────────────────────┤
│                                 │
│ [@planner] Analyzing...         │
│ ✓ Parsed requirements           │
│ ✓ Created plan                  │
│                                 │
│ [@dev] Generating code...       │
│ ✓ MILESTONE: UserController     │
│ ✓ MILESTONE: UserService        │
│                                 │
│ [@tester] Running tests...      │
│ ✓ 45 tests created              │
│ ❌ 1 test FAILED: validation   │
│ ✓ Coverage: 82%                 │
│                                 │
│ [@reviewer] Analysis...         │
│ ⚠️  Missing @Validated (L45)   │
│                                 │
│ [@orchestrator] Iteration 2/3   │
│ Sending feedback to dev...      │
│                                 │
│ ────────────────────────────    │
│ [Input text]                    │
│ [🤖 Agent | ❓ Ask] [⏹ Stop]   │
└─────────────────────────────────┘

Color scheme (Antigravity):
@planner: Blue
@dev: Green (#6eb89c)
@tester: Yellow (#e8c04e)
@reviewer: Orange
@qa: Purple (#a89dc9)
@orchestrator: Red (#d67a7a)
```

### 7.5 Bottom - Terminal (Smart Streaming)

```
TERMINAL (Smart Streaming - Milestones Only):
> [Dev] Creating UserController.java
> [Dev] ✓ MILESTONE: 50 lines
> [Dev] ✓ MILESTONE: 100 lines
> [Dev] ✓ File complete: UserController

> [Tester] Running tests...
> [Tester] ✓ MILESTONE: 43/45 passed
> [Tester] ❌ FAILED: test_validate_email
> [Tester] Coverage: 82% ✓

> [Reviewer] Scanning code...
> [Reviewer] ⚠️  Missing @Validated on DTO

[⊗ Clear] [Auto-scroll] [⏱ 2m 34s]

Rules:
✅ SHOW: Milestones, errors with line #, final metrics
❌ HIDE: Every line, debug logs, full stack traces
```

---

## 8. SMART STREAMING (Token Efficiency)

### 8.1 Smart Streaming Algorithm

```python
# Only show significant events, not every character
# Saves ~68% of tokens per workflow

Full streaming: 25,000 tokens (wasteful)
Smart streaming: 8,000 tokens (efficient)

What's streamed:
✓ MILESTONE: File created (every 50 lines)
✓ ERROR: With line number
✓ METRICS: Coverage %, test count
❌ NOT streamed: Every line of code
```

### 8.2 Implementation (Python)

```python
class SmartStreamer:
    async def stream_code_generation(self, code_output: str):
        """Stream milestones only, not every line"""
        for i, line in enumerate(code_output.split('\n')):
            if line.startswith('### FILE:'):
                # File started
                await send_event(f"Creating {filename}")
            elif i % 50 == 0 and i > 0:
                # Milestone every 50 lines
                await send_event(f"✓ MILESTONE: {i} lines")
    
    async def stream_tests(self, results: dict):
        """Only show failed tests + coverage"""
        for test in results['failed']:
            await send_event(f"❌ {test['name']}")
        await send_event(f"✓ Coverage: {results['coverage']}%")
```

---

## 9. CACHE & WORKFLOW PERSISTENCE

### 9.1 Local Cache Structure

```
~/.werd/
├── templates/
│   ├── java-21-spring.json
│   └── python-fastapi.json
├── workflows/
│   ├── workflow_001.json
│   └── workflow_001_outputs/
│       ├── UserController.java
│       └── UserService.java
├── cache/
│   ├── skills/
│   │   └── java-21.md
│   └── models/
│       └── ollama_tags.json
├── config.json
└── .env
```

### 9.2 Spec-Kit Auto-Save

```
Trigger: Every keystroke (debounce 1s)
Saved to: ~/.werd/workflows/{workflow_id}.json
Backup: SQLite + local file (dual persistence)
History: Timestamp + iterations completed
```

---

## 10. AGENT vs ASK MODE

### 10.1 Mode Toggle

```
┌─────────────────────────┐
│ [🤖 Agent] [❓ Ask] [⏹] │
└─────────────────────────┘

Agent: Full access (READ + WRITE)
Ask: Read-only (analysis only)
Same LLM, different prompts
```

### 10.2 System Prompts

```
AGENT: "You can modify files. Make changes as needed."
ASK:   "You can only read files. Provide recommendations only."
```

---

---

## 11.A. EXPLORER AUTO-SYNC - TECHNICAL DEEP DIVE

### 11.A.1 Architecture Overview

**Goal:** File explorer stays synchronized with actual filesystem in real-time

```
Filesystem                Frontend (React)
   ↓                           ↑
File changes ──→ FSWatcher ──→ Backend ──→ WebSocket ──→ Explorer UI
(add/del/mod)    (Python)     (FastAPI)   (live push)    (updates)
```

### 11.A.2 Backend Implementation (Python)

**File System Watcher (watchdog library):**

```python
# backend/core/file_watcher.py
import asyncio
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler
from pathlib import Path
import json

class WorkspaceWatcher(FileSystemEventHandler):
    """Monitor workspace folder for changes and broadcast to frontend"""
    
    def __init__(self, workspace_path: str, websocket_manager):
        self.workspace_path = Path(workspace_path)
        self.ws_manager = websocket_manager
        self.debounce_timer = {}  # Prevent duplicate events
    
    def on_modified(self, event):
        """File modified"""
        if event.is_directory:
            return
        
        file_path = Path(event.src_path)
        relative_path = file_path.relative_to(self.workspace_path)
        
        # Debounce: ignore multiple events within 500ms
        if self._should_ignore(relative_path):
            return
        
        self._debounce(relative_path, 0.5)
        
        # Send update to frontend
        asyncio.run(self._notify_file_change(
            path=str(relative_path),
            event_type="modified",
            size=file_path.stat().st_size,
            timestamp=datetime.now().isoformat()
        ))
    
    def on_created(self, event):
        """New file/folder created"""
        if event.is_directory:
            event_type = "folder_created"
        else:
            event_type = "file_created"
        
        file_path = Path(event.src_path)
        relative_path = file_path.relative_to(self.workspace_path)
        
        asyncio.run(self._notify_file_change(
            path=str(relative_path),
            event_type=event_type,
            timestamp=datetime.now().isoformat()
        ))
    
    def on_deleted(self, event):
        """File/folder deleted"""
        file_path = Path(event.src_path)
        relative_path = file_path.relative_to(self.workspace_path)
        
        asyncio.run(self._notify_file_change(
            path=str(relative_path),
            event_type="deleted",
            timestamp=datetime.now().isoformat()
        ))
    
    def on_moved(self, event):
        """File renamed/moved"""
        src_path = Path(event.src_path)
        dest_path = Path(event.dest_path)
        
        src_relative = src_path.relative_to(self.workspace_path)
        dest_relative = dest_path.relative_to(self.workspace_path)
        
        asyncio.run(self._notify_file_change(
            path=str(src_relative),
            event_type="moved",
            new_path=str(dest_relative),
            timestamp=datetime.now().isoformat()
        ))
    
    def _should_ignore(self, path: Path) -> bool:
        """Ignore files we shouldn't watch"""
        ignore_patterns = ['.git', '__pycache__', 'node_modules', '.DS_Store']
        return any(pattern in path.parts for pattern in ignore_patterns)
    
    def _debounce(self, key: str, delay: float):
        """Debounce rapid events (editors saving multiple times)"""
        if key in self.debounce_timer:
            self.debounce_timer[key].cancel()
        
        timer = asyncio.Timer(delay, lambda: self.debounce_timer.pop(key, None))
        self.debounce_timer[key] = timer
        timer.start()
    
    async def _notify_file_change(self, **kwargs):
        """Broadcast file change to all connected WebSocket clients"""
        message = {
            "type": "file_event",
            "data": kwargs
        }
        await self.ws_manager.broadcast(json.dumps(message))
```

**WebSocket Manager:**

```python
# backend/core/websocket_manager.py
class WebSocketManager:
    """Manage connected clients and broadcast messages"""
    
    def __init__(self):
        self.active_connections: dict[str, WebSocket] = {}
    
    async def connect(self, client_id: str, websocket: WebSocket):
        """Register new WebSocket connection"""
        await websocket.accept()
        self.active_connections[client_id] = websocket
        print(f"[Explorer] Client {client_id} connected")
    
    async def disconnect(self, client_id: str):
        """Remove disconnected client"""
        if client_id in self.active_connections:
            del self.active_connections[client_id]
        print(f"[Explorer] Client {client_id} disconnected")
    
    async def broadcast(self, message: str):
        """Send message to all connected clients"""
        disconnected = []
        
        for client_id, websocket in self.active_connections.items():
            try:
                await websocket.send_text(message)
            except Exception as e:
                print(f"Error sending to {client_id}: {e}")
                disconnected.append(client_id)
        
        # Clean up disconnected clients
        for client_id in disconnected:
            await self.disconnect(client_id)
    
    async def send_personal(self, client_id: str, message: str):
        """Send message to specific client"""
        if client_id in self.active_connections:
            try:
                await self.active_connections[client_id].send_text(message)
            except Exception as e:
                print(f"Error sending personal message: {e}")
                await self.disconnect(client_id)
```

**FastAPI Endpoint:**

```python
# backend/api/endpoints.py
from fastapi import WebSocket
from pathlib import Path

ws_manager = WebSocketManager()
file_watcher = None

@app.websocket("/ws/explorer/{client_id}")
async def websocket_explorer(websocket: WebSocket, client_id: str):
    """
    WebSocket endpoint for file explorer auto-sync
    Maintains connection and broadcasts file changes
    """
    await ws_manager.connect(client_id, websocket)
    
    try:
        # Keep connection alive
        while True:
            data = await websocket.receive_text()
            
            # Client can request refresh
            if data == "refresh":
                # Send current tree
                tree = build_file_tree(workspace_path)
                await websocket.send_json({
                    "type": "tree_refresh",
                    "data": tree
                })
    
    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        await ws_manager.disconnect(client_id)

@app.on_event("startup")
async def start_file_watcher():
    """Start watching workspace folder on app startup"""
    global file_watcher
    
    workspace_path = os.getenv("WORKSPACE_PATH", "./workspace")
    
    watcher = Observer()
    event_handler = WorkspaceWatcher(workspace_path, ws_manager)
    watcher.schedule(event_handler, path=workspace_path, recursive=True)
    watcher.start()
    file_watcher = watcher
    
    print(f"[Explorer] Watching: {workspace_path}")

@app.on_event("shutdown")
async def stop_file_watcher():
    """Stop watching folder on shutdown"""
    if file_watcher:
        file_watcher.stop()
        file_watcher.join()

def build_file_tree(root_path: str, max_depth=10) -> dict:
    """
    Build hierarchical file tree for initial load
    Returns JSON structure for frontend
    """
    def traverse(path: Path, depth=0):
        if depth > max_depth:
            return None
        
        items = []
        
        try:
            for item in sorted(path.iterdir()):
                if item.name.startswith('.') and item.name not in ['.claude', '.github', '.env']:
                    continue
                
                if item.is_dir():
                    items.append({
                        "name": item.name,
                        "type": "folder",
                        "children": traverse(item, depth + 1),
                        "icon": "📁"
                    })
                else:
                    items.append({
                        "name": item.name,
                        "type": "file",
                        "size": item.stat().st_size,
                        "icon": get_file_icon(item.name),
                        "modified": item.stat().st_mtime
                    })
        except PermissionError:
            pass
        
        return items
    
    return {
        "root": root_path,
        "tree": traverse(Path(root_path))
    }

def get_file_icon(filename: str) -> str:
    """Return emoji icon for file type"""
    icons = {
        ".py": "🐍",
        ".java": "☕",
        ".js": "📜",
        ".ts": "📘",
        ".json": "🔧",
        ".md": "📄",
        ".yml": "⚙️",
        ".dockerfile": "🐳"
    }
    
    ext = Path(filename).suffix.lower()
    return icons.get(ext, "📄")
```

### 11.A.3 Frontend Implementation (React)

**Explorer Component with Auto-Sync:**

```javascript
// frontend/components/Explorer.jsx
import { useEffect, useState, useRef } from 'react';
import { useStore } from '../store/appStore';

export function Explorer() {
  const [fileTree, setFileTree] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const wsRef = useRef(null);
  const clientIdRef = useRef(generateClientId());
  
  // Load initial tree
  useEffect(() => {
    fetchInitialTree();
  }, []);
  
  // Connect WebSocket for auto-sync
  useEffect(() => {
    connectWebSocket();
    
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);
  
  async function fetchInitialTree() {
    """Load file tree from server on mount"""
    try {
      const response = await fetch('/api/explorer/tree');
      const data = await response.json();
      setFileTree(data.tree);
      setLoading(false);
    } catch (error) {
      console.error('Failed to load file tree:', error);
      setLoading(false);
    }
  }
  
  function connectWebSocket() {
    """
    Connect to auto-sync WebSocket
    Receives real-time file change events
    """
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/explorer/${clientIdRef.current}`;
    
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    
    ws.onopen = () => {
      console.log('[Explorer] Connected to auto-sync');
      // Send refresh request
      ws.send('refresh');
    };
    
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      
      switch (message.type) {
        case 'file_event':
          handleFileEvent(message.data);
          break;
        
        case 'tree_refresh':
          setFileTree(message.data);
          break;
        
        default:
          console.warn('Unknown message type:', message.type);
      }
    };
    
    ws.onerror = (error) => {
      console.error('[Explorer] WebSocket error:', error);
    };
    
    ws.onclose = () => {
      console.log('[Explorer] Disconnected - reconnecting in 3s');
      setTimeout(connectWebSocket, 3000);
    };
  }
  
  function handleFileEvent(data) {
    """
    Process file change events:
    - file_created: Add to tree
    - file_modified: Update indicator
    - file_deleted: Remove from tree
    - moved: Update path
    """
    const { path, event_type, new_path } = data;
    
    switch (event_type) {
      case 'file_created':
      case 'folder_created':
        addFileToTree(path);
        break;
      
      case 'deleted':
        removeFileFromTree(path);
        break;
      
      case 'modified':
        markFileAsModified(path);
        break;
      
      case 'moved':
        moveFileInTree(path, new_path);
        break;
    }
  }
  
  function addFileToTree(filePath) {
    """Add newly created file to tree (with animation)"""
    setFileTree(prev => {
      const newTree = JSON.parse(JSON.stringify(prev));
      const parts = filePath.split('/');
      
      let current = newTree;
      for (let i = 0; i < parts.length - 1; i++) {
        // Navigate to parent folder
        const folder = current.children?.find(item => item.name === parts[i]);
        if (folder) current = folder;
      }
      
      // Add file
      const fileName = parts[parts.length - 1];
      const newFile = {
        name: fileName,
        type: 'file',
        icon: getFileIcon(fileName),
        isNew: true  // Show [NEW] indicator
      };
      
      if (!current.children) current.children = [];
      current.children.push(newFile);
      
      return newTree;
    });
  }
  
  function removeFileFromTree(filePath) {
    """Remove deleted file from tree"""
    setFileTree(prev => {
      const newTree = JSON.parse(JSON.stringify(prev));
      const parts = filePath.split('/');
      
      let current = newTree;
      for (let i = 0; i < parts.length - 1; i++) {
        const folder = current.children?.find(item => item.name === parts[i]);
        if (folder) current = folder;
      }
      
      if (current.children) {
        current.children = current.children.filter(
          item => item.name !== parts[parts.length - 1]
        );
      }
      
      return newTree;
    });
  }
  
  function markFileAsModified(filePath) {
    """Mark file with [M] indicator"""
    setFileTree(prev => {
      const newTree = JSON.parse(JSON.stringify(prev));
      const file = findFileInTree(newTree, filePath);
      
      if (file) {
        file.isModified = true;
        file.modifiedTime = new Date().toISOString();
        
        // Remove indicator after 3s
        setTimeout(() => {
          setFileTree(t => {
            const f = findFileInTree(t, filePath);
            if (f) f.isModified = false;
            return t;
          });
        }, 3000);
      }
      
      return newTree;
    });
  }
  
  function findFileInTree(tree, filePath) {
    """Helper: find file by path"""
    const parts = filePath.split('/');
    let current = tree;
    
    for (const part of parts) {
      if (current.children) {
        current = current.children.find(item => item.name === part);
        if (!current) return null;
      }
    }
    
    return current;
  }
  
  return (
    <div className="explorer-container">
      <div className="explorer-header">
        <h3>📁 Explorer</h3>
        <div className="explorer-actions">
          <button 
            title="Refresh"
            onClick={() => wsRef.current?.send('refresh')}
          >
            🔄
          </button>
          <button title="Options">⋯</button>
        </div>
      </div>
      
      {loading ? (
        <div>Loading...</div>
      ) : (
        <FileTreeView 
          tree={fileTree}
          onSelect={setSelectedFile}
          selectedFile={selectedFile}
        />
      )}
    </div>
  );
}

function FileTreeView({ tree, onSelect, selectedFile }) {
  """Recursive component to render file tree"""
  return (
    <ul className="file-tree">
      {tree.children?.map((item) => (
        <li key={item.name} className={`tree-item ${item.type}`}>
          {item.type === 'folder' ? (
            <>
              <span className="tree-item-label">
                {item.icon} {item.name}
              </span>
              <FileTreeView tree={item} onSelect={onSelect} />
            </>
          ) : (
            <span 
              className={`tree-item-label ${selectedFile === item.name ? 'selected' : ''}`}
              onClick={() => onSelect(item.name)}
            >
              {item.icon} {item.name}
              {item.isNew && <span className="badge-new">●</span>}
              {item.isModified && <span className="badge-modified">M</span>}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function generateClientId() {
  return `client_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

function getFileIcon(filename) {
  const icons = {
    '.py': '🐍',
    '.java': '☕',
    '.js': '📜',
    '.ts': '📘',
    '.json': '🔧',
    '.md': '📄',
  };
  
  const ext = filename.split('.').pop().toLowerCase();
  return icons[`.${ext}`] || '📄';
}
```

### 11.A.4 Data Flow Diagram

```
┌─────────────────────────────────────────────────────────┐
│ USER ACTION: Create src/User.java                       │
└────────────────┬────────────────────────────────────────┘
                 │
                 ↓
        ┌────────────────┐
        │ Filesystem     │
        │ src/User.java  │
        │ is created     │
        └────────┬───────┘
                 │
                 ↓
    ┌────────────────────────┐
    │ Watchdog (Python)      │
    │ Detects file_created   │
    │ (0.1s latency)         │
    └────────┬───────────────┘
             │
             ↓
    ┌──────────────────────────┐
    │ Debounce check           │
    │ (500ms buffer)           │
    │ ✓ Pass (first event)     │
    └────────┬─────────────────┘
             │
             ↓
    ┌──────────────────────────────┐
    │ WorkspaceWatcher.on_created()│
    │ Normalize path: "src/User.java"
    └────────┬─────────────────────┘
             │
             ↓
    ┌──────────────────────────────┐
    │ ws_manager.broadcast()       │
    │ Send to all WebSocket clients│
    │ Message:                     │
    │ {                            │
    │   "type": "file_event",      │
    │   "data": {                  │
    │     "path": "src/User.java", │
    │     "event_type": "file_created",
    │     "timestamp": "2026-06-20T10:30:00Z"
    │   }                          │
    │ }                            │
    └────────┬─────────────────────┘
             │
             ↓
    ┌──────────────────────────────┐
    │ Frontend WebSocket Listener  │
    │ onmessage (50ms latency)     │
    └────────┬─────────────────────┘
             │
             ↓
    ┌──────────────────────────────┐
    │ handleFileEvent()            │
    │ Call addFileToTree()         │
    └────────┬─────────────────────┘
             │
             ↓
    ┌──────────────────────────────┐
    │ setFileTree() (React state)  │
    │ Immutable update             │
    └────────┬─────────────────────┘
             │
             ↓
    ┌──────────────────────────────┐
    │ Component re-renders         │
    │ FileTreeView updates         │
    │ Shows: 📁 src/               │
    │        ☕ User.java [NEW] ●   │
    └──────────────────────────────┘

Total latency: ~500-600ms (imperceptível)
```

### 11.A.5 Configuration

```python
# .env or config.py
WORKSPACE_PATH=./workspace
WATCH_DEBOUNCE_MS=500
WATCH_IGNORE_PATTERNS=['.git', '__pycache__', 'node_modules', '.DS_Store']
WS_RECONNECT_DELAY=3000
```

---

## 11.B. SPEC-KIT API ENDPOINTS - TECHNICAL IMPLEMENTATION

### 11.B.1 API Endpoints Overview

```
POST   /api/spec-kit/create           # Create new spec-kit
GET    /api/spec-kit/{id}              # Get spec-kit by ID
PUT    /api/spec-kit/{id}              # Update spec-kit
DELETE /api/spec-kit/{id}              # Delete spec-kit
GET    /api/spec-kit                   # List all spec-kits
POST   /api/spec-kit/{id}/execute     # Run workflow from spec-kit
POST   /api/spec-kit/templates        # List templates
GET    /api/spec-kit/templates/{name} # Get template
```

### 11.B.2 Data Models

```python
# backend/models/spec_kit.py
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime

class SpecKitRule(BaseModel):
    """Individual rule/pattern"""
    id: str
    text: str
    created_at: datetime

class SpecKitTemplate(BaseModel):
    """Reusable spec-kit template"""
    id: str
    name: str  # "java-21-spring"
    task: str
    skills: List[str]
    rules: List[SpecKitRule]
    created_at: datetime
    last_used: Optional[datetime]

class SpecKit(BaseModel):
    """Complete spec-kit for a workflow"""
    id: str
    task: str
    skills: List[str]           # ["Java 21", "Spring Boot 3.x"]
    rules: List[SpecKitRule]
    template_id: Optional[str]  # Which template was used
    workflow_id: Optional[str]  # If executed, link to workflow
    created_at: datetime
    updated_at: datetime
    auto_saved: bool            # True if auto-saved

class SpecKitCreate(BaseModel):
    """Request to create new spec-kit"""
    task: str
    skills: List[str] = []
    rules: List[str] = []
    template_id: Optional[str] = None

class SpecKitUpdate(BaseModel):
    """Request to update spec-kit"""
    task: Optional[str] = None
    skills: Optional[List[str]] = None
    rules: Optional[List[str]] = None
```

### 11.B.3 Database Schema (SQLite)

```sql
-- Spec-Kit Templates
CREATE TABLE spec_kit_templates (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,  -- "java-21-spring"
    task TEXT NOT NULL,
    skills JSON NOT NULL,        -- ["Java 21", "Spring Boot"]
    rules JSON NOT NULL,         -- List of rule strings
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_used TIMESTAMP,
    usage_count INTEGER DEFAULT 0
);

-- Spec-Kits (user-created instances)
CREATE TABLE spec_kits (
    id TEXT PRIMARY KEY,
    task TEXT NOT NULL,
    skills JSON NOT NULL,
    rules JSON NOT NULL,
    template_id TEXT REFERENCES spec_kit_templates(id),
    workflow_id TEXT REFERENCES workflows(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    auto_saved BOOLEAN DEFAULT true
);

-- Spec-Kit Rules (for each individual rule)
CREATE TABLE spec_kit_rules (
    id TEXT PRIMARY KEY,
    spec_kit_id TEXT NOT NULL REFERENCES spec_kits(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- File cache for ~/.werd/workflows/
CREATE TABLE spec_kit_file_cache (
    id TEXT PRIMARY KEY,
    spec_kit_id TEXT NOT NULL REFERENCES spec_kits(id),
    file_path TEXT NOT NULL,     -- ~/.werd/workflows/spec_001.json
    content JSON NOT NULL,
    synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### 11.B.4 Endpoint Implementations

**CREATE Spec-Kit:**

```python
# backend/api/spec_kit_routes.py
from fastapi import APIRouter, HTTPException
from datetime import datetime
import uuid
import json
import os
from pathlib import Path

router = APIRouter(prefix="/api/spec-kit", tags=["spec-kit"])

@router.post("/create")
async def create_spec_kit(data: SpecKitCreate) -> SpecKit:
    """
    Create new spec-kit and save to local file + DB
    """
    spec_kit_id = f"spec_{uuid.uuid4().hex[:8]}"
    
    spec_kit = SpecKit(
        id=spec_kit_id,
        task=data.task,
        skills=data.skills,
        rules=[SpecKitRule(id=f"rule_{i}", text=r) for i, r in enumerate(data.rules)],
        template_id=data.template_id,
        created_at=datetime.now(),
        updated_at=datetime.now(),
        auto_saved=True
    )
    
    # Save to SQLite
    db.execute("""
        INSERT INTO spec_kits (id, task, skills, rules, template_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        spec_kit.id,
        spec_kit.task,
        json.dumps(spec_kit.skills),
        json.dumps([r.dict() for r in spec_kit.rules]),
        spec_kit.template_id,
        spec_kit.created_at,
        spec_kit.updated_at
    ))
    
    # Save to local file: ~/.werd/workflows/{id}.json
    workflows_dir = Path.home() / ".werd" / "workflows"
    workflows_dir.mkdir(parents=True, exist_ok=True)
    
    file_path = workflows_dir / f"{spec_kit_id}.json"
    file_path.write_text(json.dumps(spec_kit.dict(), indent=2, default=str))
    
    # Broadcast to all connected clients (spec-kit updated)
    await broadcast_spec_kit_event("created", spec_kit.dict())
    
    return spec_kit

@router.get("/{spec_kit_id}")
async def get_spec_kit(spec_kit_id: str) -> SpecKit:
    """Get spec-kit by ID (from DB or file)"""
    
    # Try database first
    result = db.execute("""
        SELECT id, task, skills, rules, template_id, created_at, updated_at
        FROM spec_kits WHERE id = ?
    """, (spec_kit_id,)).fetchone()
    
    if result:
        return SpecKit(
            id=result[0],
            task=result[1],
            skills=json.loads(result[2]),
            rules=[SpecKitRule(**r) for r in json.loads(result[3])],
            template_id=result[4],
            created_at=result[5],
            updated_at=result[6],
            auto_saved=True
        )
    
    # Fallback to local file
    file_path = Path.home() / ".werd" / "workflows" / f"{spec_kit_id}.json"
    if file_path.exists():
        data = json.loads(file_path.read_text())
        return SpecKit(**data)
    
    raise HTTPException(status_code=404, detail="Spec-kit not found")

@router.put("/{spec_kit_id}")
async def update_spec_kit(spec_kit_id: str, data: SpecKitUpdate) -> SpecKit:
    """Update spec-kit (auto-save triggered by frontend)"""
    
    # Get current spec-kit
    current = await get_spec_kit(spec_kit_id)
    
    # Merge updates
    updated = SpecKit(
        id=current.id,
        task=data.task or current.task,
        skills=data.skills or current.skills,
        rules=[SpecKitRule(id=f"rule_{i}", text=r) 
               for i, r in enumerate(data.rules or [r.text for r in current.rules])],
        template_id=current.template_id,
        created_at=current.created_at,
        updated_at=datetime.now(),
        auto_saved=True
    )
    
    # Update database
    db.execute("""
        UPDATE spec_kits 
        SET task=?, skills=?, rules=?, updated_at=?
        WHERE id=?
    """, (
        updated.task,
        json.dumps(updated.skills),
        json.dumps([r.dict() for r in updated.rules]),
        updated.updated_at,
        spec_kit_id
    ))
    
    # Update local file
    file_path = Path.home() / ".werd" / "workflows" / f"{spec_kit_id}.json"
    file_path.write_text(json.dumps(updated.dict(), indent=2, default=str))
    
    # Broadcast update
    await broadcast_spec_kit_event("updated", updated.dict())
    
    return updated

@router.delete("/{spec_kit_id}")
async def delete_spec_kit(spec_kit_id: str):
    """Delete spec-kit"""
    
    # Delete from DB
    db.execute("DELETE FROM spec_kits WHERE id=?", (spec_kit_id,))
    
    # Delete local file
    file_path = Path.home() / ".werd" / "workflows" / f"{spec_kit_id}.json"
    if file_path.exists():
        file_path.unlink()
    
    await broadcast_spec_kit_event("deleted", {"id": spec_kit_id})
    
    return {"status": "deleted"}

@router.get("")
async def list_spec_kits(limit: int = 20, offset: int = 0) -> dict:
    """List all spec-kits (paginated)"""
    
    results = db.execute("""
        SELECT id, task, created_at, updated_at
        FROM spec_kits
        ORDER BY updated_at DESC
        LIMIT ? OFFSET ?
    """, (limit, offset)).fetchall()
    
    spec_kits = [
        {
            "id": r[0],
            "task": r[1],
            "created_at": r[2],
            "updated_at": r[3]
        }
        for r in results
    ]
    
    total = db.execute("SELECT COUNT(*) FROM spec_kits").fetchone()[0]
    
    return {
        "items": spec_kits,
        "total": total,
        "limit": limit,
        "offset": offset
    }

@router.post("/{spec_kit_id}/execute")
async def execute_spec_kit(spec_kit_id: str) -> dict:
    """
    Execute spec-kit as workflow
    Triggers agent workflow
    """
    
    spec_kit = await get_spec_kit(spec_kit_id)
    
    # Create new workflow from spec-kit
    workflow_id = create_workflow_from_spec_kit(spec_kit)
    
    # Start workflow execution
    await start_workflow(workflow_id)
    
    return {
        "spec_kit_id": spec_kit_id,
        "workflow_id": workflow_id,
        "status": "started"
    }
```

**AUTO-SAVE Endpoint:**

```python
@router.post("/{spec_kit_id}/autosave")
async def autosave_spec_kit(spec_kit_id: str, data: SpecKitUpdate):
    """
    Auto-save endpoint (called every 1s from frontend)
    Debounced and optimized for frequent saves
    """
    
    # Use cached version if just updated
    cache_key = f"spec_kit_save:{spec_kit_id}"
    
    if is_in_cache(cache_key):
        # Skip if saved in last 500ms
        return {"status": "skipped", "reason": "debounced"}
    
    # Update
    updated = await update_spec_kit(spec_kit_id, data)
    
    # Cache this save
    set_cache(cache_key, updated, ttl=0.5)
    
    return {
        "status": "autosaved",
        "spec_kit_id": spec_kit_id,
        "updated_at": updated.updated_at
    }
```

**Templates Endpoints:**

```python
@router.get("/templates")
async def list_templates() -> List[SpecKitTemplate]:
    """Get all spec-kit templates"""
    
    results = db.execute("""
        SELECT id, name, task, skills, rules, created_at, last_used
        FROM spec_kit_templates
        ORDER BY usage_count DESC
    """).fetchall()
    
    return [
        SpecKitTemplate(
            id=r[0],
            name=r[1],
            task=r[2],
            skills=json.loads(r[3]),
            rules=[SpecKitRule(**rule) for rule in json.loads(r[4])],
            created_at=r[5],
            last_used=r[6]
        )
        for r in results
    ]

@router.get("/templates/{template_name}")
async def get_template(template_name: str) -> SpecKitTemplate:
    """Get template by name (e.g., 'java-21-spring')"""
    
    result = db.execute("""
        SELECT id, name, task, skills, rules, created_at
        FROM spec_kit_templates
        WHERE name = ?
    """, (template_name,)).fetchone()
    
    if not result:
        raise HTTPException(status_code=404, detail="Template not found")
    
    # Update last_used
    db.execute("""
        UPDATE spec_kit_templates
        SET last_used = ?, usage_count = usage_count + 1
        WHERE name = ?
    """, (datetime.now(), template_name))
    
    return SpecKitTemplate(
        id=result[0],
        name=result[1],
        task=result[2],
        skills=json.loads(result[3]),
        rules=[SpecKitRule(**rule) for rule in json.loads(result[4])],
        created_at=result[5]
    )
```

### 11.B.5 Frontend Integration

**Auto-save Hook:**

```javascript
// frontend/hooks/useAutoSaveSpecKit.ts
import { useEffect, useRef } from 'react';
import axios from 'axios';

export function useAutoSaveSpecKit(specKitId: string, data: SpecKitData) {
  const debounceTimerRef = useRef(null);
  
  useEffect(() => {
    // Clear previous timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    
    // Set new timer (1 second debounce)
    debounceTimerRef.current = setTimeout(async () => {
      try {
        await axios.post(`/api/spec-kit/${specKitId}/autosave`, data);
      } catch (error) {
        console.error('Auto-save failed:', error);
        // Show user notification
      }
    }, 1000);
    
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [data, specKitId]);
}

// Usage in SpecKitComponent
export function SpecKitComponent({ specKitId }) {
  const [task, setTask] = useState('');
  const [skills, setSkills] = useState([]);
  
  useAutoSaveSpecKit(specKitId, { task, skills });
  
  return (
    <div>
      <textarea 
        value={task}
        onChange={(e) => setTask(e.target.value)}
        placeholder="Task description..."
      />
    </div>
  );
}
```

**Execute Workflow:**

```javascript
async function executeSpecKit(specKitId) {
  try {
    const response = await axios.post(
      `/api/spec-kit/${specKitId}/execute`
    );
    
    const { workflow_id } = response.data;
    
    // Switch to Editor tab
    switchToEditorTab();
    
    // Start watching workflow
    watchWorkflow(workflow_id);
    
    // Clear terminal
    clearTerminal();
  } catch (error) {
    showError(`Failed to execute spec-kit: ${error.message}`);
  }
}
```

### 11.B.6 File System Sync

**Local Cache Structure:**

```
~/.werd/
├── templates/
│   ├── java-21-spring.json
│   ├── python-fastapi.json
│   └── nodejs-express.json
│
├── workflows/
│   ├── spec_abc12345.json     ← Auto-saved spec-kit
│   ├── spec_def67890.json
│   │
│   ├── workflow_001_outputs/  ← Workflow results
│   │   ├── UserController.java
│   │   ├── UserService.java
│   │   └── test_user.java
│   │
│   └── workflow_002_outputs/
│       └── ...
│
├── cache/
│   └── models_metadata.json
│
└── config.json
```

**Sync Strategy:**

```python
# backend/core/spec_kit_sync.py
class SpecKitSyncManager:
    """Keep DB and file system in sync"""
    
    async def sync_from_db_to_files(self):
        """Export all spec-kits to local files"""
        spec_kits = db.execute("SELECT * FROM spec_kits").fetchall()
        
        workflows_dir = Path.home() / ".werd" / "workflows"
        workflows_dir.mkdir(parents=True, exist_ok=True)
        
        for spec_kit in spec_kits:
            file_path = workflows_dir / f"{spec_kit['id']}.json"
            file_path.write_text(json.dumps(spec_kit, indent=2))
    
    async def sync_from_files_to_db(self):
        """Import spec-kits from local files"""
        workflows_dir = Path.home() / ".werd" / "workflows"
        
        for file_path in workflows_dir.glob("spec_*.json"):
            data = json.loads(file_path.read_text())
            
            # Insert or update in DB
            db.execute("""
                INSERT OR REPLACE INTO spec_kits
                (id, task, skills, rules, template_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (data['id'], data['task'], ...))
```

---

```yaml
version: '3.8'

services:
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    command: redis-server --appendonly yes --maxmemory 2gb
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 3

  weaviate:
    image: semitechnologies/weaviate:1.24.1
    ports:
      - "8080:8080"
    environment:
      QUERY_DEFAULTS_LIMIT: 25
      AUTHENTICATION_APIKEY_ENABLED: "false"
      PERSISTENCE_DATA_PATH: "/var/lib/weaviate"
      DEFAULT_VECTORIZER_MODULE: "text2vec-contextionary"
      ENABLE_MODULES: "text2vec-contextionary"
      CONTEXTIONARY_URL: "contextionary:9999"
    volumes:
      - weaviate_data:/var/lib/weaviate
    depends_on:
      - contextionary
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/v1/.well-known/ready"]
      interval: 10s
      timeout: 5s
      retries: 3

  contextionary:
    image: semitechnologies/contextionary:en0.16.0-v1.2.1
    ports:
      - "9999:9999"

  ollama:
    image: ollama/ollama:latest
    ports:
      - "11434:11434"
    environment:
      - OLLAMA_HOST=0.0.0.0:11434
      - OLLAMA_NUM_PARALLEL=1  # CRITICAL: Sequential execution, prevents VRAM thrashing
    volumes:
      - ollama_data:/root/.ollama
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:11434/api/tags"]
      interval: 30s
      timeout: 10s
      retries: 3
    # GPU support (if using NVIDIA)
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]

volumes:
  redis_data:
  weaviate_data:
  ollama_data:
```

---

## 13. TOKEN ECONOMY & CONTEXT MANAGEMENT

### Token Budget (32k total)
```
Available: 32,000 tokens
Reserve (response): 5,000 tokens
Available for context: 27,000 tokens

Per workflow allocation:
  - Spec: 1,000 tokens max
  - Plan: 500 tokens max
  - RAG context: 3,000 tokens max
  - Loaded skills: 2,000 tokens max
  - Conversation history: 1,000 tokens max
  - Code (generated): 15,000 tokens (output)
  - Tests: 5,000 tokens (output)
  
Total input: ~7,500 tokens
Reserve output: ~15,000 tokens
```

### Compression Strategies
```
1. CLAUDE.md (static patterns) - NOT injected per agent
   Only loaded once per session
   
2. Skills - Injected ONLY if user loads them
   Each skill ~1k-2k tokens
   
3. Conversation history - Keep last 5 messages only
   Older → archive to SQLite
   
4. RAG context - Top 3-4 chunks from Weaviate only
   Remove after iteration if resolved
   
5. Error summaries - <200 tokens max
   Include only critical info
```

---

## 14. QUALITY ASSURANCE CHECKLIST

### Code Quality
- [ ] All Python code PEP 8 compliant
- [ ] TypeScript types strict mode
- [ ] All functions documented (docstrings)
- [ ] No hardcoded values (use config)
- [ ] Error handling for all APIs

### Performance
- [ ] LLM response time < 30s (typical)
- [ ] Frontend startup < 3s
- [ ] File operations async
- [ ] Memory leaks tested (valgrind/heap snapshots)
- [ ] No token waste (context tracked)

### Reliability
- [ ] 3x retry logic tested
- [ ] Fallback paths covered
- [ ] Graceful degradation on Ollama down
- [ ] SQLite integrity checks
- [ ] Redis persistence verified

### UX/Design
- [ ] All UI matches Antigravity palette
- [ ] Keyboard shortcuts documented
- [ ] Error messages actionable
- [ ] Loading states visible
- [ ] Mobile-responsive (future)

---

## 15. QUICK START GUIDE

```bash
# 1. Clone repo
git clone <repo> werd
cd werd

# 2. Setup backend
cd backend
python -m venv venv
source venv/bin/activate  # or venv\Scripts\activate on Windows
pip install -r requirements.txt

# 3. Start services
cd ..
docker-compose up -d

# 4. Wait for health checks
sleep 30
ollama pull qwen2.5-coder:7b

# 5. Start backend API
cd backend
python -m uvicorn api.main:app --reload

# 6. Start frontend (new terminal)
cd frontend
npm install
npm start

# 7. Open http://localhost:3000
```

---

## 16. WHAT COMES NEXT (EV2)

- [ ] MCP integration (GitHub, Docker, AWS)
- [ ] Collaborative workflows (multiple users)
- [ ] Voice input/output
- [ ] Mobile companion app
- [ ] Plugin marketplace
- [ ] Benchmarking suite

---

**Version:** 2.0 (Final - English)  
**Date:** June 2026  
**Status:** ✅ Ready for Implementation  
**Model:** Qwen2.5-Coder 7B (primary), CodeLlama/DeepSeek (alternatives)  
**Target:** RTX 3060 12GB VRAM, 32k context window  
