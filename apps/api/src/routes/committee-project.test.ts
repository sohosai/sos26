// @ts-nocheck - テストファイルでは res.json() の unknown 型を許容
import type { CommitteeMember, Project, User } from "@prisma/client";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

// モック（インポート前に定義）
vi.mock("../lib/env", () => ({
	env: {
		PORT: 3000,
		CORS_ORIGIN: ["http://localhost:5173"],
		SENDGRID_API_KEY: "test-sendgrid-key",
		EMAIL_FROM: "test@example.com",
		EMAIL_SANDBOX: true,
		FIREBASE_PROJECT_ID: "test-project",
		FIREBASE_CLIENT_EMAIL: "test@test.iam.gserviceaccount.com",
		FIREBASE_PRIVATE_KEY: "test-private-key",
		APP_URL: "http://localhost:5173",
	},
}));

vi.mock("../lib/prisma", () => ({
	prisma: {
		$transaction: vi.fn(),
		user: {
			findFirst: vi.fn(),
		},
		committeeMember: {
			findFirst: vi.fn(),
		},
		project: {
			findMany: vi.fn(),
			findFirst: vi.fn(),
			count: vi.fn(),
			updateMany: vi.fn(),
		},
		projectMember: {
			findMany: vi.fn(),
		},
		formDelivery: {
			findMany: vi.fn(),
		},
		formItemEditHistory: {
			findMany: vi.fn(),
		},
		noticeDelivery: {
			findMany: vi.fn(),
		},
		noticeReadStatus: {
			findMany: vi.fn(),
		},
		inquiry: {
			findMany: vi.fn(),
		},
		inquiryActivity: {
			findMany: vi.fn(),
		},
		projectRegistrationFormResponse: {
			findMany: vi.fn(),
		},
	},
}));

vi.mock("../lib/firebase", () => ({
	auth: {
		verifyIdToken: vi.fn(),
	},
}));

vi.mock("../lib/project-delivery-targets", () => ({
	syncCategoryDeliveriesForProject: vi.fn(),
}));

import { errorHandler } from "../lib/error-handler";
import { auth as firebaseAuth } from "../lib/firebase";
import { prisma } from "../lib/prisma";
import { syncCategoryDeliveriesForProject } from "../lib/project-delivery-targets";
import { committeeProjectRoute } from "./committee-project";

const mockPrisma = vi.mocked(prisma, true);
const mockFirebaseAuth = vi.mocked(firebaseAuth, true);

const mockUser: User = {
	id: "clxxxxxxxxxxxxxxxxx",
	firebaseUid: "firebase-uid-123",
	email: "s1234567@u.tsukuba.ac.jp",
	name: "筑波太郎",
	namePhonetic: "つくばたろう",
	telephoneNumber: "090-1234-5678",
	deletedAt: null,
	createdAt: new Date(),
	updatedAt: new Date(),
};

const mockSubOwner: User = {
	id: "clzzzzzzzzzzzzzzzz",
	firebaseUid: "firebase-uid-456",
	email: "s7654321@u.tsukuba.ac.jp",
	name: "筑波花子",
	namePhonetic: "つくばはなこ",
	telephoneNumber: "090-8765-4321",
	deletedAt: null,
	createdAt: new Date(),
	updatedAt: new Date(),
};

const mockCommitteeMember: CommitteeMember = {
	id: "clyyyyyyyyyyyyyyyyy",
	userId: "clxxxxxxxxxxxxxxxxx",
	isExecutive: false,
	Bureau: "INFO_SYSTEM",
	joinedAt: new Date(),
	deletedAt: null,
};

const mockProject: Project = {
	id: "clppppppppppppppppp",
	number: 1,
	name: "テスト企画",
	namePhonetic: "てすときかく",
	organizationName: "テスト団体",
	organizationNamePhonetic: "てすとだんたい",
	type: "NORMAL",
	location: "INDOOR",
	ownerId: "clxxxxxxxxxxxxxxxxx",
	subOwnerId: "clzzzzzzzzzzzzzzzz",
	inviteCode: "ABC123",
	deletionStatus: null,
	createdAt: new Date(),
	updatedAt: new Date(),
	deletedAt: null,
};

function makeApp() {
	const app = new Hono();
	app.onError(errorHandler);
	app.route("/committee/projects", committeeProjectRoute);
	return app;
}

