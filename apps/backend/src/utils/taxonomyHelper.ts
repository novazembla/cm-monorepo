import type { AdminTerm, ModuleTaxonomy } from "~/types/gql";

type TermRef = { id: number };

export const mapDataToPrimaryTerms = (
  data: TermRef[] | null | undefined,
  taxonomies: ModuleTaxonomy[] | null | undefined
): Record<string, number | undefined> => {
  if (!data || data.length === 0 || !taxonomies) return {};

  return taxonomies.reduce<Record<string, number | undefined>>(
    (accTax, taxonomy) => {
      if (!taxonomy.collectPrimaryTerm) return accTax;

      if (!taxonomy?.terms || taxonomy.terms.length === 0) return accTax;

      const firstMatch = taxonomy?.terms.find(
        (term) => data.findIndex((t) => t.id === term.id) > -1
      );

      accTax[`primary_tax_${taxonomy.id}`] = firstMatch?.id;
      return accTax;
    },
    {}
  );
};

export const mapTermDataToPrimaryTerm = (
  termData: TermRef[] | null | undefined,
  terms: AdminTerm[] | null | undefined
): AdminTerm | undefined => {
  if (
    !Array.isArray(termData) ||
    termData.length === 0 ||
    !Array.isArray(terms)
  )
    return undefined;

  return terms.find((term) => termData.findIndex((t) => t.id === term.id) > -1);
};

export const mapPrimaryTermsToData = (
  type: string,
  data: Record<string, unknown>,
  taxonomies: ModuleTaxonomy[] | null | undefined
): { primaryTerms?: Record<string, TermRef[]> } => {
  if (!taxonomies) return {};

  const primaryTerms = taxonomies.reduce<TermRef[]>((accTax, taxonomy) => {
    const selected = data[`primary_tax_${taxonomy.id}`];
    if (!selected) return accTax;

    accTax.push({
      id: parseInt(String(selected), 10),
    });
    return accTax;
  }, []);

  if (primaryTerms.length > 0) {
    return {
      primaryTerms: {
        [type]: primaryTerms,
      },
    };
  }
  return {};
};
