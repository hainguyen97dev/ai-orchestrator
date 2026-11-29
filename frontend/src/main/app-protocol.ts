import { app } from "electron";
import path from "node:path";

// A development build never claims ao-app://: claiming it takes the scheme from
// the installed app (macOS binds it to the stock node_modules Electron.app,
// Windows points it at a worktree script), so the installed app's links then
// land in the wrong process. Such a build only releases a claim an earlier dev
// run left behind. On macOS that hands the scheme back to the installed app at
// once; on Windows it deletes the stale entry, and the installed app takes the
// scheme again the next time it starts. Linux has no release (Electron's is a
// no-op there).
export function registerAppProtocol(): void {
	if (!app.isPackaged) {
		// A dev build is launched as `electron <app dir>`; Windows ties the scheme
		// to that exact command, so the release names it.
		const devApp: [path?: string, args?: string[]] =
			process.defaultApp && process.argv.length >= 2
				? [process.execPath, [path.resolve(process.argv[1])]]
				: [];
		if (process.platform !== "linux" && app.isDefaultProtocolClient("ao-app", ...devApp)) {
			app.removeAsDefaultProtocolClient("ao-app", ...devApp);
		}
		return;
	}
	app.setAsDefaultProtocolClient("ao-app");
}
