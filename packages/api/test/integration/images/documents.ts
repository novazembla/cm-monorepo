/** GraphQL documents for the image and suggestion tests (as declared by the API schema). */

export const IMAGE_UPDATE = /* GraphQL */ `
  mutation imageUpdate($id: Int!, $data: ImageUpdateInput!) {
    imageUpdate(id: $id, data: $data) { id ownerId }
  }
`;

export const IMAGE_DELETE = /* GraphQL */ `
  mutation imageDelete($id: Int!) {
    imageDelete(id: $id) { result }
  }
`;

export const EVENT_SUGGESTION = /* GraphQL */ `
  mutation eventSuggestion($data: EventSuggestionInput!) {
    eventSuggestion(data: $data) { id status }
  }
`;

export const LOCATION_SUGGESTION = /* GraphQL */ `
  mutation suggestion($data: LocationSuggestionInput!) {
    suggestion(data: $data) { id status }
  }
`;
