export interface PiSettingsPlan {
  readonly manager: "SettingsManager.inMemory";
  readonly readsProjectSettings: false;
  readonly readsGlobalSettings: false;
  readonly compaction: { readonly enabled: false };
  readonly retry: { readonly enabled: true; readonly maxRetries: 2 };
  readonly hotReload: "disabled";
  readonly activeToolMutationByAgent: "denied";
  readonly implementationStatus: "contract_skeleton";
}

export const piSettingsPlan: PiSettingsPlan = {
  manager: "SettingsManager.inMemory",
  readsProjectSettings: false,
  readsGlobalSettings: false,
  compaction: { enabled: false },
  retry: { enabled: true, maxRetries: 2 },
  hotReload: "disabled",
  activeToolMutationByAgent: "denied",
  implementationStatus: "contract_skeleton"
};
