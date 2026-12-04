import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { File } from '../../entities/file.entity';
import { Node } from '../../entities/node.entity';
import { BookFetcher, BookRequest } from '../../entities/shelf.entity';
import { User } from '../../entities/user.entity';
import { UploadModule } from '../upload/upload.module';

import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { ShelfAdminController } from './shelf-admin.controller';
import { ShelfBackfillService } from './shelf-backfill.service';
import { ShelfBooksService } from './shelf-books.service';
import { ShelfFetchersService } from './shelf-fetchers.service';
import { ShelfRequestsService } from './shelf-requests.service';
import { ShelfController } from './shelf.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([BookFetcher, BookRequest, Node, File, User]),
    UploadModule,
  ],
  controllers: [ShelfController, ShelfAdminController, DocumentsController],
  providers: [
    ShelfBooksService,
    ShelfFetchersService,
    ShelfRequestsService,
    ShelfBackfillService,
    DocumentsService,
  ],
})
export class ShelfModule {}
