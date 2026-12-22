export type Role = "OWNER" | "ADMIN" | "PRODUCER" | "SALES" | "FINANCE";

export const ROLES: { key: Role; label: string; note: string }[] = [
  { key: "OWNER", label: "Owner", note: "Everything, including the team" },
  { key: "ADMIN", label: "Admin", note: "Everything, including the team" },
  { key: "PRODUCER", label: "Producer", note: "Programs and ads" },
  { key: "SALES", label: "Sales", note: "Partners, contracts and invoices" },
  { key: "FINANCE", label: "Finance", note: "Invoices and payments" },
];

export const canManageTeam = (role: string) => role === "OWNER" || role === "ADMIN";
export const roleLabel = (role: string) => ROLES.find((r) => r.key === role)?.label ?? role.toLowerCase();
