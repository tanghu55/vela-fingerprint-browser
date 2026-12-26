import type {
  AppSettings, BatchCreateOptions, BatchCreateResult, BootstrapData, BrowserInitData, BrowserState, ExportResult, FingerprintProfile,
  ImportResult, ProfileInput, ProxyCheckResult, ProxyEndpoint, ProxyInput, SelectDirectoryResult,
  UpdateStatus
} from './types';

export interface VelaBridge {
  bootstrap(): Promise<BootstrapData>;
  onDataChanged(listener: (data: BootstrapData) => void): () => void;
  onUpdateStatus(listener: (status: UpdateStatus) => void): () => void;
  profiles: {
    save(input: ProfileInput): Promise<FingerprintProfile>;
    createBatch(options: BatchCreateOptions): Promise<BatchCreateResult>;
    remove(id: string): Promise<void>;
    clone(id: string): Promise<FingerprintProfile>;
    launch(id: string, options?: { diagnostic?: boolean }): Promise<{ ok: boolean; error?: string }>;
    closeAll(): Promise<{ closed: number }>;
    clearData(id: string): Promise<void>;
  };
  proxies: {
    save(input: ProxyInput): Promise<ProxyEndpoint>;
    remove(id: string): Promise<void>;
    test(input: ProxyInput): Promise<ProxyCheckResult>;
  };
  activity: { clear(): Promise<void> };
  settings: { update(patch: Partial<AppSettings>): Promise<AppSettings> };
  dialogs: { chooseDirectory(): Promise<SelectDirectoryResult> };
  backup: {
    export(options: { password?: string }): Promise<ExportResult>;
    import(options: { password?: string }): Promise<ImportResult>;
  };
  data: { openDir(): Promise<void> };
  updates: {
    check(): Promise<UpdateStatus>;
    download(): Promise<UpdateStatus>;
    install(): Promise<{ ok: boolean; error?: string }>;
    getStatus(): Promise<UpdateStatus>;
  };
  app: { openExternal(url: string): Promise<void> };
  browser: {
    init(): Promise<BrowserInitData>;
    newTab(url?: string): Promise<void>;
    activateTab(tabId: string): Promise<void>;
    closeTab(tabId: string): Promise<void>;
    navigate(input: string): Promise<void>;
    back(): Promise<void>;
    forward(): Promise<void>;
    reload(hard?: boolean): Promise<void>;
    stop(): Promise<void>;
    home(): Promise<void>;
    openDiagnostic(): Promise<void>;
    showSpaces(): Promise<void>;
    showMenu(): Promise<void>;
    clearData(): Promise<void>;
    closeWindow(): Promise<void>;
    onState(listener: (state: BrowserState) => void): () => void;
    onFocusOmnibox(listener: () => void): () => void;
  };
}
