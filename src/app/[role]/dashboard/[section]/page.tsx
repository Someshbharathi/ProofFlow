import Link from "next/link";
import { ArrowLeft, Clock3 } from "lucide-react";
import { notFound } from "next/navigation";
import { Brand } from "@/components/brand";
import { requireRole, type AppRole } from "@/lib/auth";

const availableSections = {
  client: [
    { label: "My projects and escrow", href: "/client/dashboard/my-projects" },
    { label: "Milestone reviews", href: "/client/dashboard/milestones" },
    { label: "Finalized transactions", href: "/client/dashboard/transactions" },
  ],
  freelancer: [
    { label: "Assigned projects", href: "/freelancer/dashboard/my-projects" },
    { label: "Explore projects", href: "/freelancer/dashboard/explore-projects" },
    { label: "Finalized transactions", href: "/freelancer/dashboard/transactions" },
  ],
  admin: [
    { label: "Platform overview", href: "/admin/dashboard" },
    { label: "Lifecycle governance", href: "/admin/dashboard/lifecycle" },
  ],
} as const;

export default async function DashboardPlaceholder({ params }: { params: Promise<{ role: string; section: string }> }) {
  const { role, section } = await params;
  if (!Object.hasOwn(availableSections, role)) notFound();
  await requireRole(role as AppRole);
  const links = availableSections[role as keyof typeof availableSections];
  const title = section.replaceAll("-", " ").replace(/\b\w/g, char => char.toUpperCase());

  return <main className="min-h-screen bg-[#090b14] px-5 py-8 text-slate-100 sm:px-8">
    <div className="mx-auto max-w-5xl">
      <header className="flex items-center justify-between border-b border-white/[.07] pb-6"><Brand /><span className="rounded-full border border-amber-300/15 bg-amber-300/[.06] px-3 py-1.5 text-[10px] text-amber-200">{role} workspace</span></header>
      <section className="mx-auto mt-16 max-w-xl" aria-labelledby="section-title">
        <Link href={`/${role}/dashboard`} className="inline-flex min-h-10 items-center gap-2 text-xs text-slate-400 transition hover:text-white"><ArrowLeft aria-hidden="true" size={14} /> Back to overview</Link>
        <div className="glass mt-5 rounded-3xl p-7 sm:p-9">
          <span className="grid size-11 place-items-center rounded-2xl bg-violet-300/[.1] text-violet-200"><Clock3 aria-hidden="true" size={19} /></span>
          <p className="mt-7 text-[10px] font-semibold uppercase tracking-[.2em] text-violet-300">{role} workspace</p>
          <h1 id="section-title" className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-3 text-sm leading-6 text-slate-400">This dashboard section is still being built. The available project, milestone and transaction workflows are linked below.</p>
          <div className="mt-6 rounded-xl border border-violet-300/10 bg-violet-300/[.035] p-4 text-xs leading-5 text-slate-400">{role === "admin"
            ? "The admin overview shows confirmed-admin project counts. Arbitration and escrow principal remain under the on-chain signer and quorum rules."
            : "Local escrow actions are available within eligible project details. Transaction history shows finalized reconciled receipts. The deliverable checklist is offline and advisory; real Phantom extension acceptance remains pending."}</div>
          <nav aria-label="Available dashboard sections" className="mt-6"><h2 className="text-xs font-medium text-slate-200">Available now</h2><ul className="mt-2 space-y-1">{links.map(link => <li key={link.href}><Link href={link.href} className="inline-flex min-h-10 items-center text-sm text-violet-200 underline-offset-4 hover:underline focus-visible:underline">{link.label}</Link></li>)}</ul></nav>
        </div>
      </section>
    </div>
  </main>;
}
