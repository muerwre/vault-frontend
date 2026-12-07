import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Names users have renamed away from, kept reserved for them. `username` uses
 * the `user` table's collation so both compare names the same way.
 */
export class CreateUsernameHistory1795800000000 implements MigrationInterface {
  name = 'CreateUsernameHistory1795800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
CREATE TABLE IF NOT EXISTS \`username_history\` (
  \`id\` int(11) NOT NULL AUTO_INCREMENT,
  \`userId\` int(11) NOT NULL,
  \`username\` varchar(255) CHARACTER SET utf8mb3 COLLATE utf8mb3_unicode_ci NOT NULL,
  \`created_at\` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_username_history_username\` (\`username\`),
  KEY \`fk_username_history_user\` (\`userId\`),
  CONSTRAINT \`fk_username_history_user\` FOREIGN KEY (\`userId\`) REFERENCES \`user\` (\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `username_history`');
  }
}
