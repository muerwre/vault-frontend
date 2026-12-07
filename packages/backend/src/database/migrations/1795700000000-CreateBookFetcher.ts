import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Settings of the catalogs the shelf searches. */
export class CreateBookFetcher1795700000000 implements MigrationInterface {
  name = 'CreateBookFetcher1795700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
CREATE TABLE IF NOT EXISTS \`book_fetcher\` (
  \`id\` int(10) unsigned NOT NULL AUTO_INCREMENT,
  \`type\` varchar(32) NOT NULL,
  \`enabled\` tinyint(1) NOT NULL DEFAULT 0,
  \`addresses\` text DEFAULT NULL,
  \`last_working_address\` varchar(255) DEFAULT NULL,
  \`proxy_url\` varchar(512) NOT NULL DEFAULT '',
  \`credential\` varchar(512) DEFAULT NULL,
  \`settings\` text DEFAULT NULL,
  \`updated_at\` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_book_fetcher_type\` (\`type\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `book_fetcher`');
  }
}
