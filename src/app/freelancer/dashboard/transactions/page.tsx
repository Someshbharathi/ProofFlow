import { ParticipantTransactionsPage } from "@/components/dashboard/participant-transactions-page";

export const dynamic = "force-dynamic";

export default function FreelancerTransactionsPage() {
  return <ParticipantTransactionsPage role="freelancer" />;
}
