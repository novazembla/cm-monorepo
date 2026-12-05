import { userProfileReadQueryGQL } from "@culturemap/core";

import { useQuery } from "@apollo/client/react";
import { Stat, Box, Grid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { moduleRootPath } from "./moduleConfig";
import { useAuthentication, useConfig } from "~/hooks";
import { ApiImage } from "~/components/ui";
import type { UserProfileQueryResult } from "./forms";

export const ProfileIndex = () => {
  const config = useConfig();
  const [appUser] = useAuthentication();
  const { t } = useTranslation();

  const { data, loading, error } = useQuery<UserProfileQueryResult>(
    userProfileReadQueryGQL,
    {
      variables: {
        id: appUser?.id ?? 0,
        scope: config.scope,
      },
    }
  );

  const breadcrumb = [
    {
      path: moduleRootPath,
      title: t("module.profile.title", "Profile"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "navigation",
      to: "/profile/update",
      label: t("module.profile.button.update", "Update profile"),
      userCan: "profileUpdate",
    },
    {
      type: "navigation",
      to: "/profile/password",
      label: t("module.profile.button.updatepassword", "Update password"),
      userCan: "profileUpdate",
    },
  ];

  const { firstName, lastName, email, emailVerified, profileImage } =
    data?.userProfileRead ?? {};

  const columns = config.enableProfilePicture
    ? { base: "100%", t: "max(20%, 250px) 1fr" }
    : "100%";
  const rows = config.enableProfilePicture
    ? { base: "auto 1fr", t: "auto" }
    : "auto";
  return (
    <>
      <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
      <ModulePage isLoading={loading} isError={!!error}>
        {firstName && (
          <Grid
            templateColumns={columns}
            templateRows={rows}
            gap={{ base: "6", s: "8" }}
          >
            {config.enableProfilePicture && (
              <Box w={{ base: "50%", t: "auto" }}>
                <ApiImage
                  id={profileImage?.id}
                  status={profileImage?.status}
                  meta={profileImage?.meta}
                  forceAspectRatioPB={133.33}
                  showPlaceholder
                  alt={`${firstName} ${lastName}`}
                  sizes="(min-width: 45em) 20vw, 95vw"
                  placeholder={t(
                    "module.profile.image.placeholder",
                    "No profile picture uploaded"
                  )}
                />
              </Box>
            )}
            <Box>
              <Stat.Root mb="4">
                <Stat.Label fontSize="md">
                  {t("module.profile.data.title.fullname", "Name")}
                </Stat.Label>
                <Stat.ValueText textTransform="capitalize" mt="-1">
                  {firstName} {lastName}
                </Stat.ValueText>
              </Stat.Root>

              <Stat.Root mb="4">
                <Stat.Label fontSize="md">
                  {t("module.profile.data.title.email", "Email address")}
                </Stat.Label>
                <Stat.ValueText mt="-1">{email}</Stat.ValueText>
              </Stat.Root>

              <Stat.Root mb="4">
                <Stat.Label fontSize="md">
                  {t(
                    "module.profile.data.title.emailverificationstatus.status",
                    "Email verification status"
                  )}
                </Stat.Label>
                <Stat.ValueText mt="-1">
                  {emailVerified
                    ? t(
                        "module.profile.data.title.emailverificationstatus.verified",
                        "You've verified your email address"
                      )
                    : t(
                        "module.profile.data.title.emailverificationstatus.notverified",
                        "You've not verified your email address. Check your inbox!"
                      )}
                </Stat.ValueText>
              </Stat.Root>
            </Box>
          </Grid>
        )}
      </ModulePage>
    </>
  );
};
