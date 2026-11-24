import { Context, createContext } from "react";
import { config, AppConfig } from "~/config";

// create context
export const ConfigContext: Context<AppConfig> =
  createContext<AppConfig>(config);
