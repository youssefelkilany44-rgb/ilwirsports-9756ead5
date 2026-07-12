#!/usr/bin/env node
import { createReadStream, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, basename, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

const STEP_NAME = "S3 dist.tar.gz upload";
const ARCHIVE_PATH = resolve(process.env.DIST_ARCHIVE_PATH || "dist.tar.gz");
const DEFAULT_PART_SIZE_MB = 64;
const DEFAULT_QUEUE_SIZE = 2;
const DEFAULT_MAX_ATTEMPTS = 5;

function numberFromEnv(name, fallback, min) {
  const raw = process.env[name];
  const parsed = raw ? Number(raw) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.floor(parsed));
}

function findBuildOutputDir() {
  const candidates = [process.env.DIST_UPLOAD_SOURCE, "dist", ".output", "build"].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isDirectory());
}

function createArchiveIfNeeded() {
  if (existsSync(ARCHIVE_PATH)) return;

  const outputDir = findBuildOutputDir();
  if (!outputDir) {
    throw new Error(
      "No build output directory found. Set DIST_UPLOAD_SOURCE or run the build first.",
    );
  }

  const sourcePath = resolve(outputDir);
  console.log(`[deploy] Creating ${basename(ARCHIVE_PATH)} from ${outputDir}`);
  const result = spawnSync(
    "tar",
    ["-czf", ARCHIVE_PATH, "-C", dirname(sourcePath), basename(sourcePath)],
    {
      stdio: "inherit",
    },
  );

  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`tar exited with status ${result.status}`);
}

function detectHttpStatus(error) {
  return error?.$metadata?.httpStatusCode || error?.statusCode || error?.status || "unknown";
}

function isUploadPartServiceUnavailable(error) {
  const status = detectHttpStatus(error);
  const text = [error?.name, error?.Code, error?.code, error?.message, error?.cause?.message]
    .filter(Boolean)
    .join(" ");
  return status === 503 || /ServiceUnavailable|UploadPart|SlowDown|temporar/i.test(text);
}

function printDiagnostics({
  bucket,
  key,
  status,
  error,
  partSizeMb,
  queueSize,
  attempt,
  maxAttempts,
}) {
  const requestId = error?.$metadata?.requestId || error?.$metadata?.extendedRequestId || "unknown";
  console.error("::group::Deploy diagnostics — S3 multipart upload");
  console.error(`Failing step: ${STEP_NAME}`);
  console.error(`S3 bucket: ${bucket}`);
  console.error(`S3 key: ${key}`);
  console.error(`HTTP status: ${status}`);
  console.error(`AWS request id: ${requestId}`);
  console.error(`Attempt: ${attempt}/${maxAttempts}`);
  console.error(`Current multipart concurrency: ${queueSize}`);
  console.error(`Current multipart part size: ${partSizeMb} MiB`);
  console.error("Recommended settings when UploadPart returns ServiceUnavailable:");
  console.error("- S3_UPLOAD_MAX_ATTEMPTS=5 to 8");
  console.error("- S3_UPLOAD_QUEUE_SIZE=1 or 2");
  console.error("- S3_UPLOAD_PART_SIZE_MB=64 or 128 to reduce UploadPart calls");
  console.error("- Keep dist.tar.gz uploads in the same AWS region as the bucket");
  console.error(`Raw error: ${error?.name || "Error"}: ${error?.message || String(error)}`);
  console.error("::endgroup::");
}

async function uploadOnce({ client, bucket, key, partSizeBytes, queueSize }) {
  const upload = new Upload({
    client,
    params: {
      Bucket: bucket,
      Key: key,
      Body: createReadStream(ARCHIVE_PATH),
      ContentType: "application/gzip",
    },
    queueSize,
    partSize: partSizeBytes,
    leavePartsOnError: false,
  });

  upload.on("httpUploadProgress", (progress) => {
    if (progress.loaded && progress.total) {
      const pct = Math.round((progress.loaded / progress.total) * 100);
      console.log(`[deploy] ${STEP_NAME}: ${pct}% (${progress.loaded}/${progress.total})`);
    }
  });

  return upload.done();
}

async function main() {
  const bucket = process.env.S3_BUCKET || process.env.AWS_S3_BUCKET;
  if (!bucket) {
    console.log(
      "[deploy] S3 upload skipped: set S3_BUCKET or AWS_S3_BUCKET to enable dist.tar.gz upload.",
    );
    return;
  }

  createArchiveIfNeeded();

  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "us-east-1";
  const key =
    process.env.S3_KEY ||
    process.env.AWS_S3_KEY ||
    `deployments/${process.env.GITHUB_SHA || "local"}/dist.tar.gz`;
  const partSizeMb = numberFromEnv("S3_UPLOAD_PART_SIZE_MB", DEFAULT_PART_SIZE_MB, 5);
  const queueSize = numberFromEnv("S3_UPLOAD_QUEUE_SIZE", DEFAULT_QUEUE_SIZE, 1);
  const maxAttempts = numberFromEnv("S3_UPLOAD_MAX_ATTEMPTS", DEFAULT_MAX_ATTEMPTS, 1);
  const partSizeBytes = partSizeMb * 1024 * 1024;
  const archiveSize = statSync(ARCHIVE_PATH).size;

  const client = new S3Client({
    region,
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    maxAttempts: 1,
  });

  console.log(`[deploy] ${STEP_NAME}`);
  console.log(`[deploy] archive=${ARCHIVE_PATH} size=${archiveSize} bytes`);
  console.log(`[deploy] s3://${bucket}/${key}`);
  console.log(
    `[deploy] multipart concurrency=${queueSize} partSize=${partSizeMb}MiB maxAttempts=${maxAttempts}`,
  );

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await uploadOnce({ client, bucket, key, partSizeBytes, queueSize });
      console.log(`[deploy] ${STEP_NAME} completed: s3://${bucket}/${key}`);
      return;
    } catch (error) {
      const status = detectHttpStatus(error);
      printDiagnostics({ bucket, key, status, error, partSizeMb, queueSize, attempt, maxAttempts });

      if (!isUploadPartServiceUnavailable(error) || attempt === maxAttempts) {
        throw error;
      }

      const backoffMs =
        Math.min(30_000, 1_000 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 500);
      console.error(
        `[deploy] UploadPart returned a transient failure; retrying in ${backoffMs}ms...`,
      );
      await delay(backoffMs);
    }
  }
}

main().catch((error) => {
  console.error(`::error::${STEP_NAME} failed: ${error?.message || String(error)}`);
  process.exit(1);
});
