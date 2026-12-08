"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, fmtDate } from "@/components/api";
import { Icon } from "@/components/Icon";
import { TypingBox } from "@/components/TypingBox";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { Button, Chip, cx, Empty, PageHeader } from "@/components/ui";

type Note = { id: number; title: string; body: string; category: string; pinned: boolean; updated_at: string };

const CATS = [
  { id: "learning", label: "📚 Learning" },
  { id: "daily", label: "🗓️ Daily" },
  { id: "work", label: "💼 Work" },
  { id: "personal", label: "🙂 Personal" },
  { id: "other", label: "📎 Other" },
];

const templates = (): { label: string; category: string; title: string; body: string }[] => [
  {
    label: "Lesson notes",
    category: "learning",
    title: "Lesson: ",
    body: "Subject:\nTeacher:\nDate: " + new Date().toLocaleDateString() + "\n\nKey points\n• \n• \n• \n\nNew words\n• \n\nQuestions to ask\n• \n\nSummary\n",
  },
  {
    label: "Homework",
    category: "learning",
    title: "Homework – ",
    body: "Subject:\nGiven by:\nDue date:\n\nTasks\n☐ \n☐ \n☐ \n\nNotes\n",
  },
  {
    label: "Daily plan",
    category: "daily",
    title: "Plan for " + new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" }),
    body: "Top 3 today\n☐ \n☐ \n☐ \n\nOther tasks\n☐ \n\nHealth\n☐ Drink water\n☐ Walk 30 min\n\nNotes\n",
  },
  {
    label: "Doctor visit",
    category: "personal",
    title: "Doctor – " + new Date().toLocaleDateString([], { day: "numeric", month: "short" }),
    body:
      "Doctor:\nHospital / clinic:\nDate: " +
      new Date().toLocaleDateString() +
      "\n\nWhy I went\n• \n\nWhat the doctor said\n(tap 🎙 Record voice — the doctor's words are written below)\n\nMedicines (name – dose – when)\n☐ \n☐ \n\nTests to do\n☐ \n\nFood / water / exercise advice\n• \n\nNext visit:\n",
  },
  {
    label: "Meeting / work",
    category: "work",
    title: "Meeting – ",
    body: "Date:\nPeople:\n\nAgenda\n• \n\nDecisions\n• \n\nAction items\n☐ \n",
  },
];

const TEMPLATE_LABELS = ["Lesson notes", "Homework", "Daily plan", "Doctor visit", "Meeting / work"];

