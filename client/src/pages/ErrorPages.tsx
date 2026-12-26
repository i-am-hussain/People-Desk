import { Link } from "react-router-dom";
import { ArrowLeft, ShieldAlert, SearchX } from "lucide-react";
import { Card } from "../components/ui";

function ErrorLayout({
  icon,
  code,
  title,
  description,
}: {
  icon: React.ReactNode;
  code: string;
  title: string;
  description: string;
}) {
  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <span className="mx-auto inline-flex rounded-full bg-slate-100 dark:bg-slate-800 p-4 text-slate-500 dark:text-slate-400">{icon}</span>
      <p className="mt-4 text-xs font-semibold tracking-widest text-slate-400 dark:text-slate-500 uppercase">{code}</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{description}</p>
      <Link
        to="/dashboard"
        className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 dark:bg-brand-600 px-4 py-2 text-sm font-medium text-white dark:text-white hover:bg-brand-700"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to dashboard
      </Link>
    </Card>
  );
}

export function ForbiddenPage() {
  return (
    <ErrorLayout
      icon={<ShieldAlert className="h-8 w-8" aria-hidden="true" />}
      code="403 · Access denied"
      title="You do not have access to this page"
      description="Your role does not include this area of the system. If you think this is a mistake, contact an administrator."
    />
  );
}

export function NotFoundPage() {
  return (
    <ErrorLayout
      icon={<SearchX className="h-8 w-8" aria-hidden="true" />}
      code="404 · Not found"
      title="We could not find that page"
      description="The page may have moved, or the address may be incorrect. Use the navigation to get back on track."
    />
  );
}