/** 認証 + 実委メンバーチェックをセットアップ */
function setupAuth() {
	mockFirebaseAuth.verifyIdToken.mockResolvedValue({
		uid: "firebase-uid-123",
	} as any);
	mockPrisma.user.findFirst.mockResolvedValue({
		...mockUser,
		committeeMember: {
			...mockCommitteeMember,
			permissions: [],
		},
	} as any);
	mockPrisma.committeeMember.findFirst.mockResolvedValue(mockCommitteeMember);
	mockPrisma.formDelivery.findMany.mockResolvedValue([] as any);
	mockPrisma.formItemEditHistory.findMany.mockResolvedValue([] as any);
	mockPrisma.noticeDelivery.findMany.mockResolvedValue([] as any);
	mockPrisma.noticeReadStatus.findMany.mockResolvedValue([] as any);
	mockPrisma.inquiry.findMany.mockResolvedValue([] as any);
	mockPrisma.inquiryActivity.findMany.mockResolvedValue([] as any);
	mockPrisma.projectRegistrationFormResponse.findMany.mockResolvedValue(
		[] as any
	);
}

describe("GET /committee/projects", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("正常系: 企画一覧を取得", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findMany.mockResolvedValue([
			{
				...mockProject,
				owner: { name: mockUser.name },
				_count: { projectMembers: 3 },
			},
		] as any);
		mockPrisma.project.count.mockResolvedValue(1);

		const res = await app.request("/committee/projects", {
			method: "GET",
			headers: { Authorization: "Bearer valid-token" },
		});

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.projects).toHaveLength(1);
		expect(body.projects[0].name).toBe("テスト企画");
		expect(body.projects[0].memberCount).toBe(3);
		expect(body.projects[0].ownerName).toBe("筑波太郎");
		expect(body.projects[0].inviteCode).toBeUndefined();
		expect(body.projects[0].deletedAt).toBeUndefined();
		expect(body.total).toBe(1);
		// limit未指定のため page/limit はレスポンスに含まれない
		expect(body.page).toBeUndefined();
		expect(body.limit).toBeUndefined();
	});

	it("正常系: typeフィルタ", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findMany.mockResolvedValue([]);
		mockPrisma.project.count.mockResolvedValue(0);

		const res = await app.request("/committee/projects?type=STAGE", {
			method: "GET",
			headers: { Authorization: "Bearer valid-token" },
		});

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.projects).toHaveLength(0);
		expect(body.total).toBe(0);

		// findManyにtypeフィルタが渡されていることを確認
		expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({ type: "STAGE" }),
			})
		);
	});

	it("正常系: search検索", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findMany.mockResolvedValue([]);
		mockPrisma.project.count.mockResolvedValue(0);

		const res = await app.request(
			"/committee/projects?search=%E3%83%86%E3%82%B9%E3%83%88",
			{
				method: "GET",
				headers: { Authorization: "Bearer valid-token" },
			}
		);

		expect(res.status).toBe(200);
		// OR条件が渡されていることを確認
		expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					OR: expect.arrayContaining([
						expect.objectContaining({
							name: { contains: "テスト", mode: "insensitive" },
						}),
					]),
				}),
			})
		);
	});

	it("正常系: ページネーション", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findMany.mockResolvedValue([]);
		mockPrisma.project.count.mockResolvedValue(25);

		const res = await app.request("/committee/projects?page=2&limit=10", {
			method: "GET",
			headers: { Authorization: "Bearer valid-token" },
		});

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.page).toBe(2);
		expect(body.limit).toBe(10);

		// skip/takeが正しいことを確認
		expect(mockPrisma.project.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				skip: 10,
				take: 10,
			})
		);
	});

	it("認証なしでエラー", async () => {
		const app = makeApp();

		const res = await app.request("/committee/projects", {
			method: "GET",
		});

		expect(res.status).toBe(401);
	});

	it("非委員で403エラー", async () => {
		const app = makeApp();
		mockFirebaseAuth.verifyIdToken.mockResolvedValue({
			uid: "firebase-uid-123",
		} as any);
		mockPrisma.user.findFirst.mockResolvedValue({
			...mockUser,
			committeeMember: null,
		} as any);

		const res = await app.request("/committee/projects", {
			method: "GET",
			headers: { Authorization: "Bearer valid-token" },
		});

		expect(res.status).toBe(403);
	});
});

