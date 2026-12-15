import type { CommitteeMember, CommitteePermission, User } from "@sos26/shared";
import { ErrorCode } from "@sos26/shared";
import type { User as FirebaseUser } from "firebase/auth";
import { signOut as firebaseSignOut, onAuthStateChanged } from "firebase/auth";
import { toast } from "sonner";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { getMe } from "../api/auth";
import { auth as firebaseAuth } from "../firebase";
import { isClientError } from "../http/error";

type AuthStore = {
	user: User | null;
	committeeMember: CommitteeMember | null;
	permissions: Set<CommitteePermission> | null;
	activePortal: "project" | "committee" | null;
	firebaseUser: FirebaseUser | null;
	isLoading: boolean;
	isLoggedIn: boolean;
	isCommitteeMember: boolean;
	isFirebaseAuthenticated: boolean;
	setActivePortal: (portal: "project" | "committee") => void;
	signOut: () => Promise<void>;
	refreshUser: () => Promise<void>;
};

const UNAUTHENTICATED_STATE = {
	user: null,
	committeeMember: null,
	permissions: null,
	activePortal: null,
	isLoggedIn: false,
	isCommitteeMember: false,
} as const;

export const useAuthStore = create<AuthStore>()(
	persist(
		(set, get) => ({
			...UNAUTHENTICATED_STATE,
			firebaseUser: null,
			isLoading: false,
			isFirebaseAuthenticated: false,
			setActivePortal: portal => set({ activePortal: portal }),

			signOut: async () => {
				await firebaseSignOut(firebaseAuth);
				set(UNAUTHENTICATED_STATE);
			},

			refreshUser: async () => {
				const { firebaseUser } = get();
				if (!firebaseUser) return;
				await fetchAndSetUser(firebaseUser);
			},
		}),
		{
			name: "sos26-active-portal",
			storage: createJSONStorage(() => localStorage),
			partialize: state => ({ activePortal: state.activePortal }),
		}
	)
);

/**
 * Firebase ユーザーからバックエンドのユーザー情報を取得し、store を更新する
 */
async function fetchAndSetUser(fbUser: FirebaseUser | null): Promise<void> {
	useAuthStore.setState({
		firebaseUser: fbUser,
		isFirebaseAuthenticated: !!fbUser,
	});

	if (!fbUser) {
		useAuthStore.setState(UNAUTHENTICATED_STATE);
		return;
	}

	useAuthStore.setState({ isLoading: true });
	try {
		const response = await getMe();
		useAuthStore.setState({
			user: response.user,
			committeeMember: response.committeeMember,
			permissions: new Set(response.permissions),
			isLoggedIn: true,
			isCommitteeMember: !!response.committeeMember,
		});
	} catch (err) {
		if (isClientError(err)) {
			if (err.code === ErrorCode.NOT_FOUND) {
				console.warn(
					"[Auth] Firebase user is authenticated but app user was not found",
					{
						firebaseUid: fbUser.uid,
						code: err.code,
						message: err.message,
					}
				);
			} else {
				console.error("[Auth] Failed to fetch current user", {
					firebaseUid: fbUser.uid,
					kind: err.kind,
					code: err.code,
					message: err.message,
					apiError: err.apiError?.error,
				});
			}
		} else {
			console.error("[Auth] Failed to fetch current user", err);
		}

		if (isClientError(err) && err.code === ErrorCode.NOT_FOUND) {
			useAuthStore.setState(UNAUTHENTICATED_STATE);
		} else {
			toast.error("認証情報の取得に失敗しました");
			useAuthStore.setState(UNAUTHENTICATED_STATE);
		}
	} finally {
		useAuthStore.setState({ isLoading: false });
	}
}

/**
 * Firebase 認証状態の初回確定を待つ Promise を返す
 * 初回呼び出し時に onAuthStateChanged リスナーを遅延起動する
 */
let listenerStarted = false;
let resolveReady: () => void;
const readyPromise = new Promise<void>(r => {
	resolveReady = r;
});

export function authReady(): Promise<void> {
	if (!listenerStarted) {
		listenerStarted = true;
		let resolved = false;

		onAuthStateChanged(firebaseAuth, async fbUser => {
			await fetchAndSetUser(fbUser);

			if (!resolved) {
				resolved = true;
				resolveReady();
			}
		});
	}
	return readyPromise;
}
