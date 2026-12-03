import { S3Client } from "@aws-sdk/client-s3";
import { env } from "../env";

let client: S3Client | null = null;
let presigningClient: S3Client | null = null;

function createStorageClient(endpoint: string): S3Client {
	return new S3Client({
		endpoint,
		region: env.S3_REGION,
		credentials: {
			accessKeyId: env.S3_ACCESS_KEY_ID,
			secretAccessKey: env.S3_SECRET_ACCESS_KEY,
		},
		forcePathStyle: true,
	});
}

/**
 * S3互換ストレージクライアントの初期化。
 * アプリ起動時に1回だけ呼ばれることを想定。
 */
export function initStorage() {
	if (client) return;

	// env.S3_ENDPOINT はスキームを補完済みの完全なURL（env スキーマ側で正規化）
	client = createStorageClient(env.S3_ENDPOINT);
}

/**
 * 初期化済みの S3Client を取得する。
 * initStorage() を先に呼び出す必要がある。
 */
export function getStorageClient(): S3Client {
	if (!client) {
		throw new Error(
			"Storage client is not initialized. Call initStorage() first."
		);
	}
	return client;
}

/**
 * ブラウザからアクセスする Presigned URL の署名に使うクライアントを取得する。
 */
export function getPresigningStorageClient(): S3Client {
	const endpoint = env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT;
	if (endpoint === env.S3_ENDPOINT) return getStorageClient();
	presigningClient ??= createStorageClient(endpoint);
	return presigningClient;
}
