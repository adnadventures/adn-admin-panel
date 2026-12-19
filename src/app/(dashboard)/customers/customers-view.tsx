"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, MoreHorizontal, Pencil, Plus, Search, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { deleteCustomer, deleteCustomersBulk, fetchCustomers } from "@/actions/customers";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SelectionCheckbox } from "@/components/shared/selection-checkbox";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import type { CustomersPage } from "@/lib/data/customers";
import type { Customer } from "@/types/models";
import { formatDate } from "@/lib/format";
import { downloadPdfReport } from "@/lib/reports/pdf";
import { reportBulkDelete } from "@/lib/bulk-delete";
import { useSessionUser } from "@/components/layout/session-user-context";
import {
  getUserCache,
  invalidateUserCachePrefix,
  setUserCache,
} from "@/lib/offline/user-cache";
import { CustomerFormDialog } from "./customer-form";

const CUSTOMERS_LIST_STATE_KEY = "adn:customers:list-state";

function isValidDisplayInvoiceNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^(?:[-—–]+|n\/?a|none|null|undefined)$/i.test(trimmed)) return false;
  return /\d/.test(trimmed);
}

function getPrimaryInvoiceNumber(invoiceNumbers: string[]): string | null {
  return invoiceNumbers.find(isValidDisplayInvoiceNumber) ?? invoiceNumbers[0] ?? null;
}

