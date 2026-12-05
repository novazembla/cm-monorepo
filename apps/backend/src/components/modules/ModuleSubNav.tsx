import type { MouseEventHandler } from "react";
import {
  Box,
  Flex,
  Heading,
  Link,
  HStack,
  Button,
  Icon,
} from "@chakra-ui/react";
import { NavLink } from "react-router";
import { MdChevronRight } from "react-icons/md";
import type { ModuleAccessRules } from "~/types";
import { useAbility, abilityAllows, useAuthentication } from "~/hooks";
interface BreadcrumbElement {
  title: string | React.ReactNode;
  path?: string;
}

export interface ButtonListElementLink extends ModuleAccessRules {
  label: string;
  to?: string;
  as?: React.ReactNode;
  targetBlank?: boolean;
  isDisabled?: boolean;
  type: "back" | "navigation" | "link";
}

export interface ButtonListElementHtmlLink extends ModuleAccessRules {
  label: string;
  href: string;
  as?: React.ReactNode;
  targetBlank?: boolean;
  isDisabled?: boolean;
  type: "link";
}

export interface ButtonListElementSubmit extends ModuleAccessRules {
  label: string;
  isLoading: boolean;
  isDisabled?: boolean;
  type: "submit";
}

export interface ButtonListElementButton extends ModuleAccessRules {
  label: string;
  isLoading: boolean;
  isDisabled?: boolean;
  onClick: MouseEventHandler;
  type: "button";
}

export type ButtonListElement =
  | ButtonListElementHtmlLink
  | ButtonListElementLink
  | ButtonListElementSubmit
  | ButtonListElementButton;

export const ModuleSubNav = ({
  breadcrumb,
  buttonList,
  children,
}: {
  breadcrumb: BreadcrumbElement[];
  buttonList?: ButtonListElement[];
  children?: React.ReactNode;
}) => {
  // TODO: improve look on mobile
  const [appUser] = useAuthentication();
  const ability = useAbility();

  let permissisionedButtonList: React.ReactNode[] = [];

  if (Array.isArray(buttonList) && buttonList.length) {
    permissisionedButtonList = buttonList.reduce(
      (pButtonList, button: ButtonListElement, index) => {
        if (button.userIs && !appUser?.has(button.userIs)) return pButtonList;

        if (button.userCan && !appUser?.can(button.userCan)) return pButtonList;

        if (button.userMay && !abilityAllows(ability, button.userMay))
          return pButtonList;

        const key = `bl-${index}`;
        let b: React.ReactNode = null;

        switch (button.type) {
          case "link":
            b = (
              <Button
                key={key}
                asChild
                disabled={button.isDisabled}
                color="white !important"
                textDecoration="none !important"
                pointerEvents={button.isDisabled ? "none" : undefined}
              >
                <a
                  href={"href" in button ? button.href : undefined}
                  target={button.targetBlank ? "_blank" : undefined}
                  rel={button.targetBlank ? "no-referrer" : undefined}
                >
                  {button?.label}
                </a>
              </Button>
            );
            break;

          case "navigation":
          case "back":
            b = (
              <Button
                key={key}
                asChild
                colorPalette={button.type === "back" ? "gray" : undefined}
                disabled={button.isDisabled}
              >
                <NavLink to={button.to ?? ""}>{button?.label}</NavLink>
              </Button>
            );
            break;

          case "submit":
            b = (
              <Button
                key={key}
                type="submit"
                loading={button.isLoading}
                disabled={button.isDisabled}
              >
                {button?.label}
              </Button>
            );
            break;

          case "button":
            b = (
              <Button
                key={key}
                onClick={button.onClick}
                loading={button.isLoading}
                disabled={button.isDisabled}
              >
                {button?.label}
              </Button>
            );
            break;
        }

        pButtonList.push(b);
        return pButtonList;
      },
      [] as React.ReactNode[]
    );
  }

  return (
    <Box
      layerStyle="pageContainerWhite"
      mb={{ base: 3, tw: 4 }}
      position="sticky"
      top={{ base: "48px", tw: "70px" }}
      zIndex="1002"
    >
      <Flex
        justifyContent="space-between"
        alignItems={{ base: "flex-start", mw: "center" }}
        direction={{ base: "column", mw: "row" }}
      >
        <Heading as="h2" fontSize={{ base: "md", t: "2xl" }}>
          {breadcrumb.map((element, index) => {
            if (index < breadcrumb.length - 1) {
              return (
                <span key={`${element?.path ?? ""}|${element?.title}-s`}>
                  {element?.path ? (
                    <Link
                      color="var(--chakra-colors-gray-600) !important"
                      _hover={{ color: "#000 !important" }}
                      asChild
                    >
                      <NavLink to={element?.path}>{element?.title}</NavLink>
                    </Link>
                  ) : (
                    element?.title
                  )}

                  <Icon fontSize="1.2em" mt="-0.1em" asChild>
                    <MdChevronRight />
                  </Icon>
                </span>
              );
            }
            return (
              <span key={`${element?.path ?? ""}|${element?.title}-sep`}>
                {element?.title}
              </span>
            );
          })}
        </Heading>
        <Box>
          {permissisionedButtonList && permissisionedButtonList.length > 0 && (
            <HStack gap="2">{permissisionedButtonList}</HStack>
          )}

          {children}
        </Box>
      </Flex>
    </Box>
  );
};

/*
Examples
const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
    },
    {
      type: "navigation",
      to: moduleRootPath,
      label: t("module.button.cancel", "Cancel"),
    },
    {
      type: "submit",
      isLoading: isSubmitting,
      label: t("module.button.update", "Update"),
    },
    {
      type: "button",
      isLoading: isSubmitting,
      onClick: () => _____ ,
      label: "button test",
    },
  ];
*/
