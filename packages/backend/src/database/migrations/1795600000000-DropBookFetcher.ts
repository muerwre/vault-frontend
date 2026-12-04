import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Catalog settings live with the book fetcher now. */
export class DropBookFetcher1795600000000 implements MigrationInterface {
  name = 'DropBookFetcher1795600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS `book_fetcher`');
  }

  /** Nothing to restore: the table held settings the fetcher now owns. */
  public async down(): Promise<void> {
    return Promise.resolve();
  }
}
