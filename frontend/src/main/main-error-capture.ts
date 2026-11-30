import type { IpcMain, IpcMainInvokeEvent } from "electron";

// User validation, connectivity and authentication states still reject over IPC.
export class ExpectedIpcError extends Error {
	readonly code: string = "EXPECTED_IPC_ERROR";
}

export function resetMainErrorCaptureForTests(): void { ipcCaptureInstalled = false; }

let ipcCaptureInstalled = false;

// Preserve the existing IPC error path: unexpected handler throws still reject
// to the renderer with the same error.
export function installIpcErrorCapture(ipcMain: Pick<IpcMain, "handle">): void {
	if (ipcCaptureInstalled) return;
	ipcCaptureInstalled = true;
	const original = ipcMain.handle.bind(ipcMain);
	ipcMain.handle = (channel, listener) => {
		if (channel.startsWith("telemetry:")) return original(channel, listener);
		const wrapped = async (event: IpcMainInvokeEvent, ...args: unknown[]) => {
			try { return await listener(event, ...args); }
			catch (error) { throw error; }
		};
		return original(channel, wrapped);
	};
}
