/* Made-up numbers to preview the metrics page layout. Loads only with ?sample on a non-roibot.us address. */
window.ROIBOT_SAMPLE = (function () {
  var days = [], d = new Date(), daily = [];
  for (var i = 29; i >= 0; i--) {
    var x = new Date(d.getTime() - i * 86400000);
    var day = x.toISOString().slice(0, 10);
    var uv = Math.round(18 + 10 * Math.sin(i / 3) + (i % 7 === 2 ? 25 : 0) + (29 - i) * 0.8);
    daily.push({ day: day, uv: uv, visits: Math.round(uv * 1.15), pv: Math.round(uv * 1.4), demo: i % 5 === 0 ? 2 : i % 3 === 0 ? 1 : 0 });
    days.push(day);
  }
  var sum = function (k) { return daily.reduce(function (s, x) { return s + x[k]; }, 0); };
  var visits = sum("visits");
  var hour = {}; for (var h = 0; h < 24; h++) hour[h] = Math.round(visits / 24 * (0.25 + 1.6 * Math.exp(-Math.pow((h - 11) / 4, 2))));
  return {
    sample: true, tz: "America/Los_Angeles", days: 30, from: days[0], to: days[29], daily: daily, live: 3,
    totals: { uv: sum("uv"), visits: visits, pv: sum("pv"), eng_ms: visits * 74000, engaged: Math.round(visits * 0.58), demo: sum("demo"), demo_visits: sum("demo") - 3, ld_sum: visits * 1300, ld_n: visits },
    dims: {
      ref: { Direct: 310, "linkedin.com": 214, "google.com": 128, "bing.com": 19, "github.com": 11, "duckduckgo.com": 6 },
      utm: { "linkedin / social / launch-post": 96, "email / newsletter / dec": 22 },
      country: { US: 402, IN: 88, DE: 41, GB: 37, CA: 31, NL: 18, JP: 9, SG: 7, AU: 5 },
      city: { "San Jose, US": 61, "Atlanta, US": 44, "Chicago, US": 38, "Bengaluru, IN": 35, "Reno, US": 22, "Munich, DE": 18, "London, GB": 16 },
      device: { Desktop: 468, Phone: 191, Tablet: 29 }, browser: { Chrome: 401, Safari: 172, Edge: 78, Firefox: 31, "Samsung Internet": 6 },
      os: { Windows: 286, macOS: 181, iOS: 139, Android: 66, Linux: 16 },
      screen: { "1280 to 1919 px": 333, "Under 480 px": 184, "1920 px and up": 101, "820 to 1279 px": 52, "480 to 819 px": 18 },
      lang: { en: 611, de: 33, ja: 9, es: 8, fr: 6 }, page: { "/": sum("pv") - 31, "/privacy/": 31 }, entry: {},
      hour: hour,
      scroll: { 25: Math.round(visits * .71), 50: Math.round(visits * .52), 75: Math.round(visits * .34), 100: Math.round(visits * .19) },
      reach: { 10: Math.round(visits * .58), 30: Math.round(visits * .41), 60: Math.round(visits * .27), 180: Math.round(visits * .1), 600: Math.round(visits * .02) },
      section: { hero: visits, problem: Math.round(visits * .74), platform: Math.round(visits * .6), product: Math.round(visits * .51), results: Math.round(visits * .4), solutions: Math.round(visits * .31), trust: Math.round(visits * .25), company: Math.round(visits * .21), contact: Math.round(visits * .18) },
      click: { "demo: Book a demo (hero)": 14, "demo: Book a demo (header)": 9, "demo: Book a demo (contact section)": 6, "tab: Metrics": 57, "nav: Product (header)": 44, "ui: Floor pause/play": 12, "mail: Email link (footer)": 4 }
    },
    visitsInRange: visits,
    store: { commands: 61240, commandLimit: 500000, pauseAt: 0.95, visitsKept: visits, keys: 480, estMB: 1.3, storageLimitMB: 250 },
    sampleVisits: [
      { t: Date.now() - 4 * 60000, place: "Atlanta, US", src: "linkedin.com", dev: "Desktop · Chrome · Windows", eng: 212000, scroll: 100, sections: ["hero", "problem", "platform", "product", "results", "solutions", "trust", "company", "contact"], clicks: 3, demo: "Book a demo (hero)" },
      { t: Date.now() - 19 * 60000, place: "Bengaluru, IN", src: "google.com", dev: "Phone · Chrome · Android", eng: 41000, scroll: 50, sections: ["hero", "problem", "platform", "product"], clicks: 1, demo: "" },
      { t: Date.now() - 52 * 60000, place: "San Jose, US", src: "Direct", dev: "Desktop · Safari · macOS", eng: 6000, scroll: 0, sections: ["hero"], clicks: 0, demo: "" },
      { t: Date.now() - 95 * 60000, place: "Munich, DE", src: "linkedin.com", dev: "Phone · Safari · iOS", eng: 88000, scroll: 75, sections: ["hero", "problem", "platform", "product", "results", "solutions"], clicks: 2, demo: "" }
    ]
  };
})();
