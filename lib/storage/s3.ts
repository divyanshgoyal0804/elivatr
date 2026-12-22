import "server-only";
import { S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, CreateBucketCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getEnv } from "@/lib/env";

const g = globalThis as unknown as { __elivatrS3?: S3Client };

export function getS3(): S3Client {
  if (!g.__elivatrS3) {
    const e = getEnv();
    g.__elivatrS3 = new S3Client({
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      forcePathStyle: e.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY },
    });
  }
  return g.__elivatrS3;
}

export const bucket = () => getEnv().S3_BUCKET;

export async function ensureBucket(): Promise<void> {
  try {
    await getS3().send(new HeadBucketCommand({ Bucket: bucket() }));
  } catch {
    await getS3().send(new CreateBucketCommand({ Bucket: bucket() }));
  }
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  await getS3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType, CacheControl: "private, max-age=0" }));
}

export async function getObject(key: string, range?: string) {
  return getS3().send(new GetObjectCommand({ Bucket: bucket(), Key: key, ...(range ? { Range: range } : {}) }));
}

export async function deleteObject(key: string): Promise<void> {
  await getS3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}
