import { Provider } from "react-redux";
import { ChakraProvider } from "@chakra-ui/react";
import { store } from "~/redux/store";

import { ConfigContextProvider, AppApolloProvider } from "~/provider";

import { system } from "~/theme";
import { Toaster } from "~/components/chakra/toaster";

export const WrapWithProviders = ({
  children,
}: {
  children: React.ReactNode;
}) => {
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
