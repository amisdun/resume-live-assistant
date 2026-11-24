# Resume Live Assistant

NestJS app built on [`@nestjs/ai`](https://www.npmjs.com/package/@nestjs/ai). It listens for questions
(live speech or typed), and writes the answer you can say, using **only** your resume and any extra
documents you feed it (job description, company notes, project write-ups...). Small talk and unfinished
sentences are ignored.

## Run

Requires **Node 22.12+** (Electron's installer needs it).

```bash
npm install
cp .env.example .env        # add ANTHROPIC_API_KEY (and DEEPGRAM_API_KEY for the desktop app)
```

**Desktop app (Electron):**

```bash
npm run desktop
```

Opens a compact always-on-top window (untick "Keep on top" to release it). The server runs inside the
app on a random localhost port. Live listening streams audio to Deepgram from the Electron main process,
so the key never reaches the page. Two audio pickers sit under the input bar:

- **Them**: the other person, i.e. the call audio. Only this becomes questions.
  - Windows: "Call audio (system sound)" captures what you hear.
  - macOS: Electron can't capture system audio, so install a virtual device such as
    [BlackHole](https://github.com/ExistentialAudio/BlackHole), send the call's output to it (a
    Multi-Output Device in Audio MIDI Setup lets you keep hearing it) and pick it here. It is picked
    automatically when present.
- **You**: your microphone, on a separate channel. It is never answered; when you start talking after
  they have gone quiet, their question is sent at once instead of waiting for the pause timeout. Set it
  to Off to send only one channel.

If "Them" is a plain microphone, it hears you too and your own questions get answered (the picker's
tooltip says so). macOS asks for microphone permission the first time.

Desktop data is stored in the OS app-data folder (`~/Library/Application Support/resume-live-assistant/knowledge.json`
on macOS), separate from the web version's `data/`.

**Web version:**

```bash
npm run start:dev           # http://localhost:3000
```

Open it in **Chrome or Edge** (the browser's speech recognition is used for listening, microphone only),
load your resume, click **Start listening**. You can also type a question in the box. The server binds to
127.0.0.1 because the API has no auth; set `HOST` to change that deliberately.

`npm run build && npm run smoke` runs an offline end-to-end check with a fake model (no API key needed).

## Feeding it more details

UI: "Add more context" panel. Or HTTP:

```bash
curl -F file=@resume.pdf localhost:3000/knowledge/resume                       # replaces the resume
curl -F kind=job-description -F title="Acme JD" -F file=@jd.pdf localhost:3000/knowledge/documents
curl -F kind=notes -F title="Talking points" -F 'text=I led the settlement rewrite...' localhost:3000/knowledge/documents
curl localhost:3000/knowledge                                                  # what it knows
curl -X DELETE localhost:3000/knowledge/documents/<id>
curl -H 'content-type: application/json' -d '{"question":"Tell me about yourself"}' localhost:3000/assistant/ask
```

Kinds: `job-description | company | project | notes | other`. Files: PDF, .txt, .md (15 MB max).
Everything is stored in `data/knowledge.json` (git-ignored, or `KNOWLEDGE_FILE`) and injected into the
prompt on every question.

## Layout

```
src/
  app.module.ts                 AiModule.forRoot (models, timeout, retries)
  knowledge/                    resume + documents: upload (PDF/txt/md), storage, prompt context
  assistant/
    prompts.ts                  the system prompt - edit to change answer style
    assistant.service.ts        AiService.streamText(...)
    assistant.gateway.ts        WebSocket /ws: question -> streamed answer (or skip)
    assistant.controller.ts     POST /assistant/ask (plain HTTP, for testing)
  server.ts                     startServer(): shared by main.ts (CLI) and the Electron app
electron/
  main.mjs                      window, permissions, IPC; starts the server in-process
  deepgram.mjs                  streaming speech-to-text relay (main process)
  preload.cjs                   the small API the page gets (window.desktop)
public/index.html               UI (audio -> transcript -> question -> answer), web + desktop
public/pcm-worklet.js           audio -> 16 kHz PCM for speech-to-text
scripts/smoke.mjs               offline test with FakeModel (uses a temp store, never data/)
scripts/desktop.mjs             Electron launcher (clears ELECTRON_RUN_AS_NODE set by editors)
experiments/content-protection-demo/   standalone setContentProtection() hello world
```

`npm run demo:content-protection` opens a hello-world window with a button that toggles
`BrowserWindow.setContentProtection()`. Take a screenshot or start a screen share with it on and off to
see what capture tools get. It is separate from the assistant app.

## Notes / next steps

- Switch model or provider in `app.module.ts` (any `@ai-sdk/*` provider works), or set `ANTHROPIC_MODEL`.
- `@nestjs/ai` is v0.0.x, so expect API changes. Requires Node 22+ and Nest 12; the project is ESM.
