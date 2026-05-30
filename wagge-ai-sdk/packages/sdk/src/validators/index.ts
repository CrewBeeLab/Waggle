export interface ValidationDiagnostic {
  level: "error" | "warning" | "info";
  code: string;
  path: string;
  message: string;
  suggestion?: string;
}

export interface ValidationReport {
  ok: boolean;
  diagnostics: ValidationDiagnostic[];
}
