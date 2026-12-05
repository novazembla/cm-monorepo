import { chakra, Flex } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MdHideImage, MdImage } from "react-icons/md";

import type { AdminTableCellProps, AdminTableRow } from "./AdminTable";

type CellOwner = { id?: number; firstName?: string; lastName?: string };

const firstLetter = (name: string | undefined) =>
  (
    Array.from((name ?? "").trim().normalize("NFC"))[0] ?? ""
  ).toLocaleUpperCase();

const ownerFullName = (owner: CellOwner | null | undefined) =>
  [owner?.firstName, owner?.lastName]
    .map((name) => (name ?? "").trim())
    .filter(Boolean)
    .join(" ");

// First letter of the first name plus first letter of the last name, in capitals.
const ownerInitials = (owner: CellOwner | null | undefined) =>
  `${firstLetter(owner?.firstName)}${firstLetter(owner?.lastName)}`;

// The owner's initials (full name on hover and as accessible name) and an icon that says
// whether the row has a hero image. Used by the Events, Locations, Tours and Pages lists.
export const OwnerImageCell = (cell: AdminTableCellProps) => {
  const { t } = useTranslation();
  const row = cell.row.original as AdminTableRow & {
    owner?: CellOwner | null;
    heroImage?: { id?: number } | null;
  };
  const fullName = ownerFullName(row.owner);
  const initials = ownerInitials(row.owner);
  const hasHeroImage = !!row.heroImage?.id;
  const imageLabel = hasHeroImage
    ? t("table.cell.heroImageSet", "Hero image set")
    : t("table.cell.noHeroImage", "No hero image");

  return (
    <Flex alignItems="center" gap="2">
      {initials ? (
        <chakra.span
          role="img"
          aria-label={fullName}
          title={fullName}
          fontWeight="semibold"
        >
          {initials}
        </chakra.span>
      ) : (
        <chakra.span>–</chakra.span>
      )}
      <chakra.span
        role="img"
        aria-label={imageLabel}
        title={imageLabel}
        display="inline-flex"
        fontSize="xl"
        color={hasHeroImage ? "teal.500" : "gray.400"}
      >
        {hasHeroImage ? (
          <MdImage aria-hidden="true" />
        ) : (
          <MdHideImage aria-hidden="true" />
        )}
      </chakra.span>
    </Flex>
  );
};
