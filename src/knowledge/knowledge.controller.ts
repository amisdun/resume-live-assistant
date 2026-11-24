import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  DOCUMENT_KINDS,
  type DocumentKind,
  KnowledgeService,
  UnsupportedFileError,
} from './knowledge.service.js';

type Upload = { originalname: string; buffer: Buffer; mimetype?: string };

const UPLOAD = FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } });
const EXTRA_KINDS: readonly string[] = DOCUMENT_KINDS.filter((k) => k !== 'resume');

@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  /** What the assistant currently knows (metadata only). */
  @Get()
  list() {
    return { hasResume: this.knowledge.hasResume(), documents: this.knowledge.list() };
  }

  /** Upload a resume (PDF/txt/md as `file`) or send raw `text`. Replaces the current resume. */
  @Post('resume')
  @UseInterceptors(UPLOAD)
  async resume(@UploadedFile() file?: Upload, @Body('text') text?: string) {
    const content = await this.readContent(file, text);
    return this.knowledge.setResume(content, file?.originalname ?? 'Resume');
  }

  /** Feed extra context: job description, company notes, project write-ups, anything. */
  @Post('documents')
  @UseInterceptors(UPLOAD)
  async addDocument(
    @UploadedFile() file?: Upload,
    @Body('text') text?: string,
    @Body('title') title?: string,
    @Body('kind') kind: string = 'notes',
  ) {
    if (!EXTRA_KINDS.includes(kind)) {
      throw new BadRequestException(`kind must be one of: ${EXTRA_KINDS.join(', ')}`);
    }
    const content = await this.readContent(file, text);
    return this.knowledge.add({
      kind: kind as DocumentKind,
      title: title || file?.originalname || kind,
      text: content,
    });
  }

  @Delete('documents/:id')
  async remove(@Param('id') id: string) {
    if (!(await this.knowledge.remove(id))) throw new NotFoundException();
    return { removed: id };
  }

  private async readContent(file?: Upload, text?: string) {
    let content: string | undefined = text;
    if (file) {
      try {
        content = await this.knowledge.fileToText(file);
      } catch (error) {
        if (error instanceof UnsupportedFileError) throw new BadRequestException(error.message);
        throw new BadRequestException(`Could not read ${file.originalname}`);
      }
    }
    if (!content?.trim()) throw new BadRequestException('Send a `file` or `text` with content');
    return content;
  }
}
