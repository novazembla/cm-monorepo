import { useTranslation } from "react-i18next";
import { Button, HStack } from "@chakra-ui/react";
import { useConfig, storeLanguage } from "~/hooks";

export const InlineLanguageButtons = () => {
  const config = useConfig();
  const { i18n } = useTranslation();
  return (
    <HStack gap="2">
      {config.activeLanguages &&
        config.activeLanguages.map((lang) => (
          <Button
            key={lang}
            size="sm"
            onClick={() => {
              storeLanguage(lang);
              i18n.changeLanguage(lang);
            }}
            disabled={i18n.language === lang}
            textTransform="uppercase"
          >
            {lang}
          </Button>
        ))}
    </HStack>
  );
};
