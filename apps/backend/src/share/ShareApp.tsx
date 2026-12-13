import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Provider } from "react-redux";
import {
  ChakraProvider,
  Box,
  Button,
  Flex,
  Heading,
  Text,
} from "@chakra-ui/react";
import { ApolloProvider } from "@apollo/client/react";
import type { ApolloClient } from "@apollo/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { useTranslation } from "react-i18next";

import "@fontsource/raleway/400.css";
import "@fontsource/raleway/700.css";
import "@fontsource/open-sans/400.css";
import "@fontsource/open-sans/400-italic.css";
import "@fontsource/open-sans/700.css";
import "@fontsource/open-sans/700-italic.css";

import { ConfigContextProvider } from "~/provider";
import { SettingsLoader } from "~/components/app/SettingsLoader";
import { LoadingIcon } from "~/components/ui/LoadingIcon";
import { FixedLanguageButtons } from "~/components/ui/FixedLanguageButtons";
import { Toaster } from "~/components/chakra/toaster";
import { getAppConfig } from "~/config";
import { system } from "~/theme";

import { ShareModeContext, type ShareMode } from "./ShareModeContext";
import { createShareClient } from "./shareClient";
import { createShareSession, type ShareSession } from "./shareSession";
import { createShareStore } from "./shareStore";

const LocationsUpdate = lazy(() =>
  import("~/modules/Locations/Update").then((m) => ({
    default: m.LocationsUpdate,
  }))
);
const EventsUpdate = lazy(() =>
  import("~/modules/Events/Update").then((m) => ({ default: m.EventsUpdate }))
);

