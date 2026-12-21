/** Dashboard transaction figures are built only from participant-visible finalized receipts. */
export type Transaction = {
  id: string;
  title: string;
  project: string;
  date: string;
  amount: string;
  direction: "in" | "out";
  status: "Finalized";
  signature: string;
};
