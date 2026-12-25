import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

export function createStorage(config) {
  const client = new S3Client({
    endpoint: `https://${config.r2AccountId}.r2.cloudflarestorage.com`, region: 'auto',
    forcePathStyle: true, requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: { accessKeyId: config.r2AccessKeyId, secretAccessKey: config.r2SecretAccessKey },
    requestHandler: { connectionTimeout: 5000, requestTimeout: 15_000, throwOnRequestTimeout: true }, maxAttempts: 2
  });
  return {
    uploadImage(buffer, key, contentType) {
      return client.send(new PutObjectCommand({ Bucket: config.r2Bucket, Key: key, Body: buffer, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }));
    },
    deleteObject(key) { return client.send(new DeleteObjectCommand({ Bucket: config.r2Bucket, Key: key })); },
    getPublicUrl(key) { return `${config.r2PublicBaseUrl}/${key.split('/').map(encodeURIComponent).join('/')}`; },
    close() { client.destroy(); }
  };
}
