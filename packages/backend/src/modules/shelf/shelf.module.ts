import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { File } from '../../entities/file.entity';
import { Node } from '../../entities/node.entity';
import { BookRequest } from '../../entities/shelf.entity';
import { User } from '../../entities/user.entity';
import { UploadModule } from '../upload/upload.module';

import { BookFetcherKeyGuard } from './book-fetcher-key.guard';
import { BookFetcherClient } from './book-fetcher.client';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { ShelfAdminController } from './shelf-admin.controller';
import { ShelfBackfillService } from './shelf-backfill.service';
import { ShelfBooksService } from './shelf-books.service';
import { ShelfInternalController } from './shelf-internal.controller';
import { ShelfRequestsService } from './shelf-requests.service';
import { ShelfController } from './shelf.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([BookRequest, Node, File, User]),
    UploadModule,
  ],
  controllers: [
    ShelfController,
    ShelfAdminController,
    DocumentsController,
    ShelfInternalController,
  ],
  providers: [
    ShelfBooksService,
    BookFetcherClient,
    BookFetcherKeyGuard,
    ShelfRequestsService,
    ShelfBackfillService,
    DocumentsService,
  ],
})
export class ShelfModule {}
