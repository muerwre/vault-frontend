import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Shelf books: `document` joins the `node.type` enum, appended so no row moves. */
export class AddDocumentNodeType1795500000000 implements MigrationInterface {
  name = 'AddDocumentNodeType1795500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`node\`
        MODIFY \`type\` enum('image','audio','video','text','webm','boris','document')
          CHARACTER SET utf8mb3 COLLATE utf8mb3_unicode_ci NOT NULL
    `);
  }

  /** Refuses while shelf books exist: narrowing the enum would destroy them. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count }] = await queryRunner.query(
      `SELECT COUNT(*) AS count FROM \`node\` WHERE \`type\` = 'document'`,
    );

    if (Number(count) > 0) {
      throw new Error(
        `${count} document nodes exist; remove them before reverting`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE \`node\`
        MODIFY \`type\` enum('image','audio','video','text','webm','boris')
          CHARACTER SET utf8mb3 COLLATE utf8mb3_unicode_ci NOT NULL
    `);
  }
}
