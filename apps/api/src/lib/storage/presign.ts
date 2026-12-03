import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env";
import { getPresigningStorageClient, getStorageClient } from "./client";

/**
 * Presigned PUT URL を生成する（アップロード用）。
 */
export async function generateUploadUrl(
	key: string,
	mimeType: string,
	size: number
): Promise<string> {
	const client = getPresigningStorageClient();
	const command = new PutObjectCommand({
		Bucket: env.S3_BUCKET,
		Key: key,
		ContentType: mimeType,
		ContentLength: size,
	});
	return getSignedUrl(client, command, {
		expiresIn: env.S3_PRESIGNED_URL_EXPIRES,
	});
}

/**
 * Presigned GET URL を生成する（ダウンロード用、attachment）。
 */
export async function generateDownloadUrl(
	key: string,
	fileName?: string
): Promise<string> {
	const client = getPresigningStorageClient();
	const command = new GetObjectCommand({
		Bucket: env.S3_BUCKET,
		Key: key,
		ResponseContentDisposition: fileName
			? `attachment; filename="${encodeURIComponent(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
			: undefined,
	});
	return getSignedUrl(client, command, {
		expiresIn: env.S3_PRESIGNED_URL_EXPIRES,
	});
}

/**
 * Presigned GET URL を生成する（プレビュー用、inline）。
 */
export async function generatePreviewUrl(
	key: string,
	fileName?: string
): Promise<string> {
	const client = getPresigningStorageClient();
	const command = new GetObjectCommand({
		Bucket: env.S3_BUCKET,
		Key: key,
		ResponseContentDisposition: fileName
			? `inline; filename="${encodeURIComponent(fileName)}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
			: undefined,
	});
	return getSignedUrl(client, command, {
		expiresIn: env.S3_PRESIGNED_URL_EXPIRES,
	});
}

/**
 * S3からオブジェクトを取得する（APIプロキシ用）。
 * @deprecated 302 Redirect 方式に移行予定
 */
export async function getObject(key: string) {
	const client = getStorageClient();
	const command = new GetObjectCommand({
		Bucket: env.S3_BUCKET,
		Key: key,
	});
	return client.send(command);
}

/**
 * S3上のオブジェクトの実サイズ（バイト）を取得する。
 * 存在しない場合やサイズを取得できない場合は null。
 */
export async function getObjectSize(key: string): Promise<number | null> {
	const client = getStorageClient();
	const command = new HeadObjectCommand({
		Bucket: env.S3_BUCKET,
		Key: key,
	});
	try {
		const res = await client.send(command);
		return res.ContentLength ?? null;
	} catch {
		return null;
	}
}

/**
 * S3上にオブジェクトが存在するか確認する。
 */
export async function objectExists(key: string): Promise<boolean> {
	return (await getObjectSize(key)) !== null;
}

/**
 * サーバー側で生成したデータをS3に保存する。
 */
export async function putObject(
	key: string,
	body: Uint8Array,
	contentType: string
): Promise<void> {
	const client = getStorageClient();
	const command = new PutObjectCommand({
		Bucket: env.S3_BUCKET,
		Key: key,
		Body: body,
		ContentType: contentType,
	});
	await client.send(command);
}

/**
 * S3からオブジェクトを削除する。存在しないキーを指定してもエラーにならない。
 */
export async function deleteObject(key: string): Promise<void> {
	const client = getStorageClient();
	const command = new DeleteObjectCommand({
		Bucket: env.S3_BUCKET,
		Key: key,
	});
	await client.send(command);
}
