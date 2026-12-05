import DOMPurify from "dompurify";
import { Box, type BoxProps } from "@chakra-ui/react";

/**
 * Renders HTML that comes from settings. Scripts, event-handler attributes and javascript:
 * links are removed first; links and basic formatting stay. `target` is kept because the
 * text editor writes links that open in a new tab.
 */
export const SanitizedHtml = ({
  html,
  ...boxProps
}: { html: string } & Omit<BoxProps, "children">) => (
  <Box
    {...boxProps}
    // biome-ignore lint/security/noDangerouslySetInnerHtml: the HTML is sanitised with DOMPurify right here
    dangerouslySetInnerHTML={{
      __html: DOMPurify.sanitize(html, { ADD_ATTR: ["target"] }),
    }}
  />
);
