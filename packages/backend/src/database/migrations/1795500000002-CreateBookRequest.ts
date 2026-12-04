import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Users' requests to download a book onto the shelf. */
export class CreateBookRequest1795500000002 implements MigrationInterface {
  name = 'CreateBookRequest1795500000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
CREATE TABLE \`book_request\` (
  \`id\` int(10) unsigned NOT NULL AUTO_INCREMENT,
  \`user_id\` int(11) NOT NULL,
  \`query\` varchar(255) NOT NULL,
  \`status\` varchar(16) NOT NULL,
  \`fetcher\` varchar(32) NOT NULL,
  \`release\` text NOT NULL,
  \`error\` text DEFAULT NULL,
  \`node_id\` int(11) DEFAULT NULL,
  \`started_at\` timestamp NULL DEFAULT NULL,
  \`created_at\` timestamp NOT NULL DEFAULT current_timestamp(),
  \`updated_at\` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (\`id\`),
  KEY \`idx_book_request_status\` (\`status\`,\`id\`),
  KEY \`idx_book_request_user\` (\`user_id\`,\`status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `book_request`');
  }
}
