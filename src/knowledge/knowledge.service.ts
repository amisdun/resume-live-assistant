import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { extractText, getDocumentProxy } from 'unpdf';

export const DOCUMENT_KINDS = [
  'resume',
  'job-description',
  'company',
  'project',
  'notes',
  'other',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export interface KnowledgeDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  text: string;
  createdAt: string;
}

const MAX_CHARS = 60_000; // per document, keeps the prompt sane

/** KNOWLEDGE_FILE overrides the location (the desktop app and the smoke test set it). */
function storePath() {
  return process.env.KNOWLEDGE_FILE ?? join(process.cwd(), 'data', 'knowledge.json');
}

const escapeAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Everything the assistant knows about you: the resume plus any extra documents
 * (job description, company notes, project write-ups, ...). Kept in memory and
 * persisted to a JSON file so it survives restarts.
 */
@Injectable()
export class KnowledgeService implements OnModuleInit {
  private readonly logger = new Logger(KnowledgeService.name);
  private readonly store = storePath();
  private docs: KnowledgeDocument[] = [];
  private writes = Promise.resolve();

  async onModuleInit() {
    let raw: string;
    try {
      raw = await readFile(this.store, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; // first run
      throw error;
    }
    // A corrupt file must not be silently replaced by an empty store on the next write.
    this.docs = JSON.parse(raw);
    this.logger.log(`Loaded ${this.docs.length} document(s) from ${this.store}`);
  }

  hasResume() {
    return this.docs.some((d) => d.kind === 'resume');
  }

  list() {
    return this.docs.map(({ text, ...meta }) => ({ ...meta, chars: text.length }));
  }

  /** A person has one resume: setting it replaces the previous one. */
  async setResume(text: string, title = 'Resume') {
    this.docs = this.docs.filter((d) => d.kind !== 'resume');
    return this.add({ kind: 'resume', title, text });
  }

  async add(input: { kind: DocumentKind; title: string; text: string }) {
    const text = input.text.trim().slice(0, MAX_CHARS);
    if (!text) throw new Error('Document is empty');
    const doc: KnowledgeDocument = {
      id: randomUUID(),
      kind: input.kind,
      title: input.title || input.kind,
      text,
      createdAt: new Date().toISOString(),
    };
    this.docs.push(doc);
    await this.persist();
    return { id: doc.id, kind: doc.kind, title: doc.title, chars: text.length };
  }

  async remove(id: string) {
    const before = this.docs.length;
    this.docs = this.docs.filter((d) => d.id !== id);
    if (this.docs.length === before) return false;
    await this.persist();
    return true;
  }

  /** The text that goes into the model prompt. */
  buildContext(): string {
    const resume = this.docs.find((d) => d.kind === 'resume');
    const others = this.docs.filter((d) => d.kind !== 'resume');
    const parts = [`<resume>\n${resume?.text ?? '(none loaded)'}\n</resume>`];
    for (const d of others) {
      parts.push(
        `<document kind="${d.kind}" title="${escapeAttr(d.title)}">\n${d.text}\n</document>`,
      );
    }
    return parts.join('\n\n');
  }

  /** PDF → text; .txt/.md (or text/*) is read as UTF-8; anything else is rejected. */
  async fileToText(file: { originalname: string; buffer: Buffer; mimetype?: string }) {
    const name = file.originalname.toLowerCase();
    if (file.mimetype === 'application/pdf' || name.endsWith('.pdf')) {
      const pdf = await getDocumentProxy(new Uint8Array(file.buffer));
      const { text } = await extractText(pdf, { mergePages: true });
      return text;
    }
    if (file.mimetype?.startsWith('text/') || /\.(txt|md|markdown)$/.test(name)) {
      return file.buffer.toString('utf8');
    }
    throw new UnsupportedFileError(file.originalname);
  }

  /** Writes are serialized and atomic (temp file + rename), so the store is never half-written. */
  private persist() {
    const snapshot = JSON.stringify(this.docs, null, 2);
    const write = this.writes.then(async () => {
      await mkdir(dirname(this.store), { recursive: true });
      const tmp = `${this.store}.tmp`;
      await writeFile(tmp, snapshot);
      await rename(tmp, this.store);
    });
    this.writes = write.catch(() => undefined); // one failed write must not block later ones
    return write;
  }
}

export class UnsupportedFileError extends Error {
  constructor(name: string) {
    super(`Unsupported file type: ${name}. Use PDF, .txt or .md.`);
  }
}
