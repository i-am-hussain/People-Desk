import { useEffect, useState } from "react";
import { Search, ShieldCheck } from "lucide-react";
import { apiGet, type PaginationMeta } from "../lib/api";
import { formatDateTime, roleLabel, titleCase } from "../lib/cn";
import { useApiData, useDebouncedValue } from "../hooks/useApiData";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  TableWrap,
  type BadgeColor,
} from "../components/ui";
import type { AuditLogEntry } from "../types";

const PAGE_SIZE = 20;

const ENTITY_TYPES = [
  "employee",
  "leave",
  "attendance",
  "payroll",
  "review",
  "review_cycle",
  "document",
  "announcement",
  "user",
  "department",
  "job_title",
  "system",
];

function actionColor(action: string): BadgeColor {
  if (action.startsWith("leave")) return "blue";
  if (action.startsWith("employee")) return "brand";
  if (action.startsWith("attendance")) return "amber";
  if (action.startsWith("payroll")) return "green";
  if (action.startsWith("review")) return "violet";
  if (action.startsWith("user")) return "slate";
  return "slate";
}

export default function AuditLogPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, entityType, from, to]);

  const { data, loading, error, reload } = useApiData<{ items: AuditLogEntry[]; meta: PaginationMeta }>(
    () =>
      apiGet<AuditLogEntry[]>("/audit-logs", {
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        entityType: entityType || undefined,
        from: from || undefined,
        to: to || undefined,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page, debouncedSearch, entityType, from, to],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const hasFilters = !!(search || entityType || from || to);

  return (
    <div>
      <PageHeader
        title="Audit Log"
        description="A history of important changes: employee updates, leave decisions, attendance corrections, payroll changes and role changes."
      />

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 dark:border-slate-700 p-4">
          <div className="relative min-w-48 flex-1">
            <label htmlFor="auditSearch" className="sr-only">
              Search audit log
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <Input
              id="auditSearch"
              type="search"
              placeholder="Search summary, actor or action"
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Field label="Record type" htmlFor="auditEntity" className="w-full sm:w-auto">
            <Select
              id="auditEntity"
              value={entityType}
              onChange={(event) => setEntityType(event.target.value)}
              className="sm:w-44"
            >
              <option value="">All types</option>
              {ENTITY_TYPES.map((item) => (
                <option key={item} value={item}>
                  {titleCase(item)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From" htmlFor="auditFrom" className="w-full sm:w-auto">
            <Input
              id="auditFrom"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className="sm:w-40"
            />
          </Field>
          <Field label="To" htmlFor="auditTo" className="w-full sm:w-auto">
            <Input
              id="auditTo"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className="sm:w-40"
            />
          </Field>
          {hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              className="mb-0.5"
              onClick={() => {
                setSearch("");
                setEntityType("");
                setFrom("");
                setTo("");
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>

        {loading && data.items.length === 0 ? (
          <LoadingState label="Loading audit history…" />
        ) : error && data.items.length === 0 ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title={hasFilters ? "No audit entries match your filters" : "No audit entries yet"}
            description={
              hasFilters
                ? "Try a different search, record type or date range."
                : "Important changes will be recorded here as they happen."
            }
          />
        ) : (
          <>
            <TableWrap>
              <table className="table-base">
                <thead className="table-head">
                  <tr>
                    <th scope="col" className="table-th">Time</th>
                    <th scope="col" className="table-th">Actor</th>
                    <th scope="col" className="table-th">Action</th>
                    <th scope="col" className="table-th">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                      <td className="table-td whitespace-nowrap align-top">
                        <span className="text-xs text-slate-600 dark:text-slate-400">{formatDateTime(entry.createdAt)}</span>
                      </td>
                      <td className="table-td align-top">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{entry.actorName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{entry.actorRole ? roleLabel(entry.actorRole) : "System"}</p>
                      </td>
                      <td className="table-td align-top">
                        <Badge color={actionColor(entry.action)}>{entry.action.replace(/\./g, " · ")}</Badge>
                      </td>
                      <td className="table-td align-top">
                        <p className="text-sm text-slate-700 dark:text-slate-300">{entry.summary}</p>
                        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{titleCase(entry.entityType)}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="entries" />
          </>
        )}
      </Card>
    </div>
  );
}
