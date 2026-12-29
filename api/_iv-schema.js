// The operator interview: the same questions and number fields as the interview guide Doc.
// Files that start with "_" are not routes. The public form gets SECTIONS, NUMBERS and SHORT from
// /api/iv-form; TESTS (which belief each question checks) only goes into the private export.
export const VERSION = "2026-12-27";

export const SECTIONS = [
  { id: "A", title: "Your operation today", questions: [
    { id: "A1", q: "Tell us about the operation: sites, size, customers and the kinds of products you handle." },
    { id: "A2", q: "How are orders picked today, and what technology is already on the floor?" },
    { id: "A3", q: "Which WMS do you run, and who looks after the integrations?" },
  ] },
  { id: "B", title: "How you decide on technology", questions: [
    { id: "B1", q: "Walk us through the last technology you bought, or chose not to buy. What tipped it?" },
    { id: "B2", q: "What number do you look at first when you judge an investment?", chips: ["Cost per unit shipped", "Cost per order", "Payback in months", "Labor hours saved", "Throughput"] },
    { id: "B3", q: "What payback do you need, and how long are your typical client contracts?", chips: ["Under 12 months", "12 to 24 months", "24 to 36 months", "Longer"] },
    { id: "B4", q: "How much of your volume comes from your largest customer? Would you invest for one customer?" },
    { id: "B5", q: "What are you weighing for the next 12 months, and what is holding it back?" },
  ] },
  { id: "C", title: "Normal weeks, peak and spikes", questions: [
    { id: "C1", q: "How different is a normal week from your peak week?" },
    { id: "C2", q: "Tell us about the last time a customer's volume jumped without warning. What happened?" },
    { id: "C3", q: "Do you size staff and equipment for a normal week, for peak, or in between?", chips: ["A normal week", "Peak", "In between"] },
  ] },
  { id: "D", title: "Exceptions and data", questions: [
    { id: "D1", q: "Which exceptions take the most time: short picks, damage, late inbound, or something else?", chips: ["Short picks", "Damage", "Late inbound", "Wrong labels", "Returns"] },
    { id: "D2", q: "Roughly how many hours a week go to fixing exceptions or data outside the WMS?" },
    { id: "D3", q: "Have unit-of-measure or item data mismatches caused chargebacks or rework? How much?" },
    { id: "D4", q: "Before a new system goes in, how do you check that your data can feed it?" },
  ] },
  { id: "E", title: "When the automation stops (skip if you have none yet)", questions: [
    { id: "E1", q: "If your robots or automation stopped for a shift, how much volume could you still move?", chips: ["Almost none", "About a quarter", "About half", "Most of it", "We have no automation"] },
    { id: "E2", q: "How long does recovery take, and how much manual capacity do you keep for it?" },
  ] },
  { id: "F", title: "People and the physical work", questions: [
    { id: "F1", q: "What is the hardest physical task on your floor today?" },
    { id: "F2", q: "Has an automation project ever made another job harder?" },
  ] },
  { id: "G", title: "Process before robots", questions: [
    { id: "G1", q: "Have you fixed a process instead of buying technology? What did it save?" },
    { id: "G2", q: "How often do you change slotting or the layout, and what drives it?", chips: ["Weekly", "Monthly", "Each season", "Rarely"] },
  ] },
  { id: "R", title: "Seeing it before you buy", questions: [
    { id: "R1", q: "If you could see cost per unit and payback for your own floor before buying robots, what would that change?" },
    { id: "R2", q: "Who would use a result like that, and who would sign off on paying for it?" },
    { id: "R3", q: "What would you expect to pay for a study like that, or per site each year?" },
    { id: "R4", q: "What would make you not trust the result?" },
  ] },
];

