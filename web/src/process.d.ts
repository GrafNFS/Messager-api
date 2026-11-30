declare module 'process' {
  interface Process {
    env: Record<string, string | undefined>;
    nextTick(fn: Function, ...args: any[]): void;
    browser: boolean;
    version: string;
    versions: Record<string, string>;
    platform: string;
    arch: string;
    pid: number;
    cwd(): string;
    [key: string]: any;  // для любых других полей
  }
  const process: Process;
  export default process;
}