// axios-retry ships types that its package.json "exports" map does not name, so TypeScript with
// moduleResolution nodenext cannot find them. This is the part of the API the code uses.
declare module "axios-retry" {
  import type { AxiosInstance, AxiosStatic } from "axios";

  interface AxiosRetryConfig {
    retries?: number;
    retryDelay?: (retryCount: number, error: unknown) => number;
    retryCondition?: (error: unknown) => boolean | Promise<boolean>;
    shouldResetTimeout?: boolean;
  }

  interface AxiosRetry {
    (axios: AxiosStatic | AxiosInstance, config?: AxiosRetryConfig): void;
    exponentialDelay(retryNumber?: number): number;
  }

  const axiosRetry: AxiosRetry;
  export default axiosRetry;
}
