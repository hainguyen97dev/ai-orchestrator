import { afterEach, describe, expect, it } from "vitest";
import { installIpcErrorCapture, resetMainErrorCaptureForTests, ExpectedIpcError } from "./main-error-capture";

afterEach(() => resetMainErrorCaptureForTests());

describe("main error handling", () => {
	it("preserves IPC handler results and rejection behavior", async () => {
		const handlers = new Map<string, (event: never, ...args: unknown[]) => unknown>();
		const ipcMain = { handle: (channel: string, listener: (event: never, ...args: unknown[]) => unknown) => { handlers.set(channel, listener); } };
		installIpcErrorCapture(ipcMain as never);
		ipcMain.handle("app:chooseDirectory", () => { throw new TypeError("boom"); });
		ipcMain.handle("app:getVersion", () => "1.0.0");
		ipcMain.handle("app:expected", () => { throw new ExpectedIpcError("validation"); });
		await expect(handlers.get("app:chooseDirectory")?.({} as never)).rejects.toThrow("boom");
		await expect(handlers.get("app:getVersion")?.({} as never)).resolves.toBe("1.0.0");
		await expect(handlers.get("app:expected")?.({} as never)).rejects.toThrow("validation");
	});
});
