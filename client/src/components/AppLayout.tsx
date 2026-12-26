import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  CalendarDays,
  Clock,
  FileText,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  Star,
  User,
  UserCog,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { cn, roleLabel } from "../lib/cn";
import type { Role } from "../types";
import { Avatar } from "./ui";

interface NavItem {
  to: string;
  label: string | ((role: Role) => string);
  icon: LucideIcon;
  roles: Role[];
  group: "workspace" | "admin";
}

const ALL_ROLES: Role[] = ["admin", "hr", "manager", "employee"];

const NAV_ITEMS: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ALL_ROLES, group: "workspace" },
  {
    to: "/employees",
    label: (role) => (role === "manager" ? "My Team" : role === "employee" ? "Directory" : "Employees"),
    icon: Users,
    roles: ALL_ROLES,
    group: "workspace",
  },
  { to: "/attendance", label: "Attendance", icon: Clock, roles: ALL_ROLES, group: "workspace" },
  { to: "/leave", label: "Leave", icon: CalendarDays, roles: ALL_ROLES, group: "workspace" },
  { to: "/performance", label: "Performance", icon: Star, roles: ALL_ROLES, group: "workspace" },
  { to: "/payroll", label: "Payroll", icon: Wallet, roles: ["admin", "hr", "employee"], group: "workspace" },
  { to: "/documents", label: "Documents", icon: FileText, roles: ALL_ROLES, group: "workspace" },
  { to: "/announcements", label: "Announcements", icon: Megaphone, roles: ALL_ROLES, group: "workspace" },
  { to: "/organization", label: "Organization", icon: Building2, roles: ["admin", "hr"], group: "admin" },
  { to: "/users", label: "Users & Roles", icon: UserCog, roles: ["admin"], group: "admin" },
  { to: "/audit-logs", label: "Audit Log", icon: ShieldCheck, roles: ["admin", "hr"], group: "admin" },
];

function navLabel(item: NavItem, role: Role): string {
  return typeof item.label === "function" ? item.label(role) : item.label;
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { resolved: resolvedTheme, toggle: toggleTheme } = useTheme();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [mobileOpen]);

  if (!user) return null;

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const workspaceItems = visibleItems.filter((item) => item.group === "workspace");
  const adminItems = visibleItems.filter((item) => item.group === "admin");

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const renderLink = (item: NavItem) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        className={({ isActive }) =>
          cn(
            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
            isActive
              ? "bg-brand-600 dark:bg-brand-600 text-white dark:text-white shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100",
          )
        }
      >
        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
        {navLabel(item, user.role)}
      </NavLink>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 dark:bg-brand-600 text-sm font-bold text-white dark:text-white shadow-sm">
            PD
          </span>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">PeopleDesk</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Employee management</p>
          </div>
        </div>
        <button
          type="button"
          className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 dark:text-slate-500 uppercase">
            Workspace
          </p>
          {workspaceItems.map(renderLink)}
        </div>
        {adminItems.length > 0 ? (
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 dark:text-slate-500 uppercase">
              Administration
            </p>
            {adminItems.map(renderLink)}
          </div>
        ) : null}
      </nav>

      <div className="border-t border-slate-200 dark:border-slate-700 p-3">
        <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-3">
          <div className="flex items-center gap-3">
            <Avatar name={user.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{user.name}</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{roleLabel(user.role)}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <NavLink
              to="/profile"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Profile
            </NavLink>
            <button
              type="button"
              onClick={handleLogout}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-900/30 hover:text-rose-700 dark:hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-slate-900/50 dark:bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white dark:bg-slate-800 shadow-xl">{sidebarContent}</aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation"
              aria-expanded={mobileOpen}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Signed in as <span className="font-semibold text-slate-800 dark:text-slate-200">{user.name}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
            aria-label="Toggle dark mode"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{resolvedTheme === "dark" ? "Light" : "Dark"}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