describe("GET /committee/projects/public-infos", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("正常系: 登録値と非表示・修正の記録を返す", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findMany.mockResolvedValue([
			{
				id: mockProject.id,
				number: 1,
				name: mockProject.name,
				organizationName: mockProject.organizationName,
				publicInfo: {
					description: "紹介文",
					iconFileId: null,
					websiteUrls: [],
					xIds: [],
					instagramIds: [],
					youtubeIds: [],
					openStatus: "OPEN",
					stockStatus: "IN_STOCK",
					mapImages: [
						{ fileId: "file-1", isHidden: false },
						{ fileId: "file-2", isHidden: true },
					],
					moderations: [
						{
							field: "DESCRIPTION",
							kind: "HIDDEN",
							updatedAt: new Date(),
							updatedBy: { id: mockUser.id, name: mockUser.name },
						},
					],
				},
			},
			{
				id: "clppppppppppppppppq",
				number: 2,
				name: "未登録企画",
				organizationName: "テスト団体",
				publicInfo: null,
			},
		] as any);

		const res = await app.request("/committee/projects/public-infos", {
			method: "GET",
			headers: { Authorization: "Bearer valid-token" },
		});

		expect(res.status).toBe(200);
		const { projects } = await res.json();
		// 非表示でも登録値はそのまま返す
		expect(projects[0].publicInfo.description).toBe("紹介文");
		expect(projects[0].publicInfo.mapImageFileIds).toEqual([
			"file-1",
			"file-2",
		]);
		expect(projects[0].hiddenMapImageFileIds).toEqual(["file-2"]);
		expect(projects[0].moderations[0]).toMatchObject({
			field: "DESCRIPTION",
			kind: "HIDDEN",
		});
		expect(projects[1]).toMatchObject({
			publicInfo: null,
			moderations: [],
			hiddenMapImageFileIds: [],
		});
	});
});

describe("GET /committee/projects/:projectId", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("正常系: 企画詳細を取得（owner/subOwner/memberCount）", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findFirst.mockResolvedValue({
			...mockProject,
			owner: {
				id: mockUser.id,
				name: mockUser.name,
				email: mockUser.email,
			},
			subOwner: {
				id: mockSubOwner.id,
				name: mockSubOwner.name,
				email: mockSubOwner.email,
			},
			_count: { projectMembers: 5 },
		} as any);

		const res = await app.request(
			`/committee/projects/${String(mockProject.number).padStart(3, "0")}`,
			{
				method: "GET",
				headers: { Authorization: "Bearer valid-token" },
			}
		);

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.project.name).toBe("テスト企画");
		expect(body.project.memberCount).toBe(5);
		expect(body.project.inviteCode).toBeUndefined();
		expect(body.project.deletedAt).toBeUndefined();
		expect(body.project.owner.name).toBe("筑波太郎");
		expect(body.project.owner.telephoneNumber).toBeNull();
		expect(body.project.owner.firebaseUid).toBeUndefined();
		expect(body.project.subOwner.name).toBe("筑波花子");
		expect(body.project.actions).toContainEqual({
			type: "PROJECT_CREATED",
			id: `project-created:${mockProject.id}`,
			sentAt: mockProject.createdAt.toISOString(),
		});
	});

	it("配信の履歴は配信時刻を迎えた承認済みの配信だけを、配信時刻で返す", async () => {
		const app = makeApp();
		setupAuth();
		const scheduledSendAt = new Date("2026-06-01T00:00:00Z");
		const deliveredAt = new Date("2026-06-02T00:00:00Z");
		mockPrisma.project.findFirst.mockResolvedValue({
			...mockProject,
			owner: { id: mockUser.id, name: mockUser.name, email: mockUser.email },
			subOwner: null,
			_count: { projectMembers: 1 },
		} as any);
		mockPrisma.formDelivery.findMany.mockResolvedValue([
			{
				id: "form-delivery-1",
				formAuthorization: {
					scheduledSendAt,
					form: { id: "form-1", title: "申請" },
					requestedBy: { name: mockUser.name },
				},
			},
		] as any);
		mockPrisma.noticeDelivery.findMany.mockResolvedValue([
			{
				id: "notice-delivery-1",
				noticeAuthorization: {
					deliveredAt,
					notice: { id: "notice-1", title: "お知らせ" },
					requestedBy: { name: mockUser.name },
				},
			},
		] as any);

		const res = await app.request(
			`/committee/projects/${String(mockProject.number).padStart(3, "0")}`,
			{
				method: "GET",
				headers: { Authorization: "Bearer valid-token" },
			}
		);

		expect(res.status).toBe(200);
		const { formAuthorization } =
			mockPrisma.formDelivery.findMany.mock.calls[0][0].where;
		expect(formAuthorization.status).toBe("APPROVED");
		expect(formAuthorization.scheduledSendAt.lte).toBeInstanceOf(Date);
		const { noticeAuthorization } =
			mockPrisma.noticeDelivery.findMany.mock.calls[0][0].where;
		expect(noticeAuthorization.status).toBe("APPROVED");
		expect(noticeAuthorization.deliveredAt.lte).toBeInstanceOf(Date);

		const body = await res.json();
		const sentAtByType = Object.fromEntries(
			body.project.actions.map(action => [action.type, action.sentAt])
		);
		expect(sentAtByType.FORM_DELIVERED).toBe(scheduledSendAt.toISOString());
		expect(sentAtByType.NOTICE_DELIVERED).toBe(deliveredAt.toISOString());
	});

	it("存在しない企画で404", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findFirst.mockResolvedValue(null);

		const res = await app.request("/committee/projects/nonexistent-id", {
			method: "GET",
			headers: { Authorization: "Bearer valid-token" },
		});

		expect(res.status).toBe(404);
	});
});

