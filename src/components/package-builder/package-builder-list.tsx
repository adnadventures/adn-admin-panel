'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Pencil, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  deleteSavedPackage,
  getPackageBasePrice,
  getPackageDisplayName,
  getPackageDurationLabel,
  listSavedPackages,
  type SavedBrochurePackage,
} from '@/lib/package-builder/package-storage';

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PackageBuilderList() {
  const [packages, setPackages] = useState<SavedBrochurePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SavedBrochurePackage | null>(null);

  const loadPackages = () => {
    setLoading(true);
    setError(null);
    try {
      setPackages(listSavedPackages());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load saved packages.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPackages();
  }, []);

  const filteredPackages = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return packages;
    return packages.filter((pkg) => {
      const name = getPackageDisplayName(pkg.data).toLocaleLowerCase();
      const dest = (pkg.data.cover.destination || '').toLocaleLowerCase();
      return name.includes(q) || dest.includes(q);
    });
  }, [packages, query]);

  if (loading) {
    return (
      <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
        Loading saved packages…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-sm font-medium text-destructive">{error}</p>
        <Button type="button" variant="outline" className="mt-3" onClick={loadPackages}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="space-y-2">
          <Label htmlFor="package-search-query">Package or destination</Label>
          <div className="relative">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="package-search-query"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by package name or destination"
              className="pl-9"
            />
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!query.trim()}
          onClick={() => setQuery('')}
        >
          <X className="mr-2 size-4" /> Clear
        </Button>
      </div>

      {packages.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center sm:p-12">
          <h2 className="text-lg font-semibold">No packages yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Create your first tour package brochure and export it as an A4 PDF.
          </p>
          <Link href="/package-builder/new" className={`${buttonVariants()} mt-4`}>
            Create your first package
          </Link>
        </div>
      ) : filteredPackages.length === 0 ? (
        <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
          No packages match your search.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm text-muted-foreground">
            <span>
              Showing {filteredPackages.length} of {packages.length} packages
            </span>
          </div>
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="bg-muted/70 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Package Name</th>
                <th className="px-4 py-3 font-medium">Destination</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 text-right font-medium">Package Price</th>
                <th className="px-4 py-3 font-medium">Last Updated</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredPackages.map((pkg) => {
                const displayName = getPackageDisplayName(pkg.data);
                const destination = pkg.data.cover.destination?.trim() || '—';
                const duration = getPackageDurationLabel(pkg.data);
                const price = getPackageBasePrice(pkg.data);
                return (
                  <tr key={pkg.id} className="hover:bg-muted/40">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/package-builder/${pkg.id}/edit`}
                        className="text-primary underline-offset-4 hover:underline"
                      >
                        {displayName}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{destination}</td>
                    <td className="px-4 py-3">{duration}</td>
                    <td className="px-4 py-3 text-right font-medium">{price}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatUpdatedAt(pkg.updatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/package-builder/${pkg.id}/edit`}
                          className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        >
                          <Pencil className="mr-1.5 size-3.5" /> Edit
                        </Link>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => setDeleteTarget(pkg)}
                        >
                          <Trash2 className="mr-1.5 size-3.5" /> Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete saved package?"
        description={
          deleteTarget
            ? `"${getPackageDisplayName(deleteTarget.data)}" will be permanently removed from your saved packages.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            deleteSavedPackage(deleteTarget.id);
            toast.success('Package deleted');
            setDeleteTarget(null);
            loadPackages();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to delete package.');
          }
        }}
      />
    </div>
  );
}