const readLinkToken = (): string | null =>
  window.location.hash.replace(/^#/, "") || null;

/** The link token leaves the address bar and the history entry: the entry is replaced, not added to. */
const forgetLinkToken = () => {
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}`
  );
};

/** A page with a heading, a text and, when given, a button. */
const NoticePage = ({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action?: { label: string; onClick: () => void };
}) => (
  <Box maxW="40em" mx="auto" px="4" py="16" textAlign="center">
    <Heading as="h1" fontSize={{ base: "3xl", t: "4xl" }} mb="6">
      CultureMap
    </Heading>
    <Heading as="h2" fontSize="2xl" mb="3">
      {title}
    </Heading>
    <Text mb="6">{text}</Text>
    {action && <Button onClick={action.onClick}>{action.label}</Button>}
    <FixedLanguageButtons />
  </Box>
);

const ShareHeader = () => {
  const { t } = useTranslation();
  return (
    <Box
      as="header"
      m="0"
      pr={{ base: 3, tw: 4 }}
      pl={{ base: 3, tw: 4 }}
      position="fixed"
      w="100%"
      top="0"
      minH="40px"
      zIndex="overlay"
      bg="white"
      shadow="md"
    >
      {/* same padding and row height (the avatar size) as the admin header, so both headers are as high and the logo sits in the same place */}
      <Flex
        alignItems="center"
        justifyContent="space-between"
        gap="6"
        p={{ base: 2, tw: 3 }}
        minH={{ base: "32px", tw: "48px" }}
        boxSizing="content-box"
      >
        <Heading
          as="p"
          ml="2"
          mb="0"
          fontSize={{ base: "2xl", tw: "38px" }}
          color="wine.600"
        >
          CultureMap
        </Heading>
        <Text
          fontSize={{ base: "xs", tw: "sm" }}
          lineHeight={{ base: "1.2", tw: "inherit" }}
          color="gray.700"
        >
          {t(
            "share.mode.header.hint",
            "You are editing through an edit link. Saved changes are checked before they go online."
          )}
        </Text>
      </Flex>
    </Box>
  );
};

/** The edit form of the one record, with nothing around it: no menu, no lists, no other screens. */
const ShareReady = ({
  session,
  subject,
  recordId,
}: {
  session: ShareSession;
  subject: "Location" | "Event";
  recordId: number;
}) => {
  const [store] = useState(createShareStore);
  const mode = useMemo<ShareMode>(
    () => ({
      subject,
      recordId,
      getToken: session.getToken,
      ensureFresh: session.ensureFresh,
    }),
    [session, subject, recordId]
  );

  return (
    <Provider store={store}>
      <ShareModeContext.Provider value={mode}>
        <SettingsLoader />
        <ShareHeader />
        <Box pt={{ base: "3rem", tw: "4.5rem" }} px={{ base: 3, tw: 4 }}>
          <Suspense fallback={<LoadingIcon type="full" size={120} />}>
            {subject === "Location" ? <LocationsUpdate /> : <EventsUpdate />}
          </Suspense>
        </Box>
      </ShareModeContext.Provider>
    </Provider>
  );
};

/** Starts the session and shows what its state calls for. */
export const ShareRoot = ({ session }: { session: ShareSession }) => {
  const { t } = useTranslation();
  const [linkToken] = useState(readLinkToken);
  const state = useSyncExternalStore(session.subscribe, session.getState);

  useEffect(() => {
    void session.open(linkToken).then(() => {
      // a failed request (no answer of the API) keeps the link in the address, so a reload can try again
      if (session.getState().status !== "failed") forgetLinkToken();
    });
  }, [session, linkToken]);

  if (state.status === "loading")
    return <LoadingIcon type="light" size={120} />;

  if (state.status === "ready" && state.subject && state.recordId)
    return (
      <ShareReady
        session={session}
        subject={state.subject}
        recordId={state.recordId}
      />
    );

  if (state.status === "invalid")
    return (
      <NoticePage
        title={t("share.mode.invalid.title", "This link does not work")}
        text={t(
          "share.mode.invalid.text",
          "The edit link has expired, was withdrawn or is not known. Please ask the person who sent it for a new link."
        )}
      />
    );

  if (state.status === "failed")
    return (
      <NoticePage
        title={t("share.mode.failed.title", "The page could not be opened")}
        text={t(
          "share.mode.failed.text",
          "The connection to CultureMap failed. Please check your connection and try again."
        )}
        action={{
          label: t("share.mode.failed.retry", "Try again"),
          onClick: () => window.location.reload(),
        }}
      />
    );

  if (state.status === "replaced")
    return (
      <NoticePage
        title={t("share.mode.replaced.title", "This link was replaced")}
        text={t(
          "share.mode.replaced.text",
          "Another edit link was opened in this browser and replaced this one. Open your link again to continue."
        )}
      />
    );

  return (
    <NoticePage
      title={t("share.mode.ended.title", "Your editing session has ended")}
      text={t(
        "share.mode.ended.text",
        "The edit link is no longer valid. Changes you saved are kept. Please ask the person who sent the link for a new one."
      )}
    />
  );
};

/** The providers of the share page: its own Apollo client, and no admin store or session. */
export const ShareProviders = ({
  client,
  children,
}: {
  client: ApolloClient;
  children: React.ReactNode;
}) => (
  <ConfigContextProvider>
    <ChakraProvider value={system}>
      <ApolloProvider client={client}>{children}</ApolloProvider>
      <Toaster />
    </ChakraProvider>
  </ConfigContextProvider>
);

/** The edit link page (`/share#<token>`). */
export const ShareApp = () => {
  const [parts] = useState(() => {
    const config = getAppConfig();
    const session = createShareSession(config.apiGraphQLUrl as string);
    return {
      config,
      session,
      client: createShareClient(config, session),
      router: createBrowserRouter([
        { path: "*", element: <ShareRoot session={session} /> },
      ]),
    };
  });

  return (
    <ShareProviders client={parts.client}>
      <meta charSet="utf-8" />
      <title>{parts.config.appName}</title>
      <RouterProvider router={parts.router} useTransitions={false} />
    </ShareProviders>
  );
};
