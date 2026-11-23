import React from "react";
import { config } from "~/config";
import { ConfigContext } from "./ConfigContext";

// context provider
export const ConfigContextProvider = ({ children }: {
  children: React.ReactNode
}) => {
  return (
    <ConfigContext.Provider value={config}>
      {children}
    </ConfigContext.Provider>
  );
};
