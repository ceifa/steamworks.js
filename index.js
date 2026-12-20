const { platform, arch } = process

/** @typedef {typeof import('./client.d')} Client */
/** @type {Client} */
let nativeBinding = undefined

if (platform === 'win32' && arch === 'x64') {
    nativeBinding = require('./dist/win64/steamworksjs.win32-x64-msvc.node')
} else if (platform === 'linux' && arch === 'x64') {
    nativeBinding = require('./dist/linux64/steamworksjs.linux-x64-gnu.node')
} else if (platform === 'darwin') {
    if (arch === 'x64') {
        nativeBinding = require('./dist/osx/steamworksjs.darwin-x64.node')
    } else if (arch === 'arm64') {
        nativeBinding = require('./dist/osx/steamworksjs.darwin-arm64.node')
    }
} else {
    throw new Error(`Unsupported OS: ${platform}, architecture: ${arch}`)
}

let runCallbacksInterval = undefined
const overlayConfiguredWindows = new WeakSet()
const overlayRepaintIntervals = new WeakMap()

/**
 * @typedef {object} ElectronSteamOverlayOptions
 * @property {boolean} [disableEachFrameInvalidation]
 * @property {boolean} [disableBackgroundThrottling]
 * @property {number} [repaintFps]
 * @property {boolean} [inProcessGpu]
 * @property {boolean} [disableDirectComposition]
 * @property {boolean} [disableWinOcclusion]
 */

/**
 * Initialize the steam client or throw an error if it fails
 * @param {number} [appId] - App ID of the game to load, if undefined, will search for a steam_appid.txt file
 * @returns {Omit<Client, 'init' | 'runCallbacks'>}
*/
module.exports.init = (appId) => {
    const { init: internalInit, runCallbacks, restartAppIfNecessary, ...api } = nativeBinding

    internalInit(appId)

    clearInterval(runCallbacksInterval)
    runCallbacksInterval = setInterval(runCallbacks, 1000 / 30)

    return api
}

/**
 * @param {number} appId - App ID of the game to load
 * {@link https://partner.steamgames.com/doc/api/steam_api#SteamAPI_RestartAppIfNecessary}
 * @returns {boolean} 
 */
module.exports.restartAppIfNecessary = (appId) => nativeBinding.restartAppIfNecessary(appId);

/**
 * Enable the steam overlay on electron
 * @param {boolean | ElectronSteamOverlayOptions} [options] - Overlay integration options
*/
module.exports.electronEnableSteamOverlay = (options) => {
    const electron = require('electron')
    if (!electron) {
        throw new Error('Electron module not found')
    }

    const normalizedOptions = normalizeOverlayOptions(options)

    if (normalizedOptions.inProcessGpu) {
        electron.app.commandLine.appendSwitch('in-process-gpu')
    }

    if (normalizedOptions.disableDirectComposition && process.platform === 'win32') {
        electron.app.commandLine.appendSwitch('disable-direct-composition')
    }

    if (normalizedOptions.disableWinOcclusion && process.platform === 'win32') {
        appendCommaSeparatedSwitchValue(
            electron.app.commandLine,
            'disable-features',
            'CalculateNativeWinOcclusion'
        )
    }

    /** @param {import('electron').BrowserWindow} browserWindow */
    const configureBrowserWindow = (browserWindow) => {
        if (overlayConfiguredWindows.has(browserWindow)) {
            return
        }

        overlayConfiguredWindows.add(browserWindow)

        if (normalizedOptions.disableBackgroundThrottling) {
            browserWindow.webContents.setBackgroundThrottling(false)
        }

        if (!normalizedOptions.disableEachFrameInvalidation) {
            attachFrameInvalidator(browserWindow, normalizedOptions.repaintFps)
        }
    }

    electron.BrowserWindow.getAllWindows().forEach(configureBrowserWindow)
    electron.app.on('browser-window-created', (_, bw) => configureBrowserWindow(bw))
}

/** @type {typeof import('./client.d').callback.SteamCallback} */
const SteamCallback = nativeBinding.callback.SteamCallback
module.exports.SteamCallback = SteamCallback

/**
 * @param {boolean | ElectronSteamOverlayOptions | undefined} options
 */
function normalizeOverlayOptions(options) {
    const defaults = {
        disableEachFrameInvalidation: false,
        disableBackgroundThrottling: true,
        repaintFps: 60,
        inProcessGpu: true,
        disableDirectComposition: true,
        disableWinOcclusion: true,
    }

    if (typeof options === 'boolean') {
        return {
            ...defaults,
            disableEachFrameInvalidation: options,
        }
    }

    if (!options) {
        return defaults
    }

    const repaintFps = Number.isFinite(options.repaintFps)
        ? Math.min(Math.max(Math.trunc(options.repaintFps), 1), 240)
        : defaults.repaintFps

    return {
        ...defaults,
        ...options,
        repaintFps,
    }
}

/**
 * @param {import('electron').CommandLine} commandLine
 * @param {string} switchName
 * @param {string} value
 */
function appendCommaSeparatedSwitchValue(commandLine, switchName, value) {
    const currentValue = commandLine.getSwitchValue(switchName)
    const values = currentValue
        ? currentValue.split(',').map(entry => entry.trim()).filter(Boolean)
        : []

    if (!values.includes(value)) {
        values.push(value)
    }

    commandLine.appendSwitch(switchName, values.join(','))
}

/**
 * @param {import('electron').BrowserWindow} browserWindow
 * @param {number} repaintFps
 */
function attachFrameInvalidator(browserWindow, repaintFps) {
    const repaintIntervalMs = 1000 / repaintFps

    const stop = () => {
        const interval = overlayRepaintIntervals.get(browserWindow)
        if (interval) {
            clearInterval(interval)
            overlayRepaintIntervals.delete(browserWindow)
        }
    }

    const invalidate = () => {
        if (browserWindow.isDestroyed() || browserWindow.webContents.isDestroyed()) {
            stop()
            return
        }

        if (!browserWindow.isVisible() || browserWindow.isMinimized()) {
            return
        }

        if (!browserWindow.webContents.isPainting()) {
            browserWindow.webContents.invalidate()
        }
    }

    const start = () => {
        if (overlayRepaintIntervals.has(browserWindow) || browserWindow.isDestroyed()) {
            return
        }

        overlayRepaintIntervals.set(browserWindow, setInterval(invalidate, repaintIntervalMs))
        invalidate()
    }

    browserWindow.on('show', start)
    browserWindow.on('restore', start)
    browserWindow.on('hide', stop)
    browserWindow.on('minimize', stop)
    browserWindow.on('closed', stop)

    start()
}
