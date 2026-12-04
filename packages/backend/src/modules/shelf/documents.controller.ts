import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { IDocument, IDocumentPatch } from '@vault/common/types';

import type { User } from '../../entities/user.entity';
import { MembersOnlyGuard, WithUser, WithUserGuard } from '../auth/auth.guards';

import { DocumentsService } from './documents.service';

/** Documents of the shelf and of comments alike, by file id. Members only. */
@Controller('documents')
@UseGuards(MembersOnlyGuard, WithUserGuard)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get(':id')
  async get(
    @Param('id', ParseIntPipe) id: number,
    @WithUser() user: User,
  ): Promise<{ document: IDocument }> {
    return { document: await this.documents.get(id, user) };
  }

  /** Puts the document on the viewer's shelf, privately. */
  @Post(':id/shelf')
  async shelve(
    @Param('id', ParseIntPipe) id: number,
    @WithUser() user: User,
  ): Promise<{ document: IDocument }> {
    return { document: await this.documents.shelve(id, user) };
  }

  @Patch(':id')
  async patch(
    @Param('id', ParseIntPipe) id: number,
    @WithUser() user: User,
    @Body() body: IDocumentPatch,
  ): Promise<{ document: IDocument }> {
    return { document: await this.documents.patch(id, user, body) };
  }
}
