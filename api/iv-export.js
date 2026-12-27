// Every set of interview answers as a download, for later processing. Needs the metrics sign-in.
// GET /api/iv-export?format=json  one object per set of answers, with the questions, the belief each tests,
//                                 and the numbers both as typed and as parsed values (pack_inputs)
// GET /api/iv-export?format=csv   one row per set of answers, one column per question and number field.
//                                 Answers you corrected after a call show as corrected; add &as=sent for the
//                                 answers as each person sent them. The JSON has both (answers and as_sent).
import { json, hasSession, storeConfig } from "./_lib.js";
import { QUESTIONS, NUMBERS, TESTS, VERSION } from "./_iv-schema.js";
import { loadAll, numbersParsed } from "./_iv.js";

const iso = (t) => (t ? new Date(t).toISOString() : "");

function toRecords(invites, responses, asSent) {
  const byToken = new Map(invites.map((i) => [i.token, i]));
  return responses.map((r) => {
    const inv = r.invite ? byToken.get(r.invite) : null;
    const sent = r.original || (r.source === "call" ? null : { answers: r.answers, numbers: r.numbers, note: r.note });
    const use = asSent ? sent || { answers: {}, numbers: {}, note: "" } : r;
    return {
      id: r.id, source: r.source, form: r.mode, schema: r.schema,
      invited: inv ? { name: inv.name, company: inv.company, role: inv.role, email: inv.email, intro: inv.intro, notes: inv.notes, created: iso(inv.created) } : null,
      contact: r.contact || {}, started: iso(r.created), submitted: iso(r.submitted), updated: iso(r.updated), saves: r.saves || 1,
      country: r.country || "", language: r.lang || "", seconds_to_send: r.seconds ?? null, bot_check: r.botCheck || "", flags: r.flags || [],
      reviewed: iso(r.reviewed), changed_by_you: iso(r.editedByYou), call_notes: r.callNotes || "",
      changed_after_review: Boolean(r.reviewedBefore && !r.reviewed),
      answers: use.answers || {}, numbers: use.numbers || {}, pack_inputs: asSent ? numbersParsed(use.numbers || {}) : r.parsed || {}, note: use.note || "",
      as_sent: sent, your_earlier: r.yourEarlier || null,
    };
  });
}

const cell = (v) => {
  const s = v == null ? "" : String(v);
  // Quote everything, and stop a spreadsheet from running a cell that starts like a formula.
  return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
};

function toCsv(records) {
  const head = ["id", "source", "form", "name", "company", "role", "email", "invited_as", "wants_summary", "started", "submitted", "updated", "country", "flags", "seconds_to_send", "bot_check",
    "reviewed", "changed_by_you", "changed_after_review", "call_notes",
    ...QUESTIONS.map((q) => q.id), ...NUMBERS.flatMap((f) => (f.type === "num" ? [f.id, f.id + "_value"] : [f.id])), "note"];
  const rows = records.map((r) => {
    const c = r.contact, inv = r.invited;
    return [r.id, r.source, r.form, c.name || (inv && inv.name) || "", c.company || (inv && inv.company) || "", c.role || (inv && inv.role) || "",
      c.email || (inv && inv.email) || "", inv ? [inv.name, inv.company].filter(Boolean).join(", ") : "", c.summary ? "yes" : "", r.started, r.submitted, r.updated, r.country, r.flags.join("; "), r.seconds_to_send ?? "", r.bot_check,
      r.reviewed, r.changed_by_you, r.changed_after_review ? "yes" : "", r.call_notes,
      ...QUESTIONS.map((q) => r.answers[q.id] || ""),
      ...NUMBERS.flatMap((f) => (f.type === "num" ? [r.numbers[f.id] || "", r.pack_inputs[f.id] ?? ""] : [r.numbers[f.id] || ""])), r.note];
  });
  return "\ufeff" + [head, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export async function GET(req) {
  if (!hasSession(req)) return json({ error: "signed-out" }, 401);
  if (!storeConfig()) return json({ error: "no-store" }, 503);
  const u = new URL(req.url).searchParams;
  const format = u.get("format") === "csv" ? "csv" : "json";
  const asSent = u.get("as") === "sent";
  try {
    const { invites, responses } = await loadAll();
    const records = toRecords(invites, responses, asSent);
    const stamp = new Date().toISOString().slice(0, 10);
    const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Content-Disposition": `attachment; filename="roibot-interviews-${stamp}${asSent ? "-as-sent" : ""}.${format}"` };
    if (format === "csv") return new Response(toCsv(records), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });
    const body = {
      exported: new Date().toISOString(), schema: VERSION,
      questions: QUESTIONS.map((q) => ({ id: q.id, text: q.q, tests: TESTS[q.id] || [] })),
      numbers: NUMBERS.map((f) => ({ id: f.id, label: f.label, unit: f.unit || "", type: f.type })),
      responses: records,
    };
    return new Response(JSON.stringify(body, null, 2), { headers: { ...headers, "Content-Type": "application/json" } });
  } catch {
    return json({ error: "store-error" }, 502);
  }
}
