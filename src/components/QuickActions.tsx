"use client";

import { useState } from "react";
import type { TeamMember } from "@/db/schema";
import { ClientDialog, ContractDialog, ItemDialog, LeadDialog, TaskDialog } from "./dialogs";
import { Icon, type IconName } from "./Icon";

type ClientOpt = { id: number; name: string; sector: string };

export function QuickActions({
  team,
  clients,
  sector,
  buttons = ["contract", "client", "lead", "task"],
}: {
  team: TeamMember[];
  clients: ClientOpt[];
  sector?: string;
  buttons?: ("contract" | "client" | "lead" | "task" | "item")[];
}) {
  const [which, setWhich] = useState<string | null>(null);
  const items: { key: string; label: string; icon: IconName; cls: string }[] = [
    { key: "contract", label: "تعاقد جديد", icon: "contract", cls: "btn-primary" },
    { key: "client", label: "عميل جديد", icon: "clients", cls: "btn-dark" },
    { key: "lead", label: "طلب وارد", icon: "leads", cls: "btn-ghost" },
    { key: "task", label: "مهمة", icon: "tasks", cls: "btn-ghost" },
    { key: "item", label: "بند كتالوج", icon: "box", cls: "btn-ghost" },
  ];

  return (
    <>
      {items
        .filter((i) => buttons.includes(i.key as never))
        .map((i) => (
          <button key={i.key} type="button" className={`btn ${i.cls}`} onClick={() => setWhich(i.key)}>
            <Icon name="plus" className="size-4" />
            {i.label}
          </button>
        ))}

      <ContractDialog open={which === "contract"} onClose={() => setWhich(null)} team={team} clientList={clients} defaultSector={sector} />
      <ClientDialog open={which === "client"} onClose={() => setWhich(null)} team={team} />
      <LeadDialog open={which === "lead"} onClose={() => setWhich(null)} team={team} defaultSector={sector} />
      <TaskDialog open={which === "task"} onClose={() => setWhich(null)} team={team} defaultSector={sector} />
      <ItemDialog open={which === "item"} onClose={() => setWhich(null)} defaultSector={sector} />
    </>
  );
}
