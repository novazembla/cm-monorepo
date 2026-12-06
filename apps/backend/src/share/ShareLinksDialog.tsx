import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Clipboard,
  Dialog,
  Field,
  Flex,
  Heading,
  Input,
  InputGroup,
  IconButton,
  Portal,
  Table,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { useMutation, useQuery } from "@apollo/client/react";
import { useTranslation } from "react-i18next";
import { HiOutlineTrash } from "react-icons/hi";

import { ConfirmDialog } from "~/components/ui/ConfirmDialog";
import { SingleDatePicker } from "~/components/forms/SingleDatePicker";
import { TextErrorMessage } from "~/components/forms/TextErrorMessage";
import { withGraphQLErrors } from "~/utils/mutationResult";

import type { ShareSubject } from "./ShareModeContext";
import {
  defaultExpiryDay,
  expiryDayRange,
  expiryOfDay,
  shareLinkCreateMutationGQL,
  shareLinkRevokeMutationGQL,
  shareLinksQueryGQL,
  dayValue,
  type ShareLinkCreatedData,
  type ShareLinkData,
} from "./shareLinkOperations";

const NOTE_MAX = 200;

// kept apart from the call: a literal with the app's own breakpoint names fails the breakpoint typing
const sizeByBreakpoint = { base: "full", t: "xl" } as const;

// the day as the picker's Date at local midnight
const dateOfDay = (value: string) => {
  const [year, month, date] = value.split("-").map(Number);
  return new Date(year, month - 1, date);
};

const useDateTime = () => {
  const { i18n } = useTranslation();
  return (value: string | null | undefined, none = "–") =>
    value
      ? new Date(value).toLocaleString(i18n.language, {
          dateStyle: "short",
          timeStyle: "short",
        })
      : none;
};

/**
 * The edit links of one location or event: make a link (with an expiry and a note), copy it and
 * revoke the open ones. A link's address is shown once, when it is made.
 */
