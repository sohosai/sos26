import { createFileRoute, redirect } from "@tanstack/react-router";
import { useAuthStore } from "@/lib/auth";

export const Route = createFileRoute("/")({
	beforeLoad: () => {
		const { activePortal, isCommitteeMember } = useAuthStore.getState();
		throw redirect({
			to:
				activePortal === "committee" && isCommitteeMember
					? "/committee"
					: "/project",
		});
	},
});
