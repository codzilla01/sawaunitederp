"use server";

import { getCurrentUser } from "@/lib/auth";
import { hasLevel, roleOf, type RoleId } from "@/lib/domain";
import * as raw from "./actions";
import type { ActionResult } from "./actions";

export type { ActionResult };

/**
 * طبقة الحراسة الموحّدة: كل إجراء تعديل في المنظومة يمرّ من هنا.
 * viewer < operator < accountant < manager < admin
 */
async function guard(min: RoleId, fn: () => Promise<ActionResult>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "انتهت الجلسة — سجّل الدخول مرة أخرى" };
  if (!hasLevel(user.role, min))
    return { ok: false, error: `دور «${roleOf(user.role).ar}» لا يملك صلاحية هذا الإجراء (المطلوب: ${roleOf(min).ar})` };
  return fn();
}

/* --------------------------------- العملاء --------------------------------- */
export async function createClient(fd: FormData) {
  return guard("operator", () => raw.createClient(fd));
}
export async function updateClient(id: number, fd: FormData) {
  return guard("operator", () => raw.updateClient(id, fd));
}
export async function deleteClient(id: number) {
  return guard("manager", () => raw.deleteClient(id));
}

/* -------------------------------- التعاقدات -------------------------------- */
export async function createContract(fd: FormData) {
  return guard("operator", () => raw.createContract(fd));
}
export async function updateContract(id: number, fd: FormData) {
  return guard("operator", () => raw.updateContract(id, fd));
}
export async function setContractStatus(id: number, status: string) {
  return guard("manager", () => raw.setContractStatus(id, status));
}
export async function renewContract(id: number) {
  return guard("manager", () => raw.renewContract(id));
}
export async function regenerateSchedule(id: number) {
  return guard("accountant", () => raw.regenerateSchedule(id));
}
export async function deleteContract(id: number) {
  return guard("manager", () => raw.deleteContract(id));
}

/* --------------------------------- الدفعات --------------------------------- */
export async function addPayment(id: number, fd: FormData) {
  return guard("accountant", () => raw.addPayment(id, fd));
}
export async function settlePayment(id: number, fd: FormData) {
  return guard("accountant", () => raw.settlePayment(id, fd));
}
export async function revertPayment(id: number) {
  return guard("accountant", () => raw.revertPayment(id));
}
export async function deletePayment(id: number) {
  return guard("manager", () => raw.deletePayment(id));
}

/* ---------------------------------- الفرص ---------------------------------- */
export async function createLead(fd: FormData) {
  return guard("operator", () => raw.createLead(fd));
}
export async function updateLead(id: number, fd: FormData) {
  return guard("operator", () => raw.updateLead(id, fd));
}
export async function setLeadStatus(id: number, status: string) {
  return guard("operator", () => raw.setLeadStatus(id, status));
}
export async function convertLead(id: number, withContract: boolean) {
  return guard("manager", () => raw.convertLead(id, withContract));
}
export async function deleteLead(id: number) {
  return guard("manager", () => raw.deleteLead(id));
}

/* ------------------------------ الكتالوج والمهام ------------------------------ */
export async function saveCatalogItem(fd: FormData, id?: number) {
  return guard("operator", () => raw.saveCatalogItem(fd, id));
}
export async function deleteCatalogItem(id: number) {
  return guard("manager", () => raw.deleteCatalogItem(id));
}
export async function saveTask(fd: FormData, id?: number) {
  return guard("operator", () => raw.saveTask(fd, id));
}
export async function cycleTask(id: number) {
  return guard("operator", () => raw.cycleTask(id));
}
export async function deleteTask(id: number) {
  return guard("manager", () => raw.deleteTask(id));
}

/* ------------------------------ الفريق والإعدادات ------------------------------ */
export async function saveSettings(fd: FormData) {
  return guard("admin", () => raw.saveSettings(fd));
}
export async function addTeamMember(fd: FormData) {
  return guard("admin", () => raw.addTeamMember(fd));
}
export async function removeTeamMember(id: number) {
  return guard("admin", () => raw.removeTeamMember(id));
}
export async function toggleTeamMember(id: number, active: boolean) {
  return guard("admin", () => raw.toggleTeamMember(id, active));
}