export const ShareLinksDialog = ({
  subject,
  id,
  isOpen,
  onClose,
}: {
  subject: ShareSubject;
  id: number;
  isOpen: boolean;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const formatDateTime = useDateTime();
  const size = useBreakpointValue(sizeByBreakpoint);
  // the calendar opens when its field gets the focus: the dialog starts on the note instead
  const initialFocus = useRef<HTMLInputElement>(null);
  const dialogContent = useRef<HTMLDivElement>(null);

  const [day, setDay] = useState(() => defaultExpiryDay());
  const [dayTouched, setDayTouched] = useState(false);
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<ShareLinkCreatedData | null>(null);
  const [failed, setFailed] = useState(false);
  const [revoking, setRevoking] = useState<ShareLinkData | null>(null);

  const { data, refetch } = useQuery<{ shareLinks: ShareLinkData[] }>(
    shareLinksQueryGQL,
    { variables: { subject, id }, skip: !isOpen }
  );
  const [createMutation, createState] = useMutation<{
    shareLinkCreate: ShareLinkCreatedData;
  }>(shareLinkCreateMutationGQL, { fetchPolicy: "no-cache" });
  const [revokeMutation, revokeState] = useMutation<{
    shareLinkRevoke: { result: boolean };
  }>(shareLinkRevokeMutationGQL);

  // a dialog that opens again starts from the defaults
  useEffect(() => {
    if (isOpen) return;
    setDay(defaultExpiryDay());
    setDayTouched(false);
    setNote("");
    setCreated(null);
    setFailed(false);
    setRevoking(null);
  }, [isOpen]);

  const range = expiryDayRange();
  const dayValid = day >= range.min && day <= range.max;
  const busy = createState.loading;
  const links = data?.shareLinks ?? [];

  // the address is in the answer of the mutation only: it is read here, once
  const create = async () => {
    setFailed(false);
    try {
      const result = withGraphQLErrors(
        await createMutation({
          variables: {
            subject,
            id,
            expiresAt: dayTouched ? expiryOfDay(day).toISOString() : undefined,
            note: note.trim() || undefined,
          },
        })
      );
      if (result.errors || !result.data?.shareLinkCreate) {
        setFailed(true);
        return;
      }
      setCreated(result.data.shareLinkCreate);
      setDay(dayValue(new Date(result.data.shareLinkCreate.link.expiresAt)));
      await refetch();
    } catch {
      setFailed(true);
    }
  };

  const revoke = async () => {
    const link = revoking;
    if (!link) return;
    setFailed(false);
    try {
      const result = withGraphQLErrors(
        await revokeMutation({ variables: { id: link.id } })
      );
      if (result.errors || !result.data?.shareLinkRevoke?.result)
        setFailed(true);
      else if (created?.link.id === link.id) setCreated(null);
      await refetch();
    } catch {
      setFailed(true);
    }
    setRevoking(null);
  };

  return (
    <>
      <Dialog.Root
        open={isOpen}
        onOpenChange={(e) => {
          if (!e.open) onClose();
        }}
        initialFocusEl={() => initialFocus.current}
        placement="top"
        size={size}
        scrollBehavior="inside"
        lazyMount
        unmountOnExit
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content ref={dialogContent} borderRadius="xl">
              <Dialog.Header fontSize="2xl" fontWeight="bold">
                <Dialog.Title>
                  {t("share.dialog.title", "Edit link")}
                </Dialog.Title>
              </Dialog.Header>

              <Dialog.Body>
                <Text mb="4">
                  {t(
                    "share.dialog.intro",
                    "Anyone with the link can edit this entry without an account. Every save sends the entry to review. You will not be notified when the link is used."
                  )}
                </Text>

                {failed && <TextErrorMessage error="general.writeerror.desc" />}

                <Flex direction="column" gap="4">
                  <Field.Root id="share-expiry">
                    <Field.Label htmlFor="share-expiry">
                      {t("share.dialog.expires.label", "Valid until")}
                    </Field.Label>
                    <SingleDatePicker
                      id="share-expiry"
                      label={t("share.dialog.expires.label", "Valid until")}
                      value={dateOfDay(day)}
                      min={dateOfDay(range.min)}
                      max={dateOfDay(range.max)}
                      portalContainer={dialogContent}
                      onChange={(date) => {
                        setDay(dayValue(date));
                        setDayTouched(true);
                      }}
                    />
                    <Field.HelperText>
                      {t(
                        "share.dialog.expires.help",
                        "From one hour to 90 days from now. The default is 14 days."
                      )}
                    </Field.HelperText>
                    {!dayValid && (
                      <Text color="red.500" fontSize="sm">
                        {t(
                          "share.dialog.expires.invalid",
                          "Please choose a date within the next 90 days."
                        )}
                      </Text>
                    )}
                  </Field.Root>

                  {!created && (
                    <>
                      <Field.Root>
                        <Field.Label>
                          {t("share.dialog.note.label", "Note (optional)")}
                        </Field.Label>
                        <Input
                          ref={initialFocus}
                          value={note}
                          maxLength={NOTE_MAX}
                          onChange={(e) => setNote(e.target.value)}
                        />
                        <Field.HelperText>
                          {t(
                            "share.dialog.note.help",
                            "Only you and the other editors see the note, for example who the link is for."
                          )}
                        </Field.HelperText>
                      </Field.Root>
                      <Box>
                        <Button
                          onClick={() => void create()}
                          loading={createState.loading}
                          disabled={!dayValid || busy}
                        >
                          {t("share.dialog.create", "Create link")}
                        </Button>
                      </Box>
                    </>
                  )}

                  {created && (
                    <>
                      <Clipboard.Root value={created.url} timeout={1500}>
                        <Clipboard.Label>
                          {t("share.dialog.link.label", "Link")}
                        </Clipboard.Label>
                        <InputGroup
                          endElement={
                            <Clipboard.Context>
                              {(clipboard) => (
                                <Clipboard.Trigger asChild>
                                  <IconButton
                                    variant="solid"
                                    size="xs"
                                    me="-2"
                                    aria-label={
                                      clipboard.copied
                                        ? t("share.dialog.copied", "Copied")
                                        : t("share.dialog.copy", "Copy link")
                                    }
                                  >
                                    <Clipboard.Indicator />
                                  </IconButton>
                                </Clipboard.Trigger>
                              )}
                            </Clipboard.Context>
                          }
                        >
                          <Clipboard.Input asChild>
                            <Input onFocus={(e) => e.currentTarget.select()} />
                          </Clipboard.Input>
                        </InputGroup>
                        <Text fontSize="sm" color="gray.700" mt="1">
                          {t(
                            "share.dialog.link.help",
                            "The link is shown only now. To send it again, create a new link."
                          )}
                        </Text>
                      </Clipboard.Root>
                      <Box>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setCreated(null);
                            setNote("");
                            setDay(defaultExpiryDay());
                            setDayTouched(false);
                          }}
                        >
                          {t("share.dialog.another", "Create another link")}
                        </Button>
                      </Box>
                    </>
                  )}
                </Flex>

                <Heading as="h3" fontSize="lg" mt="8" mb="2">
                  {t("share.dialog.list.title", "Open links")}
                </Heading>
                {links.length === 0 ? (
                  <Text>{t("share.dialog.list.none", "No open links")}</Text>
                ) : (
                  <Box overflowX="auto">
                    <Table.Root size="sm">
                      <Table.Header>
                        <Table.Row>
                          <Table.ColumnHeader>
                            {t("share.dialog.list.note", "Note")}
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            {t("share.dialog.list.createdby", "Created by")}
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            {t("share.dialog.list.expires", "Expires")}
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            {t("share.dialog.list.lastused", "Last used")}
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            {t("share.dialog.list.lastsaved", "Last saved")}
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            <Box as="span" srOnly>
                              {t("share.dialog.list.actions", "Actions")}
                            </Box>
                          </Table.ColumnHeader>
                        </Table.Row>
                      </Table.Header>
                      <Table.Body>
                        {links.map((link) => (
                          <Table.Row key={link.id}>
                            <Table.Cell>{link.note || "–"}</Table.Cell>
                            <Table.Cell>
                              {link.createdBy
                                ? `${link.createdBy.firstName} ${link.createdBy.lastName}`
                                : "–"}
                            </Table.Cell>
                            <Table.Cell>
                              {formatDateTime(link.expiresAt)}
                            </Table.Cell>
                            <Table.Cell>
                              {formatDateTime(
                                link.lastUsedAt,
                                t("share.dialog.list.never", "Never")
                              )}
                            </Table.Cell>
                            <Table.Cell>
                              {formatDateTime(
                                link.lastSavedAt,
                                t("share.dialog.list.never", "Never")
                              )}
                            </Table.Cell>
                            <Table.Cell>
                              <IconButton
                                aria-label={t(
                                  "share.dialog.revoke.confirm",
                                  "Revoke link"
                                )}
                                fontSize="xl"
                                colorPalette="red"
                                variant="outline"
                                onClick={() => setRevoking(link)}
                              >
                                <HiOutlineTrash />
                              </IconButton>
                            </Table.Cell>
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Root>
                  </Box>
                )}
              </Dialog.Body>

              <Dialog.Footer mb="3">
                <Button variant="outline" onClick={onClose}>
                  {t("share.dialog.close", "Close")}
                </Button>
              </Dialog.Footer>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>

      <ConfirmDialog
        isOpen={!!revoking}
        isLoading={revokeState.loading}
        title={t("share.dialog.revoke.title", "Revoke this link?")}
        message={t(
          "share.dialog.revoke.message",
          "The link stops working at once. Anyone who is editing through it loses their session."
        )}
        yesLabel={t("share.dialog.revoke.confirm", "Revoke link")}
        destructive
        onNo={() => setRevoking(null)}
        onYes={() => void revoke()}
      />
    </>
  );
};
