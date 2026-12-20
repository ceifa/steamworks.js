export function init(appId?: number): Omit<Client, "init" | "runCallbacks">;
export function restartAppIfNecessary(appId: number): boolean;
export function electronEnableSteamOverlay(options?: boolean | ElectronSteamOverlayOptions): void;
export type Client = typeof import("./client.d");
export type ElectronSteamOverlayOptions = {
    disableEachFrameInvalidation?: boolean | undefined;
    disableBackgroundThrottling?: boolean | undefined;
    repaintFps?: number | undefined;
    inProcessGpu?: boolean | undefined;
    disableDirectComposition?: boolean | undefined;
    disableWinOcclusion?: boolean | undefined;
};
/** @type {typeof import('./client.d').callback.SteamCallback} */
export const SteamCallback: typeof import("./client.d").callback.SteamCallback;
