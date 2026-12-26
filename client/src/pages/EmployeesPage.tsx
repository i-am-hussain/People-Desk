import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Archive, ArchiveRestore, ArrowUpDown, Pencil, Plus, Search, Users, X } from "lucide-react";
import { apiGet, apiPost, errorMessage, type PaginationMeta } from "../lib/api";
import { cn, formatDate } from "../lib/cn";
import { useApiData, useDebouncedValue } from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableWrap,
} from "../components/ui";
import type { Department, EmployeeBasic } from "../types";

const PAGE_SIZE = 10;

export default function EmployeesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user!.role;
  const canManage = role === "admin" || role === "hr";

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState("");
  const [archived, setArchived] = useState("false");
  const [sort, setSort] = useState("name");
  const [order, setOrder] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);

  const [archiveTarget, setArchiveTarget] = useState<EmployeeBasic | null>(null);
  const [archiveMode, setArchiveMode] = useState<"archive" | "restore">("archive");
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, department, status, archived, sort, order]);

  const departments = useApiData<Department[]>(
    () =>
      canManage
        ? apiGet<Department[]>("/departments")
            .then((response) => response.data)
            .catch(() => [])
        : Promise.resolve([]),
    [canManage],
    [],
  );

  const { data, loading, error, reload } = useApiData<{ items: EmployeeBasic[]; meta: PaginationMeta }>(
    () =>
      apiGet<EmployeeBasic[]>("/employees", {
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        department: canManage ? department || undefined : undefined,
        status: status || undefined,
        archived: canManage ? archived : "false",
        sort,
        order,
      }).then((response) => ({
        items: response.data,
        meta: response.meta ?? { page, limit: PAGE_SIZE, total: 0, totalPages: 1 },
      })),
    [page, debouncedSearch, department, status, archived, sort, order, canManage],
    { items: [], meta: { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 } },
  );

  const hasFilters = !!(search || department || status || (canManage && archived !== "false"));
  const clearFilters = () => {
    setSearch("");
    setDepartment("");
    setStatus("");
    setArchived("false");
  };

  const title = role === "manager" ? "My Team" : role === "employee" ? "Employee Directory" : "Employees";
  const description =
    role === "manager"
      ? "The employees who report directly to you. Sensitive details stay on each profile."
      : role === "employee"
        ? "Find colleagues across the company. Contact and personal details are private."
        : "Create, search and maintain employee records, departments and reporting lines.";

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await apiPost(`/employees/${archiveTarget.id}/${archiveMode}`, {});
      toast.success(
        archiveMode === "archive"
          ? `${archiveTarget.fullName} was archived.`
          : `${archiveTarget.fullName} was restored.`,
      );
      setArchiveTarget(null);
      reload();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setArchiving(false);
    }
  };

  const rows = useMemo(() => data.items, [data.items]);

  return (
    <div>
      <PageHeader
        title={title}
        description={description}
        actions={
          canManage ? (
            <Link
              to="/employees/new"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 dark:bg-brand-600 px-3.5 py-2 text-sm font-medium text-white dark:text-white shadow-sm hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add employee
            </Link>
          ) : null
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-700 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder="Search by name, employee ID or email"
              className="pl-9"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search employees"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage ? (
              <Select
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
                aria-label="Filter by department"
                className="w-auto min-w-40"
              >
                <option value="">All departments</option>
                {departments.data
                  .filter((item) => item.isActive || item.id === department)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </Select>
            ) : null}
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter by employment status"
              className="w-auto min-w-36"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="probation">Probation</option>
              <option value="on_leave">On leave</option>
              {canManage ? <option value="terminated">Terminated</option> : null}
            </Select>
            {canManage ? (
              <Select
                value={archived}
                onChange={(event) => setArchived(event.target.value)}
                aria-label="Filter archived records"
                className="w-auto min-w-36"
              >
                <option value="false">Current records</option>
                <option value="true">Archived only</option>
                <option value="all">All records</option>
              </Select>
            ) : null}
            <Select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              aria-label="Sort employees"
              className="w-auto min-w-36"
            >
              <option value="name">Sort: Name</option>
              <option value="employeeId">Sort: Employee ID</option>
              <option value="email">Sort: Email</option>
              <option value="hireDate">Sort: Hire date</option>
              <option value="employmentStatus">Sort: Status</option>
            </Select>
            <Button
              variant="outline"
              size="md"
              icon={ArrowUpDown}
              onClick={() => setOrder((value) => (value === "asc" ? "desc" : "asc"))}
              aria-label={`Sort ${order === "asc" ? "descending" : "ascending"}`}
            >
              {order === "asc" ? "A → Z" : "Z → A"}
            </Button>
          </div>
        </div>

        {hasFilters ? (
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 px-4 py-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Filters are active. Results update automatically.</span>
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 font-medium text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
            </button>
          </div>
        ) : null}

        {loading && rows.length === 0 ? (
          <LoadingState label="Loading employees…" />
        ) : error && rows.length === 0 ? (
          <ErrorState message={error.message} onRetry={reload} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasFilters ? "No employees match your filters" : "No employees to show yet"}
            description={
              hasFilters
                ? "Try a different search term or clear the filters."
                : canManage
                  ? "Add your first employee to get started."
                  : "Employee records will appear here once HR adds them."
            }
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : canManage ? (
                <Link
                  to="/employees/new"
                  className="inline-flex items-center gap-2 rounded-lg bg-brand-600 dark:bg-brand-600 px-3.5 py-2 text-sm font-medium text-white dark:text-white hover:bg-brand-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add employee
                </Link>
              ) : null
            }
          />
        ) : (
          <>
            <TableWrap>
              <table className="table-base">
                <thead className="table-head">
                  <tr>
                    <th scope="col" className="table-th">
                      Employee
                    </th>
                    <th scope="col" className="table-th hidden sm:table-cell">
                      Employee ID
                    </th>
                    <th scope="col" className="table-th hidden md:table-cell">
                      Department
                    </th>
                    <th scope="col" className="table-th hidden lg:table-cell">
                      Job title
                    </th>
                    <th scope="col" className="table-th">
                      Status
                    </th>
                    <th scope="col" className="table-th hidden xl:table-cell">
                      Hire date
                    </th>
                    <th scope="col" className="table-th text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className={cn("divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-800", loading && "opacity-60")}>
                  {rows.map((employee) => {
                    const canOpen = role !== "employee";
                    return (
                      <tr key={employee.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70">
                        <td className="table-td">
                          <div className="flex items-center gap-3">
                            <Avatar name={employee.fullName} />
                            <div className="min-w-0">
                              {canOpen ? (
                                <Link
                                  to={`/employees/${employee.id}`}
                                  className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-brand-700 dark:hover:text-brand-300"
                                >
                                  {employee.fullName}
                                </Link>
                              ) : (
                                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {employee.fullName}
                                </span>
                              )}
                              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{employee.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="table-td hidden font-mono text-xs sm:table-cell">{employee.employeeId}</td>
                        <td className="table-td hidden md:table-cell">{employee.department?.name ?? "—"}</td>
                        <td className="table-td hidden lg:table-cell">{employee.jobTitle?.title ?? "—"}</td>
                        <td className="table-td">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={employee.employmentStatus} />
                            {employee.archivedAt ? <Badge color="slate">Archived</Badge> : null}
                          </div>
                        </td>
                        <td className="table-td hidden whitespace-nowrap xl:table-cell">
                          {formatDate(employee.hireDate)}
                        </td>
                        <td className="table-td">
                          <div className="flex items-center justify-end gap-1.5">
                            {canOpen ? (
                              <Link
                                to={`/employees/${employee.id}`}
                                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
                              >
                                View
                              </Link>
                            ) : null}
                            {canManage ? (
                              <>
                                <Link
                                  to={`/employees/${employee.id}/edit`}
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  aria-label={`Edit ${employee.fullName}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                                {employee.archivedAt ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setArchiveMode("restore");
                                      setArchiveTarget(employee);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/30"
                                    aria-label={`Restore ${employee.fullName}`}
                                  >
                                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setArchiveMode("archive");
                                      setArchiveTarget(employee);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/30"
                                    aria-label={`Archive ${employee.fullName}`}
                                  >
                                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableWrap>
            <Pagination meta={data.meta} onPageChange={setPage} itemLabel="employees" />
          </>
        )}
      </Card>

      <ConfirmDialog
        open={!!archiveTarget}
        title={archiveMode === "archive" ? "Archive employee" : "Restore employee"}
        message={
          archiveMode === "archive" ? (
            <>
              <p>
                Archive <strong>{archiveTarget?.fullName}</strong> ({archiveTarget?.employeeId})?
              </p>
              <p className="mt-2">
                The record will be marked as terminated and hidden from the directory. Any linked sign-in account
                will be deactivated. You can restore the record later.
              </p>
            </>
          ) : (
            <>
              <p>
                Restore <strong>{archiveTarget?.fullName}</strong> ({archiveTarget?.employeeId})?
              </p>
              <p className="mt-2">
                The record will become active again. A linked sign-in account stays deactivated until an
                administrator reactivates it on the Users &amp; Roles page.
              </p>
            </>
          )
        }
        confirmLabel={archiveMode === "archive" ? "Archive employee" : "Restore employee"}
        tone={archiveMode === "archive" ? "danger" : "primary"}
        loading={archiving}
        onConfirm={confirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}

