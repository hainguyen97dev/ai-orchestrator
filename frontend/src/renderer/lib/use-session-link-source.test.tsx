import { beforeEach, describe, vi } from "vitest";

const mocks = vi.hoisted(() => ({ org: vi.fn(), projects: vi.fn(), sessions: vi.fn() }));

vi.mock("../hooks/useCloudOrg", () => ({ useCloudOrg: () => mocks.org() }));
vi.mock("../hooks/useWorkspaceQuery", () => ({
	toCloudWorkspace: vi.fn(),
	useCloudProjectsQuery: () => mocks.projects(),
	useCloudSessionsQuery: () => mocks.sessions(),
	useWorkspaceQuery: vi.fn(),
}));
vi.mock("./navigate-to-session", () => ({ useNavigateToSession: vi.fn() }));

describe("useSessionLinkSource", () => {
	beforeEach(() => {
		mocks.projects.mockReturnValue({ data: undefined, isLoading: false, isSuccess: false, isError: false });
		mocks.sessions.mockReturnValue({ data: undefined, isLoading: false, isSuccess: false, isError: false });
	});

});
