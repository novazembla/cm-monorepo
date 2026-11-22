import type { ModuleAccessRules } from "~/types";

export const dashboadModuleAccessRules: ModuleAccessRules = {
  userCan: "accessAsAuthenticatedUser",
};
export const profileModuleAccessRules: ModuleAccessRules = {
  userCan: "profileUpdate",
};
export const taxonomiesModuleAccessRules: ModuleAccessRules = {
  userCan: "taxRead",
};
export const usersModuleAccessRules: ModuleAccessRules = {
  userCan: "userRead",
};
export const pagesModuleAccessRules: ModuleAccessRules = {
  userCan: "pageReadOwn",
};
export const settingsModuleAccessRules: ModuleAccessRules = {
  userCan: "settingRead",
};
export const locationsModuleAccessRules: ModuleAccessRules = {
  userCan: "locationReadOwn",
};
export const eventsModuleAccessRules: ModuleAccessRules = {
  userCan: "eventReadOwn",
};
export const toursModuleAccessRules: ModuleAccessRules = {
  userCan: "tourReadOwn",
};

type ContentSubjectName = "Event" | "Location" | "Tour" | "Page";

/** The import screens: for those who may update every record of the type (editors and above). */
export const importAccessRules = (
  type: "event" | "location" | "tour" | "page"
): ModuleAccessRules => ({
  userMay: { action: "read", subject: "DataImport", record: { type } },
});

/**
 * The Cancel button of a Create or Update screen: shown to everyone who may open the screen,
 * the owner of the loaded record included.
 */
export const backButtonAccessRules = (
  subject: ContentSubjectName,
  record?: Record<string, unknown> | null
): ModuleAccessRules => ({ userMay: { action: "read", subject, record } });

/** The submit button of an Update screen: the loaded record decides (an owner may save their own). */
export const updateButtonAccessRules = (
  subject: ContentSubjectName,
  record?: Record<string, unknown> | null,
  requireRecord = false
): ModuleAccessRules => ({
  userMay: { action: "update", subject, record, requireRecord },
});
