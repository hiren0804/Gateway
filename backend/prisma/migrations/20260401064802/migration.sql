/*
  Warnings:

  - The values [NONE,API_KEY,BEARER,BASIC,OAUTH2] on the enum `AuthType` will be removed. If these variants are still used in the database, this will fail.
  - The values [REST_API,GRAPHQL,DATABASE,GRPC,WEBSOCKET] on the enum `ConnectionType` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "AuthType_new" AS ENUM ('none', 'api_key', 'bearer', 'basic', 'oauth2');
ALTER TABLE "public"."connections" ALTER COLUMN "authType" DROP DEFAULT;
ALTER TABLE "connections" ALTER COLUMN "authType" TYPE "AuthType_new" USING ("authType"::text::"AuthType_new");
ALTER TYPE "AuthType" RENAME TO "AuthType_old";
ALTER TYPE "AuthType_new" RENAME TO "AuthType";
DROP TYPE "public"."AuthType_old";
ALTER TABLE "connections" ALTER COLUMN "authType" SET DEFAULT 'none';
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "ConnectionType_new" AS ENUM ('rest_api', 'graphql', 'database', 'grpc', 'websocket');
ALTER TABLE "public"."connections" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "connections" ALTER COLUMN "type" TYPE "ConnectionType_new" USING ("type"::text::"ConnectionType_new");
ALTER TYPE "ConnectionType" RENAME TO "ConnectionType_old";
ALTER TYPE "ConnectionType_new" RENAME TO "ConnectionType";
DROP TYPE "public"."ConnectionType_old";
ALTER TABLE "connections" ALTER COLUMN "type" SET DEFAULT 'rest_api';
COMMIT;

-- AlterTable
ALTER TABLE "connections" ALTER COLUMN "type" SET DEFAULT 'rest_api',
ALTER COLUMN "authType" SET DEFAULT 'none';
