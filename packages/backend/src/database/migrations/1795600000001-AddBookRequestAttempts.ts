import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Download requests failing on the network are retried a few times, later. */
export class AddBookRequestAttempts1795600000001 implements MigrationInterface {
  name = 'AddBookRequestAttempts1795600000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`book_request\`
        ADD \`attempts\` smallint(5) unsigned NOT NULL DEFAULT 0 AFTER \`started_at\`,
        ADD \`next_attempt_at\` timestamp NULL DEFAULT NULL AFTER \`attempts\`
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`book_request\`
        DROP COLUMN \`next_attempt_at\`,
        DROP COLUMN \`attempts\`
    `);
  }
}
