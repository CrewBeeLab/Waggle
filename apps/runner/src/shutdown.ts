export interface RunnerShutdownPlan {
  readonly abortSignalSource: "RuntimeExecutionInput.abortSignal";
  readonly runTimeout: "required";
  readonly toolCallTimeout: "required";
  readonly modelStreamTimeout: "required";
  readonly idleTimeout: "required";
  readonly sandboxDeadline: "activeDeadlineSeconds";
  readonly flushesEventSink: true;
  readonly exitsNonZeroOnFailure: true;
  readonly implementationStatus: "contract_skeleton";
}

export const runnerShutdownPlan: RunnerShutdownPlan = {
  abortSignalSource: "RuntimeExecutionInput.abortSignal",
  runTimeout: "required",
  toolCallTimeout: "required",
  modelStreamTimeout: "required",
  idleTimeout: "required",
  sandboxDeadline: "activeDeadlineSeconds",
  flushesEventSink: true,
  exitsNonZeroOnFailure: true,
  implementationStatus: "contract_skeleton"
};
