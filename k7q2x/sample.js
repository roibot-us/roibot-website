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
      lang: { en: 611, de: 33, ja: 9, es: 8, fr: 6 }, page: { "/": sum("pv") }, entry: {},
      hour: hour,
      scroll: { 25: Math.round(visits * .71), 50: Math.round(visits * .52), 75: Math.round(visits * .34), 100: Math.round(visits * .19) },
      reach: { 10: Math.round(visits * .58), 30: Math.round(visits * .41), 60: Math.round(visits * .27), 180: Math.round(visits * .1), 600: Math.round(visits * .02) },
      section: { hero: visits, problem: Math.round(visits * .74), platform: Math.round(visits * .6), product: Math.round(visits * .51), results: Math.round(visits * .4), solutions: Math.round(visits * .31), trust: Math.round(visits * .25), company: Math.round(visits * .21), contact: Math.round(visits * .18) },
      click: { "demo: Book a demo (hero)": 14, "demo: Book a demo (header)": 9, "demo: Book a demo (contact section)": 6, "tab: Metrics": 57, "nav: Product (header)": 44, "ui: Floor pause/play": 12, "mail: Email link (footer)": 4 }
    },
    visitsInRange: visits,
    store: { commands: 61240, commandLimit: 500000, pauseAt: 0.95, visitsKept: visits, keys: 480, estMB: 1.3, storageLimitMB: 250 },
    sampleVisits: (function () {
      var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      var pick = function (arr) { var tot = arr.reduce(function (a, x) { return a + x[1]; }, 0), r = rnd() * tot; for (var i = 0; i < arr.length; i++) { r -= arr[i][1]; if (r <= 0) return arr[i][0]; } return arr[0][0]; };
      var places = [["San Jose, US", 9], ["Atlanta, US", 7], ["Chicago, US", 6], ["Reno, US", 4], ["Dallas, US", 4], ["Bengaluru, IN", 6], ["Pune, IN", 3], ["Munich, DE", 3], ["London, GB", 3], ["Toronto, CA", 3], ["Amsterdam, NL", 2], ["Tokyo, JP", 1], ["Sao Paulo, BR", 1], ["Sydney, AU", 1]];
      var geo = { "San Jose, US": "37.3,-121.9", "Atlanta, US": "33.7,-84.4", "Chicago, US": "41.9,-87.6", "Reno, US": "39.5,-119.8", "Dallas, US": "32.8,-96.8", "Bengaluru, IN": "13,77.6", "Pune, IN": "18.5,73.9", "Munich, DE": "48.1,11.6", "London, GB": "51.5,-0.1", "Toronto, CA": "43.7,-79.4", "Amsterdam, NL": "52.4,4.9", "Tokyo, JP": "35.7,139.7", "Sao Paulo, BR": "-23.6,-46.6", "Sydney, AU": "-33.9,151.2" };
      var kinds = ["tab: Metrics", "nav: Product (header)", "ui: Floor pause/play", "nav: Results (header)", "mail: Email link (footer)"];
      var srcs = [["Direct", 10], ["linkedin.com", 8], ["google.com", 5], ["bing.com", 1], ["github.com", 1]];
      var devs = [["Desktop · Chrome · Windows", 9], ["Desktop · Safari · macOS", 5], ["Desktop · Edge · Windows", 3], ["Phone · Safari · iOS", 5], ["Phone · Chrome · Android", 3], ["Tablet · Safari · iOS", 1]];
      var out = [], now = Date.now();
      var people = [];
      for (var i = 0; i < 420; i++) {
        var again = people.length && rnd() < 0.2 ? people[Math.floor(rnd() * people.length)] : null;
        var src = again ? again.src : pick(srcs), dev = again ? again.dev : pick(devs), phone = dev.indexOf("Phone") === 0;
        var place = again ? again.place : pick(places), t = again ? again.t + Math.floor(rnd() * 5 * 3600000) : now - Math.floor(rnd() * 30 * 86400000);
        var who = again ? again.who : (Math.floor(rnd() * 0xffffffff).toString(16) + "00000000").slice(0, 8) + "ab";
        var eng = Math.round(Math.pow(rnd(), 2.2) * 400000), secN = Math.min(9, 1 + Math.floor(eng / 25000)), mask = 0;
        for (var j = 0; j < secN; j++) mask |= 1 << j;
        var demo = eng > 90000 && rnd() < 0.18 ? pick([["Book a demo (hero)", 3], ["Book a demo (header)", 2], ["Book a demo (contact section)", 2]]) : "";
        var cl = []; for (var c = 0; c < Math.floor(eng / 70000) && c < kinds.length; c++) cl.push(kinds[(c + i) % kinds.length]);
        if (demo) cl.push("demo: " + demo);
        if (t > now) t = now - 60000;
        var lk = !again && src === "Direct" && rnd() < 0.12 ? ["k3m8pq", "t7wxa2", "n4hcz9"][Math.floor(rnd() * 3)] : (again ? again.lk : "");
        var row = { lk: lk, t: t, last: t + eng + 20000, place: place, geo: geo[place], who: who, cl: cl.sort().join("\u001f"), ld: 800 + Math.round(rnd() * 1400), src: src,
          utm: src === "linkedin.com" && rnd() < 0.45 ? "linkedin / social / launch-post" : "", dev: dev,
          screen: phone ? "Under 480 px" : pick([["1280 to 1919 px", 5], ["1920 px and up", 2], ["820 to 1279 px", 1]]),
          lang: pick([["en", 20], ["de", 1], ["ja", 0.4]]), page: "/", pages: 1, eng: eng,
          scroll: [0, 25, 50, 75, 100][Math.min(4, Math.floor(eng / 40000))], sections: mask, clicks: cl.length, demo: demo };
        out.push(row);
        if (!again) people.push(row);
      }
      return out.sort(function (a, b) { return b.t - a.t; });
    })(),
    sampleLinks: [
      { code: "k3m8pq", name: "Jane Lee, Acme Logistics", created: Date.now() - 20 * 86400000 },
      { code: "t7wxa2", name: "Northwind investor deck", created: Date.now() - 12 * 86400000 },
      { code: "n4hcz9", name: "Ravi, Bluepeak 3PL", created: Date.now() - 5 * 86400000 },
      { code: "q9vb3d", name: "Contoso robotics team", created: Date.now() - 86400000 }
    ],
    sampleBots: (function () {
      // Made-up bots. Each one comes from one or two networks ("sources"), comes back on some days,
      // and walks through pages in an order, the way real crawlers and scanners do.
      var bots = [["Googlebot", "Search engine", 2, 9], ["Bingbot", "Search engine", 1, 6], ["GPTBot (OpenAI)", "AI crawler", 2, 5], ["ClaudeBot (Anthropic)", "AI crawler", 1, 4], ["PerplexityBot", "AI crawler", 1, 3],
        ["ChatGPT user fetch", "AI assistant", 2, 2], ["AhrefsBot", "SEO tool", 1, 5], ["LinkedIn link preview", "Link preview", 2, 2], ["Python script", "Script", 2, 2], ["Internet scanner", "Scanner", 3, 2], ["Headless Chrome", "Automated browser", 1, 1]];
      var walks = { "Search engine": [["/robots.txt", "/", "/sitemap.xml"], ["/", "/#product"], ["/robots.txt", "/"]], "AI crawler": [["/robots.txt", "/", "/assets/site.css"], ["/", "/robots.txt"], ["/llms.txt", "/"]],
        "AI assistant": [["/"]], "SEO tool": [["/robots.txt", "/", "/sitemap.xml", "/missing-page"]], "Link preview": [["/"]], "Script": [["/", "/.env", "/wp-login.php"], ["/api/", "/.env"]],
        "Scanner": [["/wp-admin/", "/.git/config", "/phpinfo.php", "/wp-login.php", "/xmlrpc.php"], ["/.env", "/config.json", "/admin"]], "Automated browser": [["/", "/k7q2x"]] };
      var places = [["US", "Mountain View", 37.4, -122.1], ["US", "Ashburn", 39.0, -77.5], ["US", "Boardman", 45.8, -119.7], ["IE", "Dublin", 53.3, -6.3], ["DE", "Frankfurt", 50.1, 8.7], ["SG", "Singapore", 1.3, 103.8], ["NL", "Amsterdam", 52.4, 4.9], ["RU", "Moscow", 55.8, 37.6]];
      var seed = 11, rnd = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      var pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
      var dayOf = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
      var rows = [], byDay = {}, now = Date.now();
      bots.forEach(function (b, bi) {
        for (var si = 0; si < b[2]; si++) {
          var pl = places[(bi * 3 + si * 5) % places.length], src = Math.floor(rnd() * 0xffffffffff).toString(16).padStart(10, "0");
          for (var vi = 0; vi < b[3]; vi++) {
            var t = now - Math.floor(rnd() * 29.5 * 86400000), walk = pick(walks[b[1]]);
            walk.forEach(function (p, k) {
              var tt = t + k * (2000 + Math.floor(rnd() * 20000));
              rows.push({ t: tt, n: b[0], k: b[1], p: p, c: pl[0], ci: pl[1], g: pl[2] + "," + pl[3], s: src, v: b[1] === "Automated browser" ? "Ran the page script" : "Asked for the page", m: p === "/xmlrpc.php" ? "POST" : "GET", ua: b[0] + " (made-up example)" });
              var dd = dayOf.format(new Date(tt)); byDay[dd] = (byDay[dd] || 0) + 1;
            });
          }
        }
      });
      var daily = Object.keys(byDay).sort().map(function (d) { return { day: d, total: byDay[d], detailed: byDay[d] }; });
      return { daily: daily, rows: rows, detailPerDay: 300, detailDays: 90 };
    })()
  };
})();
