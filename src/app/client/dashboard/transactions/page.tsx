import { ParticipantTransactionsPage } from "@/components/dashboard/participant-transactions-page";

export const dynamic = "force-dynamic";

export default function ClientTransactionsPage() {
  return <ParticipantTransactionsPage role="client" />;
}
