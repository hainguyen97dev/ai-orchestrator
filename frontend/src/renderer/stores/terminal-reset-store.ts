import { create } from "zustand";

// Per-session terminal reset signal. A terminal is otherwise keyed only on the
// (unchanged) session id, so when the worker epoch advances on its own the pane
// needs an explicit signal or it keeps its cached mux factory (and stale cursor).
// `advanceEpoch` bumps `nonces`, which changes the terminal cache key and mux
// factory key so the pane rebuilds from scratch (new factory closure, cursor at 0).
// The unknown -> first-known transition of a brand-new session is NOT an advance
// and must not call this (it would remount the just-attached pane and blank it).
//
// Not persisted — it only matters within a live session while a terminal is
// mounted.
type TerminalResetState = {
	nonces: Record<string, number>;
	advanceEpoch: (sessionId: string) => void;
};

export const useTerminalResetStore = create<TerminalResetState>((set) => ({
	nonces: {},
	advanceEpoch: (sessionId) =>
		set((state) => ({
			nonces: { ...state.nonces, [sessionId]: (state.nonces[sessionId] ?? 0) + 1 },
		})),
}));

/**
 * Reads a session's current terminal-reset nonce without a React subscription,
 * for hook-free callers (e.g. deriving a cache key inside a memo). Returns 0
 * when the session has never been reset.
 */
export function terminalResetNonce(sessionId?: string): number {
	if (!sessionId) return 0;
	return useTerminalResetStore.getState().nonces[sessionId] ?? 0;
}
