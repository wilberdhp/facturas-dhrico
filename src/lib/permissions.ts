// Fuente única de permisos y roles del sistema (sembrados por negocio).
export const PERMISSION_KEYS = [
  "dashboard:view",
  "pos:use",
  "products:read",
  "products:write",
  "inventory:read",
  "inventory:adjust",
  "customers:read",
  "customers:write",
  "sales:read",
  "sales:create",
  "sales:void",
  "sales:refund",
  "payments:read",
  "payments:create",
  "invoices:read",
  "invoices:create",
  "invoices:void",
  "fiscal:submit",
  "fiscal:configure",
  "currencies:manage",
  "reports:read",
  "cash:manage",
  "team:manage",
  "settings:write",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export const ALL_PERMISSIONS: readonly PermissionKey[] = PERMISSION_KEYS;

export type SystemRoleKey = "OWNER" | "ADMIN" | "SELLER" | "INVENTORY_MANAGER" | "ACCOUNTANT";

export interface SystemRoleDef {
  key: SystemRoleKey;
  name: string;
  permissions: readonly PermissionKey[];
}

export const SYSTEM_ROLES: readonly SystemRoleDef[] = [
  { key: "OWNER", name: "Propietario", permissions: ALL_PERMISSIONS },
  { key: "ADMIN", name: "Administrador", permissions: ALL_PERMISSIONS },
  {
    key: "SELLER",
    name: "Vendedor",
    permissions: [
      "dashboard:view",
      "pos:use",
      "products:read",
      "inventory:read",
      "customers:read",
      "customers:write",
      "sales:read",
      "sales:create",
      "payments:read",
      "payments:create",
      "invoices:read",
      "invoices:create",
      "cash:manage",
    ],
  },
  {
    key: "INVENTORY_MANAGER",
    name: "Inventario",
    permissions: [
      "dashboard:view",
      "products:read",
      "products:write",
      "inventory:read",
      "inventory:adjust",
      "sales:read",
    ],
  },
  {
    key: "ACCOUNTANT",
    name: "Contador",
    permissions: [
      "dashboard:view",
      "products:read",
      "customers:read",
      "sales:read",
      "sales:void",
      "sales:refund",
      "payments:read",
      "payments:create",
      "invoices:read",
      "invoices:create",
      "invoices:void",
      "fiscal:submit",
      "reports:read",
    ],
  },
];

export const ROLE_PERMISSION_MATRIX: Record<SystemRoleKey, readonly PermissionKey[]> =
  SYSTEM_ROLES.reduce((acc, r) => ({ ...acc, [r.key]: r.permissions }), {} as Record<SystemRoleKey, readonly PermissionKey[]>);

export function isSystemRoleKey(key: string): key is SystemRoleKey {
  return SYSTEM_ROLES.some((r) => r.key === key);
}
