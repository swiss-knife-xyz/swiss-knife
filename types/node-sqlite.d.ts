// Node 22 runtime API; this repository currently uses @types/node 20.
declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string, options?: { readOnly?: boolean });
    exec(sql: string): void;
    prepare(sql: string): {
      run(...values: (string | number | bigint | null)[]): {
        changes: number | bigint;
      };
      get(
        ...values: (string | number | bigint | null)[]
      ): Record<string, unknown> | undefined;
      all(
        ...values: (string | number | bigint | null)[]
      ): Record<string, unknown>[];
    };
    close(): void;
  }
}
