-- CreateEnum
CREATE TYPE "ConnectionType" AS ENUM ('REST_API', 'GRAPHQL', 'DATABASE', 'GRPC', 'WEBSOCKET');

-- CreateEnum
CREATE TYPE "AuthType" AS ENUM ('NONE', 'API_KEY', 'BEARER', 'BASIC', 'OAUTH2');

-- CreateEnum
CREATE TYPE "HttpMethod" AS ENUM ('GET', 'POST', 'PUT', 'PATCH', 'DELETE');

-- CreateEnum
CREATE TYPE "TransformType" AS ENUM ('DIRECT', 'RENAME', 'STATIC', 'TEMPLATE', 'JS_EXPRESSION', 'DATE_FORMAT', 'NUMBER_FORMAT');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "connections" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "ConnectionType" NOT NULL DEFAULT 'REST_API',
    "baseUrl" TEXT,
    "authType" "AuthType" NOT NULL DEFAULT 'NONE',
    "authPriority" TEXT,
    "authConfig" TEXT,
    "defaultHeaders" TEXT,
    "dbDriver" TEXT,
    "dbConnectionString" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "color" TEXT,
    "icon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "path" TEXT,
    "dbQuery" TEXT,
    "method" "HttpMethod",
    "dbDriver" TEXT,
    "headers" TEXT,
    "queryParams" TEXT,
    "bodyTemplate" TEXT,
    "responseSchema" TEXT,
    "isMiddleware" BOOLEAN NOT NULL DEFAULT false,
    "connectionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mapping_profiles" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "internalPath" TEXT,
    "description" TEXT,
    "mySourceId" TEXT,
    "externalSourceId" TEXT,
    "responseRootPath" TEXT,
    "myResponseRootPath" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "strictMode" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mapping_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_mappings" (
    "id" TEXT NOT NULL,
    "myField" TEXT NOT NULL,
    "sourceField" TEXT,
    "transform" "TransformType" NOT NULL DEFAULT 'RENAME',
    "transformConfig" TEXT,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "defaultValue" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "profileId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "field_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proxy_logs" (
    "id" TEXT NOT NULL,
    "profileId" TEXT,
    "url" TEXT,
    "method" TEXT,
    "externalStatus" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "endpointId" TEXT,
    "error" TEXT,
    "authDecisions" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proxy_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "endpoints" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "internalPath" TEXT NOT NULL,
    "externalPath" TEXT NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'GET',
    "mode" TEXT NOT NULL DEFAULT 'sync',
    "requestSchema" JSONB,
    "responseSchema" JSONB,
    "targetType" TEXT,
    "databaseQuery" TEXT,
    "strictOutput" BOOLEAN NOT NULL DEFAULT true,
    "noEnvelope" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "async_jobs" (
    "id" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "requestPayload" TEXT,
    "result" TEXT,
    "error" TEXT,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "async_jobs_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "sources" ADD CONSTRAINT "sources_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mapping_profiles" ADD CONSTRAINT "mapping_profiles_mySourceId_fkey" FOREIGN KEY ("mySourceId") REFERENCES "sources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mapping_profiles" ADD CONSTRAINT "mapping_profiles_externalSourceId_fkey" FOREIGN KEY ("externalSourceId") REFERENCES "sources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_mappings" ADD CONSTRAINT "field_mappings_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "mapping_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "endpoints" ADD CONSTRAINT "endpoints_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
