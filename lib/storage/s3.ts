import "server-only";
import {
  S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, CreateBucketCommand, DeleteObjectCommand, HeadObjectCommand,
  CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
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

export async function headObject(key: string): Promise<{ size: number; contentType?: string } | null> {
  try {
    const r = await getS3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: r.ContentLength ?? 0, contentType: r.ContentType };
  } catch (e) {
    const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (err.name === "NotFound" || err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404) return null;
    throw e; // transient/unknown storage errors must not be mistaken for "missing"
  }
}

export async function getObjectBuffer(key: string, range?: string): Promise<Buffer> {
  const obj = await getObject(key, range);
  return Buffer.from(await obj.Body!.transformToByteArray());
}

/** Never persist these URLs: they are short-lived credentials. */
export function presignPut(key: string, contentType: string, contentLength: number, expiresIn: number): Promise<string> {
  return getSignedUrl(getS3(), new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: contentLength }), {
    expiresIn,
    // keep Content-Type / Content-Length part of the signature so the browser cannot change them
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

export function presignGet(key: string, expiresIn = 300): Promise<string> {
  return getSignedUrl(getS3(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn });
}

export async function createMultipart(key: string, contentType: string): Promise<string> {
  const r = await getS3().send(new CreateMultipartUploadCommand({ Bucket: bucket(), Key: key, ContentType: contentType }));
  return r.UploadId!;
}

export function presignPart(key: string, uploadId: string, partNumber: number, contentLength: number, expiresIn: number): Promise<string> {
  return getSignedUrl(getS3(), new UploadPartCommand({ Bucket: bucket(), Key: key, UploadId: uploadId, PartNumber: partNumber, ContentLength: contentLength }), {
    expiresIn,
    signableHeaders: new Set(["content-length"]),
  });
}

export async function completeMultipart(key: string, uploadId: string, parts: Array<{ partNumber: number; etag: string }>): Promise<void> {
  await getS3().send(
    new CompleteMultipartUploadCommand({
      Bucket: bucket(), Key: key, UploadId: uploadId,
      MultipartUpload: { Parts: parts.sort((a, b) => a.partNumber - b.partNumber).map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })) },
    }),
  );
}

export const isNoSuchUpload = (e: unknown) => (e as { name?: string })?.name === "NoSuchUpload";

export async function abortMultipart(key: string, uploadId: string): Promise<void> {
  try {
    await getS3().send(new AbortMultipartUploadCommand({ Bucket: bucket(), Key: key, UploadId: uploadId }));
  } catch {
    /* already gone */
  }
}
