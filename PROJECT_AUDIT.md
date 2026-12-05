# Project Audit — Phase 0

Date: 2026-12-05
Status: **Phase 0 deliverable, awaiting approval.**

Labels used throughout the Phase 0 documents:

- **[V] Verified**: checked during this audit (command output, source file, or a fetched page; the source is named).
- **[A] Assumption**: from prior knowledge or inference, not checked here. Every one is tied to the phase where it gets checked.

---

## 1. Working environment

| Item | Finding | |
|---|---|---|
| Working directory | `C:\Users\C4\Documents\lca-class\Howdy-Face` | [V] |
| Existing files | `master-prompt.txt` (the brief) and `project-repo.txt` (repository URL). No code. | [V] |
| Git | Not a git repository yet. Git 2.51.0 is installed. | [V] |
| Node.js / npm | Node v22.18.0, npm 11.6.2 | [V] |
| GitHub CLI | gh 2.96.0, authenticated (it could read repository metadata) | [V] |
| OS / shell | Windows 10 Enterprise, PowerShell + Git Bash | [V] |

Implication: Node 22 is an LTS line that current Next.js supports **[A, confirm in Phase 2 against Next 16's `engines` field]**.

---

## 2. Project repository: `https://github.com/gitussr/hf`

| Item | Finding | |
|---|---|---|
| Access | Cloned successfully | [V] |
| Contents | **Empty.** No commits, no branches, no default branch. | [V] (`git clone` warning, `gh repo view`) |
| Visibility | **PUBLIC** | [V] |
| License | None | [V] |
| Created | 2026-12-05 | [V] |

Consequences:

1. Nothing to migrate or keep compatible with. The project starts clean.
2. **Because the repository is public**, everything pushed is world-readable, including history. `.gitignore`, `.env.example` and a secret-scanning check must exist **before the first commit** (Phase 2). Any secret pushed by mistake has to be treated as leaked and rotated; rewriting history is not enough.
3. **A license decision is needed** before code is pushed. Without one, the code is "all rights reserved" by default even though it is public. Options are listed in `IMPLEMENTATION_ROADMAP.md` under Open Decisions.
4. Branch protection on `main` can only be set up after the first commit exists (Phase 2).

---

## 3. Reference repository: `https://github.com/RinDig/icm-architect`

### 3.1 Audit summary

| Area | Finding | |
|---|---|---|
| Access | Cloned successfully (`main`, 13 commits) | [V] |
| What it is | An **AI-agent skill** (`SKILL.md` in the Agent Skills format) that organises folders and workspaces for LLM agents ("Interpretable Context Methodology": numbered folders, markdown contracts, catalogs). | [V] README.md, SKILL.md |
| Languages | Markdown (≈86 KB) and four standard-library Python 3 scripts (≈39 KB): `index.py`, `links.py`, `quotes.py`, `viz.py` | [V] |
| Frameworks / dependencies | None. `viz.py` produces an HTML page that loads cytoscape and marked from the jsDelivr CDN. | [V] scripts/viz.py header |
| Application code | **None.** No web, server, WebRTC, auth, or UI code. | [V] |
| Tests / CI / deployment | None | [V] |
| Security implementation | Not applicable (no application). The scripts use only `json`, `os`, `re`, `sys`, `urllib.parse`, `pathlib`, `bisect`. No network calls, no `subprocess`, `eval` or `exec`. | [V] grep of imports |
| License | MIT, © 2026 Jake Van Clief | [V] LICENSE |
| Maintenance | Active. Last commit 2026-10-23, first 2026-07-18, single author. | [V] git log |

### 3.2 Important findings

- The repository has **nothing to do with video calling, WebRTC, Next.js, or web security.** It is a methodology for organising files so AI agents can work in them.
- Its only overlap with this project is a general engineering idea we already follow: each folder has one job, small entry documents, and every step ends in a check.

### 3.3 Classification

| Category | Items |
|---|---|
| **A. Reusable** | None. |
| **B. Useful as reference** | The principles "one folder, one job" and "every step ends at a check". They match the brief's modular structure and its milestone gates. No code or files are taken. |
| **C. Not relevant** | The skill itself, the templates (`assets/templates/*`), the Python scripts, and the ICM folder layout (`01_`, `02_` numbered stages, `CONTEXT.md` per folder). These would clash with Next.js App Router conventions and add structure the app does not need. |

### 3.4 Security / maintenance concerns

- Low risk, but there is no reason to take on the dependency. `viz.py` would load third-party JavaScript from a CDN, which our CSP would not allow anyway.
- Single maintainer, young project (≈5 months).

### 3.5 Decision: **Ignore**

Nothing in it applies to a real-time video application. Copying its structure would add process overhead and conflict with framework conventions. No code is reused, so no attribution is required.

---

## 4. External facts checked during the audit

| Fact | Value | Source |
|---|---|---|
| LiveKit server license / activity | Apache-2.0, 22.5k stars, pushed 2026-12-04, latest release v1.13.11 (2026-10-25) | [V] GitHub API |
| LiveKit Cloud **Build** (free) | $0/mo: 5,000 WebRTC participant-minutes, 100 concurrent connections, 50 GB downstream | [V] livekit.com/pricing |
| LiveKit Cloud **Ship** | from $50/mo: 150,000 minutes, 1,000 concurrent, 250 GB | [V] livekit.com/pricing |
| LiveKit Cloud media retention | User Content (audio/video/text) "deleted after delivery" unless recording/logging is enabled | [V] LiveKit DPA, Schedule 1 |
| LiveKit Cloud telemetry retention | Usage logs, call-detail records, metrics: up to **60 days**. LiveKit acts as **controller** for telemetry. US processing; region pinning only on Scale and Enterprise. | [V] LiveKit DPA |
| LiveKit E2EE | Free on Cloud and self-hosted. Covers audio, video and data channels. **Signaling and API calls are not E2EE.** Built-in provider uses one shared key; per-participant keys or rotation need a custom key provider. LiveKit never stores keys. | [V] docs.livekit.io/transport/encryption |
| LiveKit E2EE browser matrix | Not stated on the docs pages fetched | [V] absence; to be tested in Phase 9 |
| Vercel runtime log retention | Hobby 1 hour, Pro 1 day, Observability Plus 30 days | [V] vercel.com/docs/logs/runtime |
| Vercel log fields | Include request path, **search params**, user agent, host, region | [V] same page |
| Vercel Hobby commercial-use terms | Not found on the pages fetched | **[A]** Hobby is non-commercial per Vercel ToS. Must be confirmed before production. |
| Upstash Redis free tier | 250 MB, 500K commands/month, 10 GB bandwidth, 1 database | [V] upstash.com/pricing/redis |

**Design consequence of the Vercel finding:** Vercel stores query strings (search params) in its logs, so **invitation secrets must never be in the query string.** They go in the URL **fragment** (`#…`), which browsers do not send to the server. See `ARCHITECTURE.md` §5.
