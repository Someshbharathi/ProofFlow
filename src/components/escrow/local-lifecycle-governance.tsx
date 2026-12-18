"use client";
import { useState } from "react";
import { LocalLifecycleActions } from "./local-lifecycle-actions";

export function LocalLifecycleGovernance() {
  const [projectId,setProjectId]=useState("");
  const [active,setActive]=useState("");
  return <div className="space-y-4">
    <label className="block text-sm">Project ID<input value={projectId} onChange={e=>setProjectId(e.target.value.trim())}
      className="mt-2 block w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 font-mono text-xs"
      placeholder="Paste a project UUID" aria-label="Project ID" /></label>
    <button type="button" disabled={!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)}
      onClick={()=>setActive(projectId)} className="rounded-lg border border-white/20 px-3 py-2 text-xs disabled:opacity-40">Load panel case</button>
    <p className="text-xs text-slate-400">Only a verified wallet listed on the local council can vote. Case text is hashed before signing and is not stored.</p>
    {active&&<LocalLifecycleActions key={active} projectId={active} />}
  </div>;
}
