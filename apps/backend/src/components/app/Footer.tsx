import { useSettings } from "~/hooks";

import { isEmptyHtml } from "~/utils";
import { SanitizedHtml } from "~/components/ui/SanitizedHtml";

export const Footer = () => {
  const settings = useSettings();

  if (!settings.contactInfo || isEmptyHtml(settings.contactInfo)) return null;

  return <SanitizedHtml textAlign="center" html={settings.contactInfo} />;
};
