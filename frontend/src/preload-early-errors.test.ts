import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), listeners: new Map<string, (...args: unknown[]) => void>() }));
vi.mock("electron", () => ({
	contextBridge: {
		exposeInMainWorld: (key: string, value: unknown) => Object.defineProperty(window, key, { value, configurable: true }),
		executeInMainWorld: ({ func }: { func: () => void }) => { Function(`(${func.toString()})()`)(); },
	},
	ipcRenderer: { invoke: (...args: unknown[]) => mocks.invoke(...args), on: (key: string, fn: (...args: unknown[]) => void) => mocks.listeners.set(key, fn), send: vi.fn() },
	webUtils: { getPathForFile: vi.fn() },
}));

const addListener = vi.spyOn(window, "addEventListener");
afterEach(() => {
	for (const [name, listener, options] of addListener.mock.calls) window.removeEventListener(name, listener, options);
	addListener.mockClear();
	Reflect.deleteProperty(window, "__aoRendererErrors"); Reflect.deleteProperty(window, "ao");
	mocks.invoke.mockReset(); mocks.listeners.clear(); vi.resetModules();
});

it("installs early renderer error handlers and processes failures without throwing", async () => {
	mocks.invoke.mockResolvedValue(undefined);
	await import("./preload");
	expect(addListener.mock.calls.map(([name]) => name)).toEqual(expect.arrayContaining(["error", "unhandledrejection"]));
	const error = new TypeError("private startup failure");
	expect(() => window.dispatchEvent(new ErrorEvent("error", { error, message: error.message }))).not.toThrow();
	const rejection = new Event("unhandledrejection");
	Object.defineProperty(rejection, "reason", { value: error });
	expect(() => window.dispatchEvent(rejection)).not.toThrow();
});
