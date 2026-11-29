import { describe, expect, it } from "vitest";
import { gitHubFullName } from "./github-repo-url";

describe("gitHubFullName", () => {
	it("reads owner/name from an https GitHub URL, with or without .git or a trailing slash", () => {
		expect(gitHubFullName("https://github.com/acme/web")).toBe("acme/web");
		expect(gitHubFullName(" https://www.github.com/acme/web.git/ ")).toBe("acme/web");
	});

	it("is undefined for anything that is not a plain GitHub repository URL", () => {
		expect(gitHubFullName("git@github.com:acme/web.git")).toBeUndefined();
		expect(gitHubFullName("http://github.com/acme/web")).toBeUndefined();
		expect(gitHubFullName("https://gitlab.com/acme/web")).toBeUndefined();
		expect(gitHubFullName("https://github.com/acme")).toBeUndefined();
		expect(gitHubFullName("https://github.com/acme/web/tree/main")).toBeUndefined();
		expect(gitHubFullName("not a url")).toBeUndefined();
	});
});
