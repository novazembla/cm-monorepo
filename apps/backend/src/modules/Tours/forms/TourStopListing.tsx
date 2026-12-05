import {
  Box,
  Heading,
  Icon,
  IconButton,
  chakra,
  Flex,
  Table,
  HStack,
  Button,
} from "@chakra-ui/react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MultiLangValue, SortableList } from "~/components/ui";
import { useRouter } from "~/hooks";
import { moduleRootPath } from "../moduleConfig";
import { HiOutlineTrash } from "react-icons/hi";
import { FiEdit } from "react-icons/fi";
import { GrDrag } from "react-icons/gr";
import type { MultiLangText } from "~/types/gql";

type TourStopListed = { id: number; title: MultiLangText; number: number };

/** A row of the sortable list of tour stops. */
export type TourStopListItem = {
  id: string;
  tourStopId: number;
  currentNumber: number;
  content: (position: { index: number }) => ReactNode;
};

export const TourStopListing = ({
  tourStops,
  onSortUpdate,
  onStopDelete,
}: {
  tourStops: TourStopListed[];
  onSortUpdate: (items: TourStopListItem[]) => void | Promise<void>;
  onStopDelete: (id: number) => void;
}) => {
  const { t } = useTranslation();
  const router = useRouter();

  let stops: TourStopListItem[] = Array.isArray(tourStops)
    ? tourStops.map((stop) => {
        return {
          id: `stop-${stop.id}`,
          tourStopId: stop.id,
          currentNumber: stop.number,
          content: ({ index }: { index: number }) => (
            <Flex
              w="100%"
              borderTop="1px solid"
              borderColor="gray.600"
              justifyContent="space-between"
              py="2"
              alignItems="center"
              bg="white"
            >
              <chakra.span w="60px" pl="0">
                <Icon w="5" height="5" mr="1" asChild>
                  <GrDrag />
                </Icon>
              </chakra.span>
              <chakra.span w="120px" pl="0" className="number">
                {index + 1}
              </chakra.span>
              <chakra.span pl="0" flexGrow={10}>
                <MultiLangValue json={stop.title} />
              </chakra.span>
              <Box w="150px" px="0">
                <Flex justifyContent="center">
                  <HStack mx="auto">
                    <IconButton
                      aria-label={t(
                        "module.tour.table.tourstops.delete",
                        "Delete tour stop"
                      )}
                      fontSize="xl"
                      colorPalette="red"
                      variant="outline"
                      onClick={() => {
                        onStopDelete(stop.id);
                      }}
                    >
                      <HiOutlineTrash />
                    </IconButton>

                    <IconButton
                      aria-label={t(
                        "module.tour.table.tourstops.update",
                        "Update tour stop"
                      )}
                      variant="outline"
                      fontSize="xl"
                      onClick={() => {
                        router.push(
                          `${moduleRootPath}/${router.query.tourId}/update/${stop.id}/`
                        );
                      }}
                    >
                      <FiEdit />
                    </IconButton>
                  </HStack>
                </Flex>
              </Box>
            </Flex>
          ),
        };
      })
    : [];

  stops = stops.sort((a, b) => {
    if (a.currentNumber > b.currentNumber) return 1;
    if (a.currentNumber < b.currentNumber) return -1;

    return 0;
  });

  return (
    <Box>
      <Heading as="h2" mb="3" mt="10">
        {t("module.tour.heading.tourStops", "Tour stops")}
      </Heading>
      <Table.Root position="relative" w="100%">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader w="30px"></Table.ColumnHeader>

            <Table.ColumnHeader
              w="120px"
              pl="0"
              borderColor="gray.300"
              fontSize="md"
              color="gray.800"
            >
              {t("module.tour.table.tourstops.number", "Number")}
            </Table.ColumnHeader>
            <Table.ColumnHeader
              pl="0"
              borderColor="gray.300"
              fontSize="md"
              color="gray.800"
            >
              {t("module.tour.table.tourstops.title", "Title")}
            </Table.ColumnHeader>
            <Table.ColumnHeader
              w="150px"
              textAlign="center"
              px="0"
              borderColor="gray.300"
              fontSize="md"
              color="gray.800"
              _last={{
                position: "sticky",
                right: 0,
                p: 0,
                "& > div": {
                  p: 4,
                  h: "100%",
                  bg: "rgba(255,255,255,0.9)",
                },
              }}
            >
              {t("table.label.actions", "Actions")}
            </Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
      </Table.Root>
      {stops.length === 0 && (
        <Table.Root>
          <Table.Body>
            <Table.Row>
              <Table.Cell pl="0" colSpan={4}>
                {t(
                  "module.tour.table.tourstops.empty",
                  "This tour has currently no stops."
                )}
              </Table.Cell>
            </Table.Row>
          </Table.Body>
        </Table.Root>
      )}

      {stops.length > 0 && (
        <Box borderBottom="1px solid" borderColor="gray.600">
          <SortableList items={stops} onSortUpdate={onSortUpdate} />
        </Box>
      )}
      <Box px="0" pt="4">
        <Button
          onClick={() => {
            router.push(`${moduleRootPath}/${router.query.tourId}/create`);
          }}
        >
          {t("module.tour.table.tourstops.button.add", "Add tour stop")}
        </Button>
      </Box>
    </Box>
  );
};
