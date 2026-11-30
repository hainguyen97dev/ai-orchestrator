// User validation, connectivity and authentication states still reject over IPC.
export class ExpectedIpcError extends Error {
	readonly code: string = "EXPECTED_IPC_ERROR";
}
