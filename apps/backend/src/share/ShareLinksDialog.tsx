import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Dialog,
  Field,
  Flex,
  Heading,
  Input,
  Portal,
  Table,
  Text,
  Textarea,
  useBreakpointValue,
  useClipboard,
} from "@chakra-ui/react";
import { useMutation, useQuery } from "@apollo/client/react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "~/components/ui/ConfirmDialog";
import { TextErrorMessage } from "~/components/forms/TextErrorMessage";
import { withGraphQLErrors } from "~/utils/mutationResult";

import type { ShareSubject } from "./ShareModeContext";
import {
  defaultExpiryDay,
  expiryDayRange,
  expiryOfDay,
  shareLinkCreateMutationGQL,
  shareLinkReplaceMutationGQL,
  shareLinkRevokeMutationGQL,
  shareLinksQueryGQL,
  dayValue,
  type ShareLinkCreatedData,
  type ShareLinkData,
} from "./shareLinkOperations";

const NOTE_MAX = 200;

// kept apart from the call: a literal with the app's own breakpoint names fails the breakpoint typing
const sizeByBreakpoint = { base: "full", t: "xl" } as const;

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
 * The edit links of one location or event: make a link (with an expiry and a note), copy it, change
 * its expiry (a new link replaces it) and revoke the open ones. A link's address is shown once, when
 * it is made.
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
  const initialFocus = useRef<HTMLInputElement>(null);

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
  const [replaceMutation, replaceState] = useMutation<{
    shareLinkReplace: ShareLinkCreatedData;
  }>(shareLinkReplaceMutationGQL, { fetchPolicy: "no-cache" });
  const [revokeMutation, revokeState] = useMutation<{
    shareLinkRevoke: { result: boolean };
  }>(shareLinkRevokeMutationGQL);

  const clipboard = useClipboard({ value: created?.url ?? "", timeout: 1500 });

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
  const busy = createState.loading || replaceState.loading;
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

  const changeDate = async () => {
    if (!created) return;
    setFailed(false);
    try {
      const result = withGraphQLErrors(
        await replaceMutation({
          variables: {
            id: created.link.id,
            expiresAt: expiryOfDay(day).toISOString(),
          },
        })
      );
      if (result.errors || !result.data?.shareLinkReplace) {
        setFailed(true);
        return;
      }
      setCreated(result.data.shareLinkReplace);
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

  const createdDay = created ? dayValue(new Date(created.link.expiresAt)) : "";
  const dateChanged = !!created && day !== createdDay;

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
            <Dialog.Content borderRadius="xl">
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
                  <Field.Root>
                    <Field.Label>
                      {t("share.dialog.expires.label", "Valid until")}
                    </Field.Label>
                    <Input
                      ref={initialFocus}
                      type="date"
                      value={day}
                      min={range.min}
                      max={range.max}
                      onChange={(e) => {
                        setDay(e.target.value);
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
                      <Field.Root>
                        <Field.Label>
                          {t("share.dialog.link.label", "Link")}
                        </Field.Label>
                        <Textarea
                          readOnly
                          rows={3}
                          value={created.url}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                        <Field.HelperText>
                          {t(
                            "share.dialog.link.help",
                            "The link is shown only now. To send it again, create a new link."
                          )}
                        </Field.HelperText>
                      </Field.Root>
                      <Flex gap="3" wrap="wrap">
                        <Button onClick={clipboard.copy}>
                          {clipboard.copied
                            ? t("share.dialog.copied", "Copied")
                            : t("share.dialog.copy", "Copy link")}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => void changeDate()}
                          loading={replaceState.loading}
                          disabled={!dateChanged || !dayValid || busy}
                        >
                          {t(
                            "share.dialog.changedate",
                            "New link with this date"
                          )}
                        </Button>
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
                      </Flex>
                      <Text fontSize="sm" color="gray.700">
                        {t(
                          "share.dialog.changedatehelp",
                          "A new date makes a new link. The link shown here stops working."
                        )}
                      </Text>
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
                              <Button
                                size="xs"
                                variant="outline"
                                colorPalette="red"
                                onClick={() => setRevoking(link)}
                              >
                                {t("share.dialog.list.revoke", "Revoke")}
                              </Button>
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
        onNo={() => setRevoking(null)}
        onYes={() => void revoke()}
      />
    </>
  );
};
