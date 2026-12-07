import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookFetcher } from '../../entities/book-fetcher.entity';
import { UserProfile } from '../../entities/user-profile.entity';

import { ShelfAdminController } from './shelf-admin.controller';
import { ShelfController } from './shelf.controller';
import { ShelfService } from './shelf.service';

/** Book search: catalogs searched and fetched from here, settings kept here. */
@Module({
  imports: [TypeOrmModule.forFeature([BookFetcher, UserProfile])],
  controllers: [ShelfController, ShelfAdminController],
  providers: [ShelfService],
})
export class ShelfModule {}
