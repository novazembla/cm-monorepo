import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";

import { HiOutlineLogout } from "react-icons/hi";
import { CgProfile } from "react-icons/cg";

import {
  Heading,
  Grid,
  Link,
  Avatar,
  Box,
  Icon,
  Menu,
  useMediaQuery,
} from "@chakra-ui/react";

import { useAuthLogoutMutation } from "~/hooks/mutations";
import { LOCK_WAIT_LIMIT_MS, withRefreshLock } from "~/services/sessionShare";
import { useAuthentication } from "~/hooks";

const menuLinkStyling = {
  bg: "#fff",
  color: "wine.500",
};

export const Header = (/* props */) => {
  const navigate = useNavigate();
  const [logoutMutation] = useAuthLogoutMutation();
  const [appUser, { logoutAndRedirect }] = useAuthentication();
  const { t } = useTranslation();
  // the first entry is highlighted when the menu opens, as the menu always did
  const [highlighted, setHighlighted] = useState<string | null>(null);

  const onLogoutClick = async () => {
    if (appUser) {
      try {
        // takes its turn: a refresh of another tab in flight would answer after the logout and start a new session
        await withRefreshLock(() => logoutMutation(appUser.id), {
          maxWaitMs: LOCK_WAIT_LIMIT_MS,
        });
      } catch (err) {
        // do nothing
      }
      await logoutAndRedirect();
    }
  };

  const [tw] = useMediaQuery(["(min-width: 55em)"]);

  const fullName = `${appUser?.firstName ?? "User"} ${
    appUser?.lastName ?? "Profile"
  }`;
  const avatarSize = tw ? "md" : "sm";
  const showLogo = tw ? "block" : "none";

  return (
    <Box
      m="0"
      pr={{ base: 3, tw: 4 }}
      pl={{ base: 3, tw: 4 }}
      position="fixed"
      w="100%"
      h="auto"
      top="0"
      minH="40px"
      zIndex="overlay"
      bg="white"
      shadow="md"
    >
      <Grid
        bg="white"
        gap={6}
        templateColumns={{ base: "32px 1fr 32px", tw: "260px 1fr 48px" }}
        alignItems="center"
        p={{ base: 2, tw: 3 }}
      >
        <Box>
          <Heading as="h2" ml="2" fontSize="38px">
            <Link
              display={showLogo}
              color="wine.600"
              _hover={{ color: "wine.800" }}
              textDecoration="none !important"
              asChild
            >
              <NavLink end to="/locations">
                CultureMap
              </NavLink>
            </Link>
          </Heading>
        </Box>
        <Box w="200px" h="32px"></Box>

        <Menu.Root
          highlightedValue={highlighted}
          onHighlightChange={(details) =>
            setHighlighted(details.highlightedValue)
          }
          onOpenChange={(details) =>
            setHighlighted(details.open ? "item-0" : null)
          }
          positioning={{
            offset: { mainAxis: tw ? -20 : -10, crossAxis: -20 },
            placement: "bottom-start",
          }}
        >
          <Menu.Trigger aria-label={fullName}>
            <Avatar.Root
              role="img"
              aria-label={fullName}
              bg="wine.500"
              color="white"
              size={avatarSize}
              _hover={{ bg: "wine.800" }}
            >
              <Avatar.Fallback name={fullName} />
            </Avatar.Root>
          </Menu.Trigger>
          <Menu.Positioner>
            <Menu.Content
              shadow="lg"
              bg="white"
              borderRadius="lg"
              fontSize="lg"
            >
              <Menu.Item
                value="item-0"
                gap="2"
                onSelect={() => void navigate("/profile")}
                _hover={menuLinkStyling}
                _highlighted={menuLinkStyling}
                _focus={menuLinkStyling}
              >
                <Icon fontSize="lg" transform="translateY(-2px)" asChild>
                  <CgProfile />
                </Icon>
                {t("avatar.menu.myprofile", "My profile")}
              </Menu.Item>
              <Menu.Item
                value="item-1"
                gap="2"
                onSelect={onLogoutClick}
                _hover={menuLinkStyling}
                _highlighted={menuLinkStyling}
                _focus={menuLinkStyling}
              >
                <Icon mt="-1" fontSize="lg" asChild>
                  <HiOutlineLogout />
                </Icon>
                {t("avatar.menu.logout", "Logout")}
              </Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Menu.Root>
      </Grid>
    </Box>
  );
};
