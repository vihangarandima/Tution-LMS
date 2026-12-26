import Link from "next/link";
import { bulkStudents } from "@/app/actions";
import { StudentList } from "@/components/StudentList";
import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { showPhone } from "@/lib/phone";
import { addMonths, monthName, monthOf, showDate } from "@/lib/time";

const LIMIT = 200;
export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string; sort?: string }> }) {
  await requireAdmin();
  const s = await searchParams, find = String(s.q ?? "").trim().slice(0, 80), digits = find.replace(/\D/g, "").replace(/^0/, ""), byName = s.sort === "name", now = monthOf(new Date());
  const [students, classes] = await Promise.all([
    q(`SELECT id,name,phone,created_at,count(*) OVER()::int AS total FROM users WHERE role='student' AND ($1='' OR strpos(lower(name),lower($1))>0 OR ($2<>'' AND strpos(phone,$2)>0)) ORDER BY ${byName ? "lower(name), id" : "created_at DESC, id DESC"} LIMIT ${LIMIT}`, [find, digits]),
    q("SELECT id,name FROM classes ORDER BY name"),
  ]);
  const access = await q("SELECT a.user_id, a.month, c.name AS class FROM access a JOIN classes c ON c.id=a.class_id WHERE a.month>=$1 AND a.user_id=ANY($2::int[]) ORDER BY a.month, c.name", [now, students.map((x) => x.id)]);
  const total = students[0]?.total ?? 0, link = (sort: string) => `/admin/students?${new URLSearchParams({ ...(find && { q: find }), sort })}`;
  return <>
    <h1>Students</h1>
    <form className="row gap"><input name="q" defaultValue={find} placeholder="Name or number" aria-label="Find a student" style={{ flex: 1, minWidth: 0 }} />{byName && <input type="hidden" name="sort" value="name" />}<button className="btn quiet">Find</button></form>
    {!total ? <p>{find ? "No student matches." : "Students show here after they create an account."}</p> : <>
      <nav className="tabs" aria-label="Order"><Link href={link("new")} aria-current={byName ? undefined : "page"}>Newest first</Link><Link href={link("name")} aria-current={byName ? "page" : undefined}>A to Z</Link></nav>
      {total > LIMIT && <p className="hint gap">Showing {LIMIT} of {total}. Search to find the others.</p>}
      <StudentList key={find + byName} action={bulkStudents} classes={classes.map((c) => ({ value: String(c.id), label: c.name }))} months={[now, addMonths(now, 1)].map((m) => ({ value: m, label: monthName(m) }))}
        rows={students.map((x) => ({ id: x.id, name: x.name, phone: showPhone(x.phone), joined: showDate(x.created_at), tags: access.filter((a) => a.user_id === x.id).map((a) => `${a.class}, ${monthName(a.month)}`) }))} /></>}
  </>;
}
