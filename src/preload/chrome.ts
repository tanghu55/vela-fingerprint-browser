import { contextBridge, ipcRenderer } from 'electron';
import type { VelaBridge } from '../shared/bridge';
import type { BootstrapData, BrowserState, UpdateStatus } from '../shared/types';

const invoke = <T,>(channel: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke(channel, ...args) as Promise<T>;

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: unknown, payload: T) => listener(payload);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.removeListener(channel, wrapped);
}

const bridge: VelaBridge = {
  bootstrap: () => invoke<BootstrapData>('app:bootstrap'),
  onDataChanged: (listener) => subscribe<BootstrapData>('app:dataChanged', listener),
  onUpdateStatus: (listener) => subscribe<UpdateStatus>('update:status', listener),
  profiles: {
    save: (input) => invoke('profiles:save', input),
    createBatch: (options) => invoke('profiles:createBatch', options),
    remove: (id) => invoke('profiles:remove', id),
    clone: (id) => invoke('profiles:clone', id),
    launch: (id, options) => invoke('profiles:launch', id, options),
    closeAll: () => invoke('profiles:closeAll'),
    clearData: (id) => invoke('profiles:clearData', id)
  },
  proxies: {
    save: (input) => invoke('proxies:save', input),
    remove: (id) => invoke('proxies:remove', id),
    test: (input) => invoke('proxies:test', input)
  },
  activity: { clear: () => invoke('activity:clear') },
  settings: { update: (patch) => invoke('settings:update', patch) },
  dialogs: { chooseDirectory: () => invoke('dialogs:chooseDirectory') },
  backup: {
    export: (options) => invoke('backup:export', options),
    import: (options) => invoke('backup:import', options)
  },
  data: { openDir: () => invoke('data:openDir') },
  updates: {
    check: () => invoke('updates:check'),
    download: () => invoke('updates:download'),
    install: () => invoke('updates:install'),
    getStatus: () => invoke('updates:getStatus')
  },
  app: { openExternal: (url) => invoke('app:openExternal', url) },
  browser: {
    init: () => invoke('browser:init'),
    newTab: (url) => invoke('browser:newTab', url),
    activateTab: (tabId) => invoke('browser:activateTab', tabId),
    closeTab: (tabId) => invoke('browser:closeTab', tabId),
    navigate: (input) => invoke('browser:navigate', input),
    back: () => invoke('browser:back'),
    forward: () => invoke('browser:forward'),
    reload: (hard) => invoke('browser:reload', hard),
    stop: () => invoke('browser:stop'),
    home: () => invoke('browser:home'),
    openDiagnostic: () => invoke('browser:openDiagnostic'),
    showSpaces: () => invoke('browser:showSpaces'),
    showMenu: () => invoke('browser:showMenu'),
    clearData: () => invoke('browser:clearData'),
    closeWindow: () => invoke('browser:closeWindow'),
    onState: (listener) => subscribe<BrowserState>('browser:state', listener),
    onFocusOmnibox: (listener) => {
      const wrapped = () => listener();
      ipcRenderer.on('browser:focusOmnibox', wrapped);
      return () => ipcRenderer.removeListener('browser:focusOmnibox', wrapped);
    }
  }
};

contextBridge.exposeInMainWorld('vela', bridge);
