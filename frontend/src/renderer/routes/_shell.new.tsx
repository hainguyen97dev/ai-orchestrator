import { createFileRoute } from "@tanstack/react-router";
import { NewChatPage } from "../components/NewChatPage";
import { STANDALONE_WORKSPACE_ID } from "../types/workspace";

type NewChatSearch = { project?: string; report?: boolean };

export const Route = createFileRoute("/_shell/new")({
	validateSearch: (search: Record<string, unknown>): NewChatSearch => ({
		project: typeof search.project === "string" && search.project ? search.project : undefined,
		report: search.report === true ? true : undefined,
	}),
	component: NewChatRoute,
});

function NewChatRoute() {
	const { project, report } = Route.useSearch();
	return <NewChatPage projectId={project ?? STANDALONE_WORKSPACE_ID} report={report} />;
}
