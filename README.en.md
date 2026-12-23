[Türkçe](README.md) | [English](README.en.md)

# Second Brain (İkinci Beyin)

An AI-assisted study and research app for social scientists. You upload your sources; the app turns them into a
linked encyclopedia, answers questions with citations, places events on a historical atlas and helps you prepare for exams.

Its first user is a history student. It runs as a PWA on tablet and phone and has been in use since December 2026.
The interface is in Turkish.

![Historical atlas: borders in 1900, institutions and a timeline](docs/ekran/atlas.jpg)

## Why

Chat tools lose context: in every new conversation you explain again who you are, what you study and which source
you are using. Here, memory lives in the app, not in the model.

## What it does

- **Historical atlas:** borders that change by year, events, people and institutions, side-by-side comparison of two years, step-by-step stories.
- **Grounded chat:** tapping a citation opens the relevant page of the document.
- **Encyclopedia:** linked pages for people, events, institutions and concepts, built from uploaded sources.
- **Library and reader:** PDF, PPTX, DOCX, EPUB, images and web pages.
- **Study:** exam mode, spaced repetition, calendar, mind maps.
- **Writing:** a desk for papers and theses, with citations and export.

| Comparing two years | Encyclopedia map |
|---|---|
| ![Borders in 1800 and 1900 side by side](docs/ekran/atlas-karsilastir.jpg) | ![Encyclopedia entries grouped by period](docs/ekran/ansiklopedi.jpg) |

## How it works

Instead of building its own chat engine, the app runs coding agents (Codex and OpenCode) on the server as the engine of the product.

```mermaid
flowchart LR
    P[PWA<br>React] <--> A[API<br>FastAPI]
    A <--> D[(SQLite<br>chats, search, job queue)]
    A <--> V[(Vault<br>Markdown + git)]
    A <--> H{Shared agent<br>interface}
    H <--> C[Codex]
    H <--> O[OpenCode]
```

- **The agent changes, the context stays.** Codex and OpenCode implement the same interface. The backend builds the opening
  context of every session: profile, project, chat history and related notes.
- **The agent never writes to the main vault.** Chat and background agents work on copies. The backend transfers their changes
  and commits them to git; the user sees the diff and can undo it.
- **Agents are isolated.** Chat, background and content jobs run in separate containers with read-only file systems and separate networks.
- **Search works two ways.** Full-text search that normalizes Turkish and Ottoman spellings is combined with local vector search.

## Tech stack

Python 3.12, FastAPI, SQLite (FTS5) · React, TypeScript, Vite, MapLibre GL, PDF.js · Codex, OpenCode · Docker Compose, Caddy

## Repository

| Folder | Contents |
|---|---|
| `backend/` | API, agent adapters, source processing, search (`uv run pytest`) |
| `frontend/` | React PWA (`pnpm test`, `pnpm build`, `pnpm e2e`) |
| `deploy/` | Docker Compose and setup, in Turkish: [KURULUM.md](deploy/KURULUM.md), [YEDEK.md](deploy/YEDEK.md) |
| `vault-sablonu/` | Template for a new user's vault |

This is a cleaned copy of the development repository. Domain names, personal names and server addresses are examples.

## Credits

- Atlas borders: [Cliopatria (Seshat)](https://github.com/Seshat-Global-History-Databank/cliopatria), CC BY 4.0. Base map: Natural Earth.
- Ideas: Andrej Karpathy's LLM Wiki approach and [avenoxbeyin](https://github.com/avenoxai/avenoxbeyin).