export function CustomersView({
  initial,
  canEdit,
  canManage,
}: {
  initial: CustomersPage | null;
  canEdit: boolean;
  canManage: boolean;
}) {
  const router = useRouter();
  const { uid, role } = useSessionUser();
  const [q, setQ] = useState("");
  const [items, setItems] = useState(initial?.items ?? []);
  const [next, setNext] = useState(initial?.nextCursor ?? null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(initial === null);
  const requestIdRef = useRef(0);
  const lastSearchedQueryRef = useRef("");
  const skipNextSearchRef = useRef(false);
  const [downloadingReport, setDownloadingReport] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const bulkDeleteLockRef = useRef(false);
  const canDelete = canManage;

  async function downloadCustomerReport() {
    setDownloadingReport(true);
    try {
      const query = q;
      let page = await fetchCustomers(query);
      const customers = [...page.items];
      while (page.nextCursor) {
        page = await fetchCustomers(query, page.nextCursor);
        customers.push(...page.items);
      }

      await downloadPdfReport({
        title: "Customers report",
        period: query.trim() ? `Search: ${query.trim()}` : "All customers",
        fileName: "customers",
        summary: [
          ["Customers", String(customers.length)],
          ["Search", query.trim() || "None"],
        ],
        sections: [{
          title: "Customer register",
          columns: ["Name", "Phone", "Email", "Country", "Invoice number(s)", "Date of birth"],
          rows: customers.map((customer) => [
            customer.name,
            customer.phone || "—",
            customer.email || "—",
            customer.country || "—",
            customer.invoiceNumbers.join(", ") || "—",
            customer.dateOfBirth ? formatDate(customer.dateOfBirth) : "—",
          ]),
        }],
      });
    } catch (error) {
      console.error("Customer report PDF download failed:", error);
      toast.error("Could not download the customer report. Please try again.");
    } finally {
      setDownloadingReport(false);
    }
  }

  const load = useCallback(
    async (query: string, cursor?: string | null, append = false, bypassCache = false) => {
      const requestId = ++requestIdRef.current;
      const normalizedQuery = query.trim().toLowerCase();
      const listKey = `customers:list:q=${normalizedQuery}`;
      const scopeKey = cursor ? `customers:page:q=${normalizedQuery}:c=${cursor}` : listKey;

      setLoading(true);
      try {
        let page: CustomersPage | null = null;
        if (!bypassCache && uid && uid !== "anon") {
          page = await getUserCache<CustomersPage>(uid, role, scopeKey);
        }
        if (!page) {
          page = await fetchCustomers(query, cursor);
          if (uid && uid !== "anon") {
            void setUserCache(uid, role, scopeKey, page);
          }
        }
        if (requestId !== requestIdRef.current) return;
        setItems((prev) => {
          const nextItems = !append
            ? page.items
            : [
                ...prev,
                ...page.items.filter((item) => !new Set(prev.map((p) => p.id)).has(item.id)),
              ];
          if (append && uid && uid !== "anon") {
            void setUserCache(uid, role, listKey, {
              items: nextItems,
              nextCursor: page.nextCursor,
            });
          }
          return nextItems;
        });
        setNext(page.nextCursor);
      } catch (error) {
        if (requestId !== requestIdRef.current) return;
        console.error("Failed to load customers:", error);
        toast.error("Could not load customers. Please try again.");
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [uid, role],
  );

  const saveListState = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        CUSTOMERS_LIST_STATE_KEY,
        JSON.stringify({
          q,
          items,
          next,
          scrollY: window.scrollY,
          shouldRestore: true,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [q, items, next]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.sessionStorage.getItem(CUSTOMERS_LIST_STATE_KEY);
    if (raw) {
      try {
        const saved = JSON.parse(raw) as {
          q?: string;
          items?: CustomersPage["items"];
          next?: string | null;
          scrollY?: number;
          shouldRestore?: boolean;
        };
        if (saved?.shouldRestore && Array.isArray(saved.items)) {
          const savedItems = saved.items;
          window.sessionStorage.removeItem(CUSTOMERS_LIST_STATE_KEY);
          const nextQuery = typeof saved.q === "string" ? saved.q : "";
          const nextCursor = saved.next ?? null;
          const targetScrollY = typeof saved.scrollY === "number" ? saved.scrollY : 0;
          const frame = window.requestAnimationFrame(() => {
            if (nextQuery !== "") {
              skipNextSearchRef.current = true;
            }
            setQ(nextQuery);
            setItems(savedItems);
            setNext(nextCursor);
            setLoading(false);
            window.requestAnimationFrame(() => {
              window.scrollTo({ top: targetScrollY, behavior: "instant" as ScrollBehavior });
            });
          });
          return () => window.cancelAnimationFrame(frame);
        }
      } catch {
        window.sessionStorage.removeItem(CUSTOMERS_LIST_STATE_KEY);
      }
    }

    if (initial) {
      if (uid && uid !== "anon") {
        void setUserCache(uid, role, "customers:list:q=", initial);
      }
      return;
    }

    let cancelled = false;
    void (async () => {
      if (uid && uid !== "anon") {
        const cached = await getUserCache<CustomersPage>(uid, role, "customers:list:q=");
        if (cancelled) return;
        if (cached) {
          setItems(cached.items);
          setNext(cached.nextCursor);
          setLoading(false);
          return;
        }
      }
      if (!cancelled) {
        void load("", null, false, false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initial, uid, role, load]);

  // Debounced search; skip initial mount and restored query updates
  useEffect(() => {
    if (q === lastSearchedQueryRef.current) return;
    lastSearchedQueryRef.current = q;
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    const t = setTimeout(() => void load(q), 300);
    return () => clearTimeout(t);
  }, [q, load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSelectedIds(new Set());
            }}
            placeholder="Search name or phone…"
            className="pl-9"
          />
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button
            type="button"
            variant="outline"
            className="flex-1 sm:flex-none"
            disabled={downloadingReport}
            onClick={downloadCustomerReport}
          >
            <Download className="mr-2 size-4" />
            {downloadingReport ? "Preparing report…" : "Download report"}
          </Button>
          {canEdit && (
            <Button className="flex-1 sm:flex-none" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus className="mr-2 size-4" /> Add customer
            </Button>
          )}
        </div>
      </div>
      {canDelete && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/40 p-3">
          <span className="text-sm">{selectedIds.size} selected</span>
          <Button type="button" variant="destructive" onClick={() => setConfirmBulkDelete(true)}>
            <Trash2 className="mr-2 size-4" /> Delete selected
          </Button>
        </div>
      )}

      <div className="space-y-3 md:hidden">
        {canDelete && items.length > 0 && (
          <label className="flex items-center gap-2 rounded-md border bg-muted/40 p-3 text-sm">
            <SelectionCheckbox
              checked={items.every((customer) => selectedIds.has(customer.id))}
              indeterminate={items.some((customer) => selectedIds.has(customer.id))
                && !items.every((customer) => selectedIds.has(customer.id))}
              onChange={(event) => {
                setSelectedIds(event.target.checked
                  ? new Set(items.map((customer) => customer.id))
                  : new Set());
              }}
              label="Select all loaded customers"
            />
            Select all loaded customers
          </label>
        )}
        {items.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            {loading ? "Loading…" : q ? "No customers match your search." : "No customers yet. Add your first one."}
          </div>
        ) : items.map((customer) => (
          <article key={customer.id} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                {canDelete && (
                  <SelectionCheckbox
                    checked={selectedIds.has(customer.id)}
                    onChange={(event) => {
                      setSelectedIds((current) => {
                        const nextSelected = new Set(current);
                        if (event.target.checked) nextSelected.add(customer.id);
                        else nextSelected.delete(customer.id);
                        return nextSelected;
                      });
                    }}
                    label={`Select customer ${customer.name}`}
                  />
                )}
                <Link
                  href={`/customers/${customer.id}`}
                  onClick={saveListState}
                  className="min-w-0 break-words font-medium hover:underline"
                >
                  {customer.name || "Unnamed Passenger"}
                </Link>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={`Actions for ${customer.name}`}
                  className={buttonVariants({ variant: "ghost", size: "icon" })}
                >
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => { saveListState(); router.push(`/customers/${customer.id}`); }}>
                    <User className="mr-2 size-4" /> View
                  </DropdownMenuItem>
                  {canEdit && (
                    <DropdownMenuItem onClick={() => { setEditing(customer); setFormOpen(true); }}>
                      <Pencil className="mr-2 size-4" /> Edit
                    </DropdownMenuItem>
                  )}
                  {canDelete && (
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleting(customer)}
                    >
                      <Trash2 className="mr-2 size-4" /> Delete
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <dl className="grid min-w-0 grid-cols-1 gap-2 text-sm min-[420px]:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Phone</dt>
                <dd className="break-words">{customer.phone || "—"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Email</dt>
                <dd className="break-all">{customer.email || "—"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Country</dt>
                <dd className="break-words">{customer.country || "—"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Date of birth</dt>
                <dd>{customer.dateOfBirth ? formatDate(customer.dateOfBirth) : "—"}</dd>
              </div>
              <div className="min-w-0 min-[420px]:col-span-2">
                <dt className="text-xs text-muted-foreground">Invoice number</dt>
                <dd className="break-words">{getPrimaryInvoiceNumber(customer.invoiceNumbers) || "—"}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow>
              {canDelete && (
                <TableHead className="w-10">
                  <SelectionCheckbox
                    checked={items.length > 0 && items.every((customer) => selectedIds.has(customer.id))}
                    indeterminate={items.some((customer) => selectedIds.has(customer.id))
                      && !items.every((customer) => selectedIds.has(customer.id))}
                    onChange={(event) => {
                      setSelectedIds(event.target.checked
                        ? new Set(items.map((customer) => customer.id))
                        : new Set());
                    }}
                    label="Select all loaded customers"
                  />
                </TableHead>
              )}
              <TableHead>Name</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Country</TableHead>
              <TableHead>Invoice number</TableHead>
              <TableHead>Date of birth</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={canDelete ? 8 : 7} className="text-muted-foreground h-24 text-center">
                  {loading ? "Loading…" : q ? "No customers match your search." : "No customers yet. Add your first one."}
                </TableCell>
              </TableRow>
            ) : (
              items.map((c) => (
                <TableRow key={c.id}>
                  {canDelete && (
                    <TableCell>
                      <SelectionCheckbox
                        checked={selectedIds.has(c.id)}
                        onChange={(event) => {
                          setSelectedIds((current) => {
                            const nextSelected = new Set(current);
                            if (event.target.checked) nextSelected.add(c.id);
                            else nextSelected.delete(c.id);
                            return nextSelected;
                          });
                        }}
                        label={`Select customer ${c.name}`}
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <Link
                      href={`/customers/${c.id}`}
                      onClick={saveListState}
                      className="flex items-center gap-2 font-medium hover:underline"
                    >
                      <User className="text-muted-foreground size-4" /> {c.name || "Unnamed Passenger"}
                    </Link>
                  </TableCell>
                  <TableCell>{c.phone || "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{c.email || "—"}</TableCell>
                  <TableCell>{c.country || "—"}</TableCell>
                  <TableCell>
                    {getPrimaryInvoiceNumber(c.invoiceNumbers) ? (
                      <span className="whitespace-nowrap">
                        {getPrimaryInvoiceNumber(c.invoiceNumbers)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {c.dateOfBirth ? formatDate(c.dateOfBirth) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        aria-label="Row actions"
                        className={buttonVariants({ variant: "ghost", size: "icon" })}
                      >
                        <MoreHorizontal className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => { saveListState(); router.push(`/customers/${c.id}`); }}>
                          <User className="mr-2 size-4" /> View
                        </DropdownMenuItem>
                        {canEdit && (
                          <DropdownMenuItem onClick={() => { setEditing(c); setFormOpen(true); }}>
                            <Pencil className="mr-2 size-4" /> Edit
                          </DropdownMenuItem>
                        )}
                        {canDelete && (
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => setDeleting(c)}
                          >
                            <Trash2 className="mr-2 size-4" /> Delete
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{items.length} shown</span>
        {next && (
          <Button type="button" variant="outline" disabled={loading} onClick={() => void load(q, next, true)}>
            {loading ? "Loading…" : "Load more"}
          </Button>
        )}
      </div>

      {canEdit && <CustomerFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        customer={editing}
        onSaved={() => {
          if (uid && uid !== "anon") {
            void invalidateUserCachePrefix(uid, role, "customers:");
          }
          void load(q, null, false, true);
        }}
      />}

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this customer?"
        description={`"${deleting?.name ?? ""}" will be removed from the list. Past bookings and invoices keep their history.`}
        onConfirm={async () => {
          if (!deleting) return;
          const res = await deleteCustomer(deleting.id);
          if (res.ok) {
            toast.success("Customer deleted");
            if (uid && uid !== "anon") {
              void invalidateUserCachePrefix(uid, role, "customers:");
            }
            void load(q, null, false, true);
          }
          else toast.error(res.error);
        }}
      />
      {canDelete && (
        <ConfirmDialog
          open={confirmBulkDelete}
          onOpenChange={setConfirmBulkDelete}
          title={`Delete ${selectedIds.size} selected customers?`}
          description="Customers in active bookings will be skipped. All other selected customers will be removed from the list."
          confirmLabel="Delete selected"
          onConfirm={async () => {
            if (bulkDeleteLockRef.current) return;
            bulkDeleteLockRef.current = true;
            try {
              const idsToDelete = [...selectedIds];
              const deletedIds: string[] = [];
              const failedIds: string[] = [];
              const errors: string[] = [];

              for (let i = 0; i < idsToDelete.length; i += 200) {
                const chunk = idsToDelete.slice(i, i + 200);
                const isLastChunk = i + 200 >= idsToDelete.length;
                try {
                  const res = await deleteCustomersBulk(chunk, { skipRevalidate: !isLastChunk });
                  deletedIds.push(...res.deletedIds);
                  failedIds.push(...res.failedIds);
                  errors.push(...res.errors);
                } catch (error) {
                  console.error("Bulk customer delete chunk failed:", error);
                  failedIds.push(...chunk);
                  errors.push("One or more records could not be deleted due to a request error.");
                }
              }

              const result = {
                deletedIds,
                failedIds,
                errors: Array.from(new Set(errors)),
              };
              reportBulkDelete(result, "customer");
              setSelectedIds(new Set(result.failedIds));
              if (result.deletedIds.length > 0) {
                if (typeof window !== "undefined") {
                  window.sessionStorage.removeItem(CUSTOMERS_LIST_STATE_KEY);
                }
                if (uid && uid !== "anon") {
                  void invalidateUserCachePrefix(uid, role, "customers:");
                }
                const deletedSet = new Set(result.deletedIds);
                setItems((prev) => prev.filter((item) => !deletedSet.has(item.id)));
                void load(q, null, false, true);
              }
            } finally {
              bulkDeleteLockRef.current = false;
            }
          }}
        />
      )}
    </div>
  );
}