describe("PATCH /committee/projects/:projectId/base-info", () => {
	const patchBaseInfo = (body: Record<string, unknown>) =>
		makeApp().request(`/committee/projects/${mockProject.id}/base-info`, {
			method: "PATCH",
			headers: {
				Authorization: "Bearer valid-token",
				"Content-Type": "application/json",
			},
			body: JSON.stringify(body),
		});

	beforeEach(() => {
		vi.clearAllMocks();
		setupAuth();
		mockPrisma.committeeMember.findFirst.mockResolvedValue({
			...mockCommitteeMember,
			permissions: [{ permission: "PROJECT_EDIT" }],
		} as any);
		mockPrisma.$transaction.mockImplementation(callback =>
			callback(mockPrisma)
		);
		mockPrisma.project.updateMany.mockResolvedValue({ count: 1 });
		mockPrisma.project.findFirst.mockResolvedValue({
			...mockProject,
			owner: mockUser,
			subOwner: null,
			_count: { projectMembers: 1 },
		} as any);
	});

	it("区分の変更時に delivery を同期する", async () => {
		const res = await patchBaseInfo({ type: "FOOD" });

		expect(res.status).toBe(200);
		expect(syncCategoryDeliveriesForProject).toHaveBeenCalledWith(
			mockPrisma,
			mockProject.id
		);
	});

	it("場所の変更時に delivery を同期する", async () => {
		const res = await patchBaseInfo({ location: "OUTDOOR" });

		expect(res.status).toBe(200);
		expect(syncCategoryDeliveriesForProject).toHaveBeenCalledWith(
			mockPrisma,
			mockProject.id
		);
	});

	it("区分・場所を変えない更新では delivery を同期しない", async () => {
		const res = await patchBaseInfo({ organizationName: "別の団体" });

		expect(res.status).toBe(200);
		expect(syncCategoryDeliveriesForProject).not.toHaveBeenCalled();
	});
});

describe("GET /committee/projects/:projectId/members", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("正常系: 企画メンバー一覧を取得（role判定の正確性）", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findFirst.mockResolvedValue(mockProject);
		mockPrisma.projectMember.findMany.mockResolvedValue([
			{
				id: "pm1",
				userId: mockProject.ownerId,
				user: mockUser,
				joinedAt: new Date(),
			},
			{
				id: "pm2",
				userId: mockProject.subOwnerId,
				user: mockSubOwner,
				joinedAt: new Date(),
			},
			{
				id: "pm3",
				userId: "other-user-id",
				user: {
					...mockUser,
					id: "other-user-id",
					name: "一般メンバー",
					email: "s9999999@u.tsukuba.ac.jp",
				},
				joinedAt: new Date(),
			},
		] as any);

		const res = await app.request(
			`/committee/projects/${mockProject.id}/members`,
			{
				method: "GET",
				headers: { Authorization: "Bearer valid-token" },
			}
		);

		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.members).toHaveLength(3);
		expect(body.members[0].role).toBe("OWNER");
		expect(body.members[1].role).toBe("SUB_OWNER");
		expect(body.members[2].role).toBe("MEMBER");
	});

	it("存在しない企画で404", async () => {
		const app = makeApp();
		setupAuth();
		mockPrisma.project.findFirst.mockResolvedValue(null);

		const res = await app.request(
			"/committee/projects/nonexistent-id/members",
			{
				method: "GET",
				headers: { Authorization: "Bearer valid-token" },
			}
		);

		expect(res.status).toBe(404);
	});
});
