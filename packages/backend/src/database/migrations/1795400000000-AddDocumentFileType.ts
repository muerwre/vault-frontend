import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Uploaded documents: `document` joins the `file.type` enum, appended so no row moves. */
export class AddDocumentFileType1795400000000 implements MigrationInterface {
  name = 'AddDocumentFileType1795400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`file\`
        MODIFY \`type\` enum('image','text','audio','video','document')
          CHARACTER SET utf8mb3 COLLATE utf8mb3_unicode_ci NOT NULL
    `);
  }

  /** Refuses while documents exist: narrowing the enum would destroy them. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count }] = await queryRunner.query(
      `SELECT COUNT(*) AS count FROM \`file\` WHERE \`type\` = 'document'`,
    );

    if (Number(count) > 0) {
      throw new Error(
        `${count} document files exist; remove them before reverting`,
      );
    }

    await queryRunner.query(`
      ALTER TABLE \`file\`
        MODIFY \`type\` enum('image','text','audio','video')
          CHARACTER SET utf8mb3 COLLATE utf8mb3_unicode_ci NOT NULL
    `);
  }
}
