import React from "react";
import { Provider } from "react-redux";
import { ChakraProvider } from "@chakra-ui/react";
import { store } from "~/redux/store";

import { ConfigContextProvider, AppApolloProvider } from "~/provider";

import { system } from "~/theme";
import { Toaster } from "~/components/chakra/toaster";

const WrapWithProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <ConfigContextProvider>
      <ChakraProvider value={system}>
        <Provider store={store}>
          <AppApolloProvider>{children}</AppApolloProvider>
        </Provider>
        <Toaster />
      </ChakraProvider>
    </ConfigContextProvider>
  );
};

export default WrapWithProviders;
