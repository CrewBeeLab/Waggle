export const toolResult = {
  ok<T>(output: T): { status: "ok"; output: T } {
    return { status: "ok", output };
  },
} as const;
