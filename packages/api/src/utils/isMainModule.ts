import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const isMainModule = (metaUrl: string) => {
  try {
    return (
      !!process.argv[1] &&
      realpathSync(process.argv[1]) === realpathSync(fileURLToPath(metaUrl))
    );
  } catch {
    return false;
  }
};
