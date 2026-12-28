import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Comment } from '../../entities/comment.entity';
import { File } from '../../entities/file.entity';
import { Like } from '../../entities/like.entity';
import { NodeSocialPublication } from '../../entities/node-extras.entity';
import { Node } from '../../entities/node.entity';
import { Tag } from '../../entities/tag.entity';
import { NodeView } from '../../entities/views.entity';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TagModule } from '../tag/tag.module';
import { UploadModule } from '../upload/upload.module';

import { LabService } from './lab.service';
import { NodeEraseService } from './node-erase.service';
import { NodeTagsService } from './node-tags.service';
import { NodeUpsertService } from './node-upsert.service';
import { NodeController } from './node.controller';
import { NodeService } from './node.service';

@Module({
  imports: [
    UploadModule,
    MediaModule,
    TypeOrmModule.forFeature([
      Node,
      File,
      Like,
      NodeView,
      NodeSocialPublication,
      Tag,
      Comment,
    ]),
    TagModule,
    NotificationsModule,
  ],
  controllers: [NodeController],
  providers: [
    NodeService,
    NodeTagsService,
    NodeUpsertService,
    NodeEraseService,
    LabService,
  ],
  exports: [NodeService, LabService],
})
export class NodeModule {}