export default function NotesPage() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState<Note | null>(null);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest note, so quick updates (e.g. words arriving while recording) never overwrite each other.
  const activeRef = useRef<Note | null>(null);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (cat) params.set("category", cat);
    if (q) params.set("q", q);
    const r = await api<{ notes: Note[] }>(`/api/notes?${params}`);
    setNotes(r.notes);
    return r.notes;
  }, [cat, q]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  // Open a note from ?open=<id> (links from the dashboard).
  useEffect(() => {
    const id = Number(new URLSearchParams(location.search).get("open"));
    if (!id) return;
    api<{ notes: Note[] }>("/api/notes").then((r) => {
      const n = r.notes.find((x) => x.id === id);
      if (n) setActive(n);
    });
  }, []);

  useEffect(() => {
    const on = () => load();
    window.addEventListener("notes-changed", on);
    return () => window.removeEventListener("notes-changed", on);
  }, [load]);

  async function create(t?: ReturnType<typeof templates>[number]) {
    const r = await api<{ note: Note }>("/api/notes", {
      body: { title: t?.title ?? "", body: t?.body ?? "", category: t?.category ?? cat ?? "daily" },
    });
    setActive(r.note);
    setNotes((n) => [r.note, ...(n ?? [])]);
  }

  function update(patch: Partial<Note>) {
    const cur = activeRef.current;
    if (!cur) return;
    const next = { ...cur, ...patch };
    activeRef.current = next;
    setActive(next);
    setNotes((ns) => ns?.map((n) => (n.id === next.id ? { ...next, updated_at: new Date().toISOString() } : n)) ?? ns);
    setSaving("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      await api(`/api/notes/${next.id}`, {
        method: "PATCH",
        body: { title: next.title, body: next.body, category: next.category, pinned: next.pinned },
      });
      setSaving("saved");
    }, 700);
  }

  async function remove() {
    if (!active || !confirm("Delete this note?")) return;
    await api(`/api/notes/${active.id}`, { method: "DELETE" });
    setNotes((n) => n?.filter((x) => x.id !== active.id) ?? n);
    setActive(null);
  }

  const list = (
    <div className={cx("space-y-3", active && "hidden lg:block")}>
      <div className="relative">
        <Icon name="search" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes…" className="input pl-9" />
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        <Chip active={!cat} onClick={() => setCat(null)} color="notes">
          All
        </Chip>
        {CATS.map((c) => (
          <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)} color="notes">
            {c.label}
          </Chip>
        ))}
      </div>
      {notes?.length === 0 && <Empty icon="notes" title="No notes here" text="Create one, use a template, or speak with the mic." />}
      <ul className="space-y-2">
        {notes?.map((n) => (
          <li key={n.id}>
            <button
              onClick={() => setActive(n)}
              className={cx(
                "w-full rounded-xl border bg-surface p-3 text-left transition hover:border-notes",
                active?.id === n.id ? "border-notes ring-2 ring-notes/20" : "border-line",
              )}
            >
              <div className="flex items-center gap-2">
                {n.pinned && <Icon name="pin" className="size-3.5 text-notes" />}
                <span className="min-w-0 flex-1 truncate font-medium">{n.title || "Untitled"}</span>
                <span className="text-xs text-muted">{fmtDate(n.updated_at)}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-sm text-muted">{n.body || "Empty note"}</p>
              <span className="mt-1.5 inline-block text-xs text-muted">{CATS.find((c) => c.id === n.category)?.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Notebook"
        subtitle="Learning, daily work and everything else"
        icon="notes"
        color="notes"
        action={
          <Button onClick={() => create()}>
            <Icon name="plus" className="size-4" /> <span className="hidden sm:inline">New note</span>
          </Button>
        }
      />

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {TEMPLATE_LABELS.map((label, i) => (
          <button
            key={label}
            onClick={() => create(templates()[i])}
            className="whitespace-nowrap rounded-xl border border-dashed border-line bg-surface px-3 py-2 text-sm text-muted transition hover:border-notes hover:text-ink"
          >
            + {label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        {list}
        {active ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setActive(null)}>
                ← Back
              </Button>
              <select value={active.category} onChange={(e) => update({ category: e.target.value })} className="input w-auto py-1.5 text-sm">
                {CATS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <button
                onClick={() => update({ pinned: !active.pinned })}
                className={cx("rounded-lg p-2", active.pinned ? "text-notes" : "text-muted hover:bg-surface-2")}
                title="Pin"
              >
                <Icon name="pin" className="size-4" />
              </button>
              <span className="ml-auto text-xs text-muted">{saving === "saving" ? "Saving…" : saving === "saved" ? "Saved ✓" : ""}</span>
              <Button variant="danger" size="sm" onClick={remove}>
                <Icon name="trash" className="size-4" />
              </Button>
            </div>
            <input
              value={active.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="Title"
              className="w-full bg-transparent text-2xl font-semibold outline-none placeholder:text-muted/50"
            />
            <VoiceRecorder noteId={active.id} onAppend={(text) => update({ body: (activeRef.current?.body ?? "") + text })} />
            <TypingBox value={active.body} onChange={(body) => update({ body })} placeholder="Start writing… or tap Speak" rows={16} />
          </div>
        ) : (
          <div className="hidden rounded-2xl border border-dashed border-line lg:grid lg:place-items-center">
            <Empty icon="book" title="Pick a note or create a new one" text="Type in English, සිංහල (Singlish) or தமிழ் — or dictate with your voice." />
          </div>
        )}
      </div>
    </div>
  );
}
