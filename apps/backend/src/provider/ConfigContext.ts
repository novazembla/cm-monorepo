import { type Context, createContext } from "react";
import { config, type AppConfig } from "~/config";

// create context
export const ConfigContext: Context<AppConfig> =
  createContext<AppConfig>(config);
