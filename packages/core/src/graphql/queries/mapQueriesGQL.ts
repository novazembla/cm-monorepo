import graphqlTag from "graphql-tag";

const { gql } = graphqlTag;

export const geocodeQueryGQL = gql`
  query geocode($q: String!) {
    geocode(q: $q) {
      geojson
      count
    }
  }
`;

export default geocodeQueryGQL;
