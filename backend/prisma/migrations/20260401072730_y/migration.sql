/*
  Warnings:

  - The values [DIRECT,RENAME,STATIC,TEMPLATE,JS_EXPRESSION,DATE_FORMAT,NUMBER_FORMAT] on the enum `TransformType` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "TransformType_new" AS ENUM ('direct', 'rename', 'static', 'template', 'js_expression', 'date_format', 'number_format');
ALTER TABLE "public"."field_mappings" ALTER COLUMN "transform" DROP DEFAULT;
ALTER TABLE "field_mappings" ALTER COLUMN "transform" TYPE "TransformType_new" USING ("transform"::text::"TransformType_new");
ALTER TYPE "TransformType" RENAME TO "TransformType_old";
ALTER TYPE "TransformType_new" RENAME TO "TransformType";
DROP TYPE "public"."TransformType_old";
ALTER TABLE "field_mappings" ALTER COLUMN "transform" SET DEFAULT 'rename';
COMMIT;

-- AlterTable
ALTER TABLE "field_mappings" ALTER COLUMN "transform" SET DEFAULT 'rename';
