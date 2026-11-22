import React from "react";
import { Provider } from "react-redux";
import { ChakraProvider } from "@chakra-ui/react";
import { ThemeProvider } from "styled-components";
import { store } from "~/redux/store";

import { ConfigContextProvider, AppApolloProvider } from "~/provider";

import { system, styledComponentsTheme } from "~/theme";
import { Toaster } from "~/components/chakra/toaster";

const WrapWithProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <ConfigContextProvider>
      <ChakraProvider value={system}>
        <ThemeProvider theme={styledComponentsTheme}>
          <Provider store={store}>
            <AppApolloProvider>{children}</AppApolloProvider>
          </Provider>
        </ThemeProvider>
        <Toaster />
      </ChakraProvider>
    </ConfigContextProvider>
  );
};

export default WrapWithProviders;
