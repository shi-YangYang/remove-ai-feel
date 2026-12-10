/**
 * CLI 内部错误：携带退出码与中文提示，由 `runCli` 统一捕获并映射。
 *
 * 退出码约定（Spec FR-9）：
 * - 0 成功 / 未发现问题；
 * - 1 检测不达标 / 目标未过 / 准确率不足；
 * - 2 参数、文件、配置或输入错误；
 * - 3 模型请求错误（HTTP / 超时 / 网络）。
 */

/** CLI 业务错误（参数 / 文件 / 输入 / 配置）。 */
export class CliError extends Error {
  /** 进程退出码（2 为主，个别场景可指定 1）。 */
  readonly exitCode: number;

  constructor(exitCode: number, message: string) {
    super(message);
    this.name = 'CliError';
    this.exitCode = exitCode;
  }
}
