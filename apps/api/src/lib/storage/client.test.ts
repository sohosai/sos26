import { describe, expect, it, vi } from "vitest";

vi.mock("../env", () => ({
	env: {
		S3_ENDPOINT: "http://object-storage:9000",
		S3_PUBLIC_ENDPOINT: "http://localhost:9000",
		S3_REGION: "jp-north-1",
		S3_ACCESS_KEY_ID: "test-access-key",
		S3_SECRET_ACCESS_KEY: "test-secret-key",
		S3_BUCKET: "test-bucket",
		S3_PRESIGNED_URL_EXPIRES: 3600,
	},
}));

import {
	getPresigningStorageClient,
	getStorageClient,
	initStorage,
} from "./client";
import { generateUploadUrl } from "./presign";

describe("storage clients", () => {
	it("uses the public endpoint only for presigned URL generation", async () => {
		initStorage();

		const internalEndpoint = await getStorageClient().config.endpoint();
		const publicEndpoint = await getPresigningStorageClient().config.endpoint();

		expect(internalEndpoint.hostname).toBe("object-storage");
		expect(publicEndpoint.hostname).toBe("localhost");
	});

	it("generates upload URLs with the browser-reachable hostname", async () => {
		initStorage();

		const uploadUrl = await generateUploadUrl("test.jpg", "image/jpeg", 123);

		expect(new URL(uploadUrl).hostname).toBe("localhost");
	});
});
