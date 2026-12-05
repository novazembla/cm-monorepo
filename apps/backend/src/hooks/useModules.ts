import type { AppModule } from "~/types";
import { useTypedSelector } from ".";

export const useModules = (): Record<string, AppModule> => {
  const { modules } = useTypedSelector(({ modules }) => modules);

  return modules;
};
