import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const settingsUpdateMutationGQL = gql`
  mutation settingsUpdate($data: [SettingsUpdateInput!]) {
    settingsUpdate(data: $data) {
      result
    }
  }
`;

export default settingsUpdateMutationGQL;
