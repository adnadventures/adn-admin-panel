"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  Building2,
  CalendarCheck,
  FileText,
  LayoutDashboard,
  Megaphone,
  Package,
  PackagePlus,
  ReceiptText,
  ScrollText,
  Settings,
  Target,
  UserCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { fetchSharedAuditAlert, subscribeAuditAlert } from "@/lib/audit-log/client-summary";
import type { SessionUser } from "@/types/roles";
import { canAccessNavItem, NAV_ITEMS } from "./nav-items";

const NAV_ICONS: Record<string, LucideIcon> = {
  "/": LayoutDashboard,
  "/bookings": CalendarCheck,
  "/packages": Package,
  "/package-builder": PackagePlus,
  "/customers": Users,
  "/vendors": Building2,
  "/crm": Briefcase,
  "/order-sources": Megaphone,
  "/invoices": FileText,
  "/finance": Wallet,
  "/company-expenses": ReceiptText,
  "/analytics": BarChart3,
  "/targets": Target,
  "/employee-performance": UserCheck,
  "/payslips": ScrollText,
  "/audit-log": Activity,
  "/settings": Settings,
};

export function NavLinks({ user, onNavigate }: { user: SessionUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  const [criticalCategories, setCriticalCategories] = useState<string[]>([]);

  useEffect(() => {
    if (user.role !== "admin") return;

    const unsubscribe = subscribeAuditAlert((snapshot) => {
      setCriticalCategories(snapshot.hasAnyCritical ? snapshot.criticalCategories : []);
    });

    void fetchSharedAuditAlert(false);
    const timer = window.setInterval(() => {
      void fetchSharedAuditAlert(true);
    }, 60_000);

    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [user.role]);

  const hasAuditAlert = criticalCategories.length > 0;

  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-1">
      {NAV_ITEMS.filter((item) => canAccessNavItem(user, item)).map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const Icon = NAV_ICONS[item.href] ?? LayoutDashboard;
        const showRedAlert = item.href === "/audit-log" && hasAuditAlert;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={
              showRedAlert
                ? `Critical remaining balance: ${criticalCategories.join(", ").toUpperCase()}`
                : undefined
            }
            className={cn(
              "flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              showRedAlert
                ? "border border-red-500/50 bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/30 dark:text-red-300"
                : active
                  ? "bg-secondary text-foreground shadow-sm ring-1 ring-border/70"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span className="flex items-center gap-3">
              <Icon
                className={cn(
                  "size-[18px] shrink-0",
                  showRedAlert ? "text-red-600 dark:text-red-400" : active && "text-primary",
                )}
                aria-hidden="true"
              />
              {item.label}
            </span>
            {showRedAlert && (
              <span
                aria-label="Critical Firestore usage alert"
                className="inline-flex items-center gap-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase"
              >
                <AlertTriangle className="size-3" />
                Alert
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