// type: "num" takes a number or a rough range as text; "choice" is a list; "text" is free text.
export const NUMBER_GROUPS = [
  { title: "Building and layout", fields: [
    { id: "site_sqft", label: "Building size", unit: "sq ft", type: "num" },
    { id: "pick_area_sqft", label: "Picking area size", unit: "sq ft", type: "num" },
    { id: "aisles", label: "Number of pick aisles", type: "num" },
    { id: "aisle_length_ft", label: "Typical aisle length", unit: "ft", type: "num" },
    { id: "storage_type", label: "Storage", type: "choice", options: ["Shelving", "Pallet rack", "Carton flow", "Mixed", "Other"] },
    { id: "skus_active", label: "Active SKUs", type: "num" },
    { id: "heavy_share", label: "Share of units over 50 lb", unit: "%", type: "num" },
  ] },
  { title: "Orders and volume", fields: [
    { id: "orders_normal_day", label: "Orders on a normal day", unit: "orders/day", type: "num" },
    { id: "orders_peak_day", label: "Orders on a peak day", unit: "orders/day", type: "num" },
    { id: "lines_per_order", label: "Average lines per order", unit: "lines", type: "num" },
    { id: "units_per_line", label: "Average units per line", unit: "units", type: "num" },
    { id: "spike_multiple", label: "Largest sudden jump against a normal day", unit: "x normal", type: "num" },
    { id: "spike_notice_days", label: "Warning you get before a spike", unit: "days", type: "num" },
  ] },
  { title: "People and cost", fields: [
    { id: "pick_method", label: "How orders are picked", type: "choice", options: ["One order at a time", "Batch", "Zone", "Cluster (cart)", "Goods-to-person", "Mixed"] },
    { id: "pickers_per_shift", label: "Pickers on a normal shift", unit: "people", type: "num" },
    { id: "shifts_per_day", label: "Shifts a day", type: "num" },
    { id: "hours_per_shift", label: "Hours a shift", unit: "hours", type: "num" },
    { id: "loaded_cost_hour", label: "Loaded labor cost", unit: "$/hour", type: "num" },
    { id: "units_per_labor_hour", label: "Units picked per labor hour now", unit: "units/hour", type: "num" },
    { id: "cost_per_unit_now", label: "Fulfillment cost per unit or order now", unit: "$", type: "num" },
  ] },
  { title: "Contracts and payback", fields: [
    { id: "contract_months", label: "Typical client contract length", unit: "months", type: "num" },
    { id: "payback_months_required", label: "Payback you require", unit: "months", type: "num" },
    { id: "largest_customer_share", label: "Share of volume from your largest customer", unit: "%", type: "num" },
  ] },
  { title: "Exceptions and data", fields: [
    { id: "short_pick_rate", label: "Lines short-picked", unit: "% of lines", type: "num" },
    { id: "exception_hours_week", label: "Hours a week on exceptions", unit: "hours", type: "num" },
    { id: "data_fix_hours_week", label: "Hours a week fixing data between systems", unit: "hours", type: "num" },
    { id: "chargebacks_month", label: "Retailer chargebacks", unit: "$/month", type: "num" },
  ] },
  { title: "When automation stops", fields: [
    { id: "downtime_hours_month", label: "Automation downtime", unit: "hours/month", type: "num" },
    { id: "manual_capacity_pct", label: "Volume you can move by hand when automation stops", unit: "% of normal", type: "num" },
    { id: "wms_and_robots", label: "WMS name, and any robots on site (vendor and count)", type: "text" },
  ] },
];

export const NUMBERS = NUMBER_GROUPS.flatMap((g) => g.fields);
export const QUESTIONS = SECTIONS.flatMap((s) => s.questions);

// The short form: the starred questions in the guide (chips are quick answers that fill the text box) and the numbers the scorecard needs first.
export const SHORT = {
  questions: ["A1", "A2", "B1", "B2", "B3", "B5", "C1", "D1", "E1", "R1", "R3"],
  numbers: ["orders_normal_day", "orders_peak_day", "lines_per_order", "pick_method", "pickers_per_shift", "shifts_per_day", "hours_per_shift", "loaded_cost_hour",
    "cost_per_unit_now", "contract_months", "payback_months_required", "manual_capacity_pct", "aisles", "wms_and_robots"],
};

// Which belief in the guide each question tests (H1 to H11). Private: export only.
export const TESTS = {
  A1: [], A2: ["H5"], A3: ["H5"], B1: ["H1", "H6"], B2: ["H1"], B3: ["H2"], B4: ["H10"], B5: ["H11"],
  C1: ["H3"], C2: ["H3"], C3: ["H3"], D1: ["H4"], D2: ["H4", "H9"], D3: ["H9"], D4: ["H5"],
  E1: ["H7"], E2: ["H7"], F1: ["H8"], F2: ["H8", "H6"], G1: ["H6"], G2: ["H6"],
  R1: ["H11"], R2: ["H11"], R3: ["H11"], R4: ["H11"],
};

export const QUESTION_IDS = new Set(QUESTIONS.map((q) => q.id));
export const NUMBER_IDS = new Set(NUMBERS.map((f) => f.id));

// "1,200", "$18.50", "800-1000", "about 30%" -> a number (a range gives its middle); anything else -> null.
export function parseNumber(raw) {
  if (typeof raw !== "string") return null;
  const nums = raw.replace(/,/g, "").match(/\d+(\.\d+)?/g);
  if (!nums || nums.length > 2) return null;
  const k = /\d\s*k\b/i.test(raw) ? 1000 : 1;
  const v = nums.map(Number);
  const n = v.length === 2 ? (v[0] + v[1]) / 2 : v[0];
  return Number.isFinite(n) ? n * k : null;
}
