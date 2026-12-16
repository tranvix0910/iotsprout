import Link from "next/link";

const links = [
  ["/admin", "Statistics"],
  ["/admin/users", "Users"],
  ["/admin/reports", "Reports"],
  ["/admin/audit", "Audit log"],
] as const;

export function AdminNav() {
  return (
    <nav aria-label="Admin" className="flex gap-4 text-sm">
      {links.map(([href, label]) => (
        <Link key={href} href={href} className="text-stone-300 hover:text-stone-100">
          {label}
        </Link>
      ))}
    </nav>
  );
}
