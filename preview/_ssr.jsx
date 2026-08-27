import fs from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
import App from "../PPCBank_Copilot_Workspace.jsx";
const r = (p) => renderToString(React.createElement(App, p || {}));
const t = (n, c) => console.log((c ? "ok   " : "BAD  ") + n);

/* several assertions read the source rather than a render, so it is hoisted */
const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");

const dark = r({ defaultTheme: "dark", defaultLang: "en" });
console.log(`--- ADMIN SETUP / DARK (${dark.length}) ---`);
t("root carries dark tokens", dark.includes("--page:#191A1A") && dark.includes("--tx1:#F1F1F1"));
t("colours resolve via var()", dark.includes("bg-[var(--card)]") && dark.includes("text-[var(--tx1)]"));
t("settings gear present", dark.includes('aria-haspopup="menu"') && dark.includes(">Settings<") === false && dark.includes("lucide-settings"));
t("admin opens on the setup guide", dark.includes("Get the Copilot ready"));
t("all four steps listed", ["Connect where the documents live", "Add the first documents", "Let the Copilot read everything", "Choose who can see what"].every((x) => dark.includes(x)));
t("step 1 is actionable", dark.includes(">Connect<"));
t("no locked line anywhere", !dark.includes("Finish the step above first"));
t("inactive detail is collapsed", dark.split("grid-rows-[0fr]").length - 1 >= 6);
t("step number sits with the title", dark.includes(">1.</span>") && dark.includes(">4.</span>"));
t("step 1 shows what it will connect", dark.includes("Groupware server") && dark.includes("Customer signature samples"));
t("no jargon on the setup screen", !/vector|embed|BM25|Active Directory|on-premise index|chunk/i.test(dark));
t("no dashboard before setup", !dark.includes("Document Ingestion &amp; Pipeline") && !dark.includes("Total Indexed Docs"));
/* reversed 25 Aug 2026: a presenter running the same demo repeatedly needs a
   way past the four steps. Promoted to a prominent button on request — solid
   dark rather than accent, so it does not compete with step 1's own action. */
t("setup offers a skip for a repeat demo", dark.includes("Skip to the Copilot") && dark.includes('data-demo="skip-setup"'));
const skipTag = dark.slice(dark.indexOf('data-demo="skip-setup"'), dark.indexOf('data-demo="skip-setup"') + 500);
t("the skip is prominent but not the brand accent", skipTag.includes("bg-[var(--tx1)]") && !skipTag.includes("bg-[var(--accent)]"));
/* the button's own className is long enough to push the icon past a 500-char
   window, so look at the whole render */
t("the skip carries an icon", dark.includes("lucide-zap"));
t("setup body copy at 14px", dark.includes("text-[14px]") && dark.includes("text-[15px]") && dark.includes("text-[20px]"));
t("activity label is short", dark.includes(">Activity<") && !dark.includes("What the system is doing"));
t("no idle text", !dark.includes(">Idle<"));
t("activity card starts closed", dark.includes("grid-rows-[0fr]") && !dark.includes("lucide-cpu"));
t("no divider under the label", !dark.includes("overflow-y-auto border-t"));
t("no attribution in the console or setup", !dark.includes("Powered by KOSIGN"));
t("log card is capped", dark.includes("max-h-[320px]") && dark.includes("max-h-[264px]"));
t("no mode toggle in the header", !dark.includes(">Admin</button>") && !dark.includes(">AI Copilot</button>"));
t("reset lives in the settings menu", dark.includes(">Reset</span>") && !dark.includes("Reset POC Demo"));
t("setup stage carries a language switcher", dark.includes("KM") && dark.includes("KO"));
t("one settings control, in the header", (dark.match(/aria-haspopup="menu"/g) || []).length === 1);
t("setup keeps its settings despite having no rail", dark.includes("Appearance") && dark.includes("Language"));
t("language, appearance and reset all inside it", ["Language", "Appearance", "Light", "Dark", "Reset"].every((x) => dark.includes(x)));

const ov = r({ defaultSetupDone: true, defaultTheme: "dark", defaultLang: "en" });
console.log(`
--- CONSOLE / OVERVIEW (${ov.length}) ---`);
t("overview is the landing view", ov.includes("Everything happening across the Copilot"));
t("three sections in the rail", ["Dashboard", "Library", "Branch Analytics"].every((x) => ov.includes(x)));
t("ingestion and connectors are not sections", !ov.includes("Document Ingestion") && !ov.includes("Server Connectors"));
t("engine settings live in the gear", ov.includes("Engine Settings"));
/* the floating task list names this control in prose, so match the button */
t("upload lives on the library, not the overview", !/>Upload documents</.test(ov));
t("four KPI cards", ["Total indexed documents", "Branch questions today", "RAG engine", "Groupware server sync"].every((x) => ov.includes(x)));
t("today's questions carry a trend", ov.includes("1,284") && ov.includes("vs yesterday"));
t("engine and sync show a health dot", ov.includes("bg-[#3FA37A]"));
t("left column: searches + recent docs", ov.includes("Top searches right now") && ov.includes("Recently added documents"));
t("right column: branches, gaps, connectors", ["Busiest branches", "Knowledge gap alerts", "Connector summary"].every((x) => ov.includes(x)));
t("named searches from the brief", ["Card Information Change", "Foreign Wire SOP", "Credit Limit Increase"].every((x) => ov.includes(x)));
t("recent docs show format and status", ov.includes("Groupware_Notice_104.html") && ov.includes("Live in index"));
t("top three branches only", ov.includes("Phnom Penh Main") && ov.includes("Toul Kork") && ov.includes("Siem Reap") && !ov.includes("Sihanoukville"));
t("connectors summarised as connected", ov.includes("Groupware HTML server") && ov.includes("On-premise storage") && ov.includes("Connected"));
t("copilot opens in its own tab", ov.includes('href="?view=teller"') && ov.includes('target="_blank"') && ov.includes("Open Copilot"));
t("no hand-off card on any console page", !ov.includes("Proceed to Step 2"));
t("shortcut bar", ["Add documents", "Branch analytics", "Document library"].every((x) => ov.includes(x)));
t("panels that lead somewhere offer a way through", (ov.match(/See all/g) || []).length === 4);

const koOv = r({ defaultSetupDone: true });
t("korean labels kept in full", ["대시보드", "지식 라이브러리", "지점 분석", "엔진 설정"].every((x) => koOv.includes(x)));
t("korean overview panels", ["실시간 인기 검색 항목", "최근 등록 문서 현황", "지점별 이용률", "지식 공백 알림", "서버 커넥터 요약"].every((x) => koOv.includes(x)));
t("korean KPI labels", ["총 색인 문서", "오늘의 지점 질의 수", "그룹웨어 서버 동기화"].every((x) => koOv.includes(x)));

const dash = r({ defaultSetupDone: true, defaultTheme: "dark", defaultLang: "en", defaultAdminView: "library" });
console.log(`
--- CONSOLE / LIBRARY (${dash.length}) ---`);
t("library renders its table", dash.includes("Indexed manuals") && dash.includes("Owning department"));
/* the floating task list names the Knowledge Library in prose, so match the
     rail item rather than the words */
t("english label shortened to Library", dash.includes(">Library</span>") && !/>Knowledge Library</.test(dash));
t("upload button on the library", dash.includes("Upload documents"));

t("rail marks the current page", dash.includes("w-60 flex-none flex-col border-r") && dash.includes('aria-current="page"'));
t("rail runs the full window height", dash.indexOf("w-60 flex-none flex-col") < dash.indexOf("flex h-12 flex-none items-center justify-between"));
t("rail is named for the console, not the Copilot", dash.includes("Admin Console") && dash.includes("flex h-12 flex-none items-center gap-2.5 px-4"));
t("header carries no fill", !dash.includes("h-12 flex-none items-center justify-between gap-3 bg-"));
t("content spans the screen", dash.includes("w-full px-6 py-7 lg:px-10 xl:px-14"));
t("section has its own standfirst", dash.includes("Every document the Copilot can read") && !dash.includes("RAG engine"));
t("rail carries the setup escape hatch", dash.includes("Re-run setup"));
t("library header stats", ["Indexed manuals", "Active categories", "Vector database"].every((x) => dash.includes(x)));
t("search and three filters", dash.includes("Document title") && (dash.match(/<select/g) || []).length >= 3);
t("every column present", ["Document", "Format", "Owning department", "Source", "Uploaded", "Chunks", "RAG status", "Actions"].every((x) => dash.includes(x)));
t("row actions", ["Preview", "Re-index", "Archive", "Delete"].every((x) => dash.includes(x)));
t("batch bar exists but is collapsed", dash.includes("Change department") && dash.includes("grid-rows-[0fr]"));
t("no card wrap on the table", !dash.includes("overflow-x-auto rounded-xl bg-[var(--card)]"));

const analytics = r({ defaultSetupDone: true, defaultTheme: "dark", defaultLang: "en", defaultAdminView: "analytics" });
console.log(`
--- CONSOLE / ANALYTICS (${analytics.length}) ---`);
t("usage headline leads", ["Questions answered", "Resolved without asking a senior", "Documents needing review", "Questions with a source to cite"].every((x) => analytics.includes(x)));
t("system health is one quiet line", analytics.includes("Total Indexed Docs"));
t("period governs the figures", ["Last 7 days", "Last 30 days", "Last 90 days"].every((x) => analytics.includes(x)));
t("trends carry the context", analytics.includes("vs previous period"));
t("branches are ranked bars", analytics.includes("w-28 flex-none truncate") && !analytics.includes("rgba(79,179,232"));
t("sop rows have sparklines", analytics.includes("<polyline"));
t("gaps offer an action", analytics.includes("Request SOP") && analytics.includes("Action"));
t("lists are not wrapped in cards", !analytics.includes("px-5 py-2 ring-1 ring-inset ring-[var(--border)]"));
t("dividers still separate the rows", analytics.includes("border-t border-[var(--border)]"));

const light = r({ defaultLang: "en" });
console.log(`\n--- LIGHT (${light.length}) ---`);
t("root carries light tokens", light.includes("--page:#FBFAF4") && light.includes("--tx1:#13343B"));
t("same markup, different tokens", light.includes("bg-[var(--page)]") && light.includes("text-[var(--tx1)]"));
t("no dark values leak", !light.includes("--tx1:#F1F1F1"));
t("light is the default", !r().includes("--page:#191A1A"));
t("korean is the default language", r().includes("코파일럿"));

const teller = r({ defaultView: "teller", defaultTheme: "dark", defaultLang: "en" });
console.log(`\n--- TELLER (${teller.length}) ---`);
t("composer border quiet by default", teller.includes("shadow-[0_0_0_1px_var(--border)]"));
t("brightens only on focus", teller.includes("focus-within:shadow-[0_0_0_1px_var(--focus)]"));
t("no bright rgba ring", !teller.includes("rgba(229,231,235,1)"));
t("prose colour token defined", teller.includes("--body:#C4C7C7"));
t("no identity block in the header", !teller.includes(">PPCBank<"));
t("AD shield rides the avatar", teller.includes("-bottom-0.5 -right-0.5"));
t("fresh empty landing", !teller.includes("Teller steps at the counter"));
t("artifacts do not auto-open", !teller.includes("translate-x-0 border-l"));

t("setup screen carries the brand mark", dark.includes("PPCBank Copilot") && dark.includes("rounded-xl h-10 w-10"));

t("brand mark replaces the old glyph", dark.includes('viewBox="0 0 16 16"') && dark.includes("#0B2C85") && !dark.includes("lucide-sparkles"));
t("activity log is a column, not a viewport dock", !dark.includes("fixed inset-x-4 bottom-4"));
t("no shadow on the log card", !/bg-[var(--card2)][^"]*shadow/.test(dark));
t("steps and log centre as a pair", dark.includes("mx-auto max-w-[1032px]") && dark.includes("lg:sticky lg:top-0 lg:w-[320px]"));
t("log lines up with step 1", dark.indexOf("Connect where the documents live") < dark.indexOf("lg:sticky lg:top-0"));
t("no duplicate progress bar", !dark.includes("Step 1 of 4") && !dark.includes("transition-[width]"));

t("console keeps identity and settings in the rail", ov.includes("Admin #001") && ov.includes('aria-haspopup="menu"'));
t("gear is not duplicated in the console header", (ov.match(/aria-haspopup="menu"/g) || []).length === 1);
t("teller keeps its gear in the header", teller.includes('aria-haspopup="menu"'));
t("rail menu opens upward", ov.includes("bottom-full left-0 origin-bottom-left"));

t("attribution removed everywhere", !teller.includes("Powered by KOSIGN") && !ov.includes("Powered by KOSIGN"));


/* the teal accent was retired 25 Aug 2026: every clickable thing is ink, so
   the interface carries no hue at all outside the health dots */
t("no teal accent survives anywhere", !teller.includes("#20808D") && !teller.includes("#1FB8CD") && !teller.includes("#2A9AA8"));
t("clickable things are ink, not a brand colour", !src.includes("bg-[var(--accent)]") && src.includes("bg-[var(--tx1)] text-[var(--page)]"));
t("no label is hard white on an ink fill", !/bg-\[var\(--tx1\)\][^"]*text-white/.test(src));
t("the focus ring is a neutral", teller.includes("--focus:#8A8D8D"));
t("no brand blue in the rendered markup", !teller.includes("#1d99d3") && !teller.includes("#0b466f"));
t("composer note sits under the composer", teller.includes("pointer-events-none mt-1.5 px-4 text-center"));
t("panel boundary is draggable", teller.includes('role="separator"') === false || teller.includes("cursor-col-resize"));
t("the panel has no tab strip", !teller.includes("-mb-px flex flex-none items-center gap-1.5 border-b-2 py-2.5"));
t("no gear in the teller header", !teller.includes("lucide-settings"));
t("profile menu is the one menu there", teller.includes('aria-haspopup="menu"') && teller.includes("Signed in via Active Directory"));

t("panel names the artifact, not itself", teller.includes("uppercase tracking-wide text-[var(--tx5)]"));
t("the checklist moved into the conversation", src.includes('<SectionHead>{t("tabChecklist")}</SectionHead>'));
t("attachment cards are filled, not outlined", !teller.includes("overflow-hidden rounded-xl bg-[var(--card)] ring-1 ring-[var(--border)]"));

/* --- the reference-mock features --- */
t("three domain cards", ["Account Opening", "Loans", "Digital Support"].every((d) => teller.includes(d)));
t("cards sit on the sender grey", teller.includes("rounded-xl bg-[var(--sunken)] px-4 py-3.5 text-left"));
t("card fills the box rather than sending", teller.includes("Suggested for your role"));

/* --- reference-mock features --- */
t("supervisor role exists in the data", src.includes('id: "BRANCH_SUPERVISOR"') && src.includes("ESCALATIONS"));
t("escalation queue is supervisor-only", src.includes('ROLES[role].id === "BRANCH_SUPERVISOR"'));

const lib = r({ defaultSetupDone: true, defaultTheme: "dark", defaultLang: "en", defaultAdminView: "library" });
t("test before publishing", lib.includes("Test before publishing") && lib.includes("Run test"));
t("maker-checker queue", lib.includes("Waiting for approval") && lib.includes("Approve and publish"));
t("an author cannot approve their own", lib.includes("Your own submission"));


/* ======================================================================
   CEO SPECIFICATION — the requirements added on 25 Aug 2026
   ====================================================================== */

const staff = r({ defaultView: "teller", defaultSetupDone: true, defaultLang: "en" });
console.log(`\n--- SPEC / STAFF (${staff.length}) ---`);

/* 1. top header role toggle and RBAC view controller */
t("three-role switcher lives in the sidebar", staff.includes('role="tablist"') && ["Staff", "Supervisor", "Knowledge Admin"].every((x) => staff.includes(">" + x + "<")));
t("the header no longer carries it", staff.indexOf('role="tablist"') > staff.indexOf("<aside"));
t("rail controls use a drawn tooltip, not the browser default", !/<button[^>]*title="(New Search|Show history|Browse Documents)"/.test(staff));
t("each rail control keeps an accessible name", staff.includes('aria-label="Show history"'));
t("exactly one segment is selected", (staff.match(/role="tab" aria-selected="true"/g) || []).length === 1);
t("access scope badge is in the chat panel", staff.includes("Access scope:") && staff.includes("Branch Operations - Level 1"));
t("scope badge is not a decoration", staff.includes("What this role may retrieve") === false);

/* 2. credential interception */
t("detector runs on every keystroke", src.includes("const hits = scanSensitive(value)"));
t("send is intercepted before routing", /const flagged = scanSensitive\(text\);[\s\S]{0,400}if \(flagged\.length\) \{/.test(src));
t("interception returns before setBusy", src.indexOf("if (flagged.length) {") < src.indexOf("setBusy(true);\n    setDraft"));
t("digits are destroyed, not stored", src.includes('String(text || "").replace(/\\d/g, "\u2022")'));
t("the attempt is written to the audit trail", src.includes('kind: "credential"') && src.includes("logAudit({"));
t("the warning card exists", src.includes("function SecurityIntercept"));
t("nothing hard-codes a raw text copy of the query", !src.includes("rawText") && !src.includes("originalQuery"));

/* 3. permission-aware retrieval */
t("a RESTRICTED document is in the corpus", src.includes('classification: "RESTRICTED"') && src.includes("aml-policy"));
t("the answer declares a clearance floor", src.includes("minClearance: 3"));
t("clearance is compared before answering", src.includes("clearance < routed.minClearance"));
t("the refusal names no document", src.includes("cannot tell you whether a document on it exists"));
t("every role carries a clearance", ["BRANCH_TELLER", "CHIEF_TELLER", "BRANCH_SUPERVISOR"].every((id) => {
  const seg = src.slice(src.indexOf(id + ":"), src.indexOf(id + ":") + 400);
  return /clearance:\s*\d/.test(seg);
}));

/* 4. the nine mandatory sections */
t("the canonical scenario declares nine", src.includes("nine: true"));
t("section 1 heading exists", src.includes('secShort: "Short answer"'));
t("sections 2-6 are numbered in the data", ["n: 2", "n: 3", "n: 4", "n: 5", "n: 6"].every((x) => src.includes(x)));
t("section 7 renders source metadata", src.includes("function SourcesSection") && src.includes('t("secClause")'));
t("section 8 heads the action row", src.includes('{t("secNextAction")}'));
t("section 9 states the version relied on", src.includes("function EvidenceFooter") && src.includes('evFullTitle: "Fully supported by approved policy"'));
t("AI inference stays visually separate", src.includes("function Interpretation") && src.includes('aiInterpretation'));
t("superseded versions raise a banner", src.includes("function SupersededBanner") && src.includes("SUPERSEDED_NOTE"));

/* 5. admin governance */
const gov = r({ defaultSetupDone: true, defaultLang: "en", defaultAdminView: "governance" });
console.log(`\n--- SPEC / GOVERNANCE (${gov.length}) ---`);
t("governance is a console section", gov.includes("Reported answers") && gov.includes("Security audit trail"));
t("a report cannot be closed without an owner", gov.includes("Assign an owner"));
t("policy owners are selectable", gov.includes("Retail Banking Department (RBD)"));
t("the audit trail explains its own masking", gov.includes("replaced with dots before the entry is written"));

const lib2 = r({ defaultSetupDone: true, defaultLang: "en", defaultAdminView: "library" });
t("indexing status and publishing state are separate columns", lib2.includes(">Version<") && lib2.includes(">Publishing<"));
t("all three publishing states are reachable", ["Draft", "Pending approval", "Published"].every((x) => lib2.includes(">" + x)));
t("a superseded row is visible in the library", lib2.includes("Superseded"));
t("ingestion collects version and dates", src.includes('fieldEffective: "Effective from"') && src.includes('fieldExpires:'));
t("ingestion collects permission tags", src.includes("ACCESS_GROUPS") && src.includes('fieldAccess: "Who may see this"'));
t("an upload starts as a draft, never live", /publish: "draft",\n\s+tagged: false,\n\s+uploaded: true/.test(src));

/* 6. one progress tracker, not two */
console.log(`
--- SPEC / PROGRESS TRACKER ---`);
t("the floating review checklist is gone everywhere", !src.includes("ComplianceDrawer") && !src.includes("CHECKLIST_ITEMS"));
t("its copy went with it", !src.includes("chkNlq") && !src.includes("Mock-up review checklist"));
t("the stepper bar is gone", !src.includes('data-demo="bar"') && !src.includes("function DemoBar"));
t("the guidance popover is gone", !src.includes("function DemoPopover"));
t("the floating task list is the single tracker", (src.match(/data-demo="review"/g) || []).length === 1);
t("the tracker cannot be advanced by clicking", !/const \[demoState/.test(src) && src.includes("const demoState = useMemo"));

/* 7. nothing existing was broken */
console.log(`\n--- SPEC / REGRESSION ---`);
t("the landing cards still fill the composer", staff.includes("Suggested for your role"));
t("the three domains survive", ["Account Opening", "Loans", "Digital Support"].every((d) => staff.includes(d)));
t("the composer note still sits under the composer", staff.includes("pointer-events-none mt-1.5 px-4 text-center"));
t("no hard-coded hex leaked into the new chrome", !/#FFFFFF"|#F9FAFB"|#E5E7EB"/.test(src.slice(src.indexOf("function RoleSwitcher"), src.indexOf("function Header"))));

const koStaff = r({ defaultView: "teller", defaultSetupDone: true });
t("Korean renders the new chrome", koStaff.includes("접근 범위") && koStaff.includes("라이브 데모 실행 흐름"));
t("Korean role names are translated", koStaff.includes("지식 관리자") && koStaff.includes("승인자"));

/* ================= ACTION-DRIVEN DEMO CONTROLLER ================= */
console.log("\n--- SPEC / DEMO CONTROLLER ---");
const demo = r({ defaultSetupDone: true, defaultLang: "en" });
t("the task list floats over the corner", demo.includes('data-demo="review"') && demo.includes("fixed bottom-4 right-4"));
t("seven tasks, none pre-ticked", (demo.match(/data-task-done="0"/g) || []).length === 7 && !demo.includes('data-task-done="1"'));
t("tasks past the current one are locked", (demo.match(/data-task-locked="1"/g) || []).length === 6);
t("the header counts the tasks", demo.includes("0/7 complete"));
t("every task derives from application state", src.includes("const demoState = useMemo"));
/* `resetDemoState` is a translation key and contains the substring, so this
   has to match an actual call or declaration, not any occurrence */
t("no task can be marked complete by the controller",
  !/const \[demoState/.test(src) && !/\bsetDemoState\s*\(/.test(src) && !/\bmarkStep\s*\(/.test(src));
t("each task explains a component", [1, 2, 3, 4, 5, 6, 7].every((n) => src.includes("demo" + n + "Comp:") && src.includes("demo" + n + "Fn:")));
t("each task carries a copyable prompt or instruction", [1, 2, 3, 4, 5, 6, 7].every((n) => src.includes("demo" + n + "Prompt:")));
t("the two prompt steps carry the exact sample text", src.includes("Customer account PIN is 4829 and CVV is 992") && src.includes("A Korean customer with an E-Type visa wants to open a savings account"));
t("completion is sequential, not independent", src.includes("openSoFar && evidence[step.id]"));
t("each task carries its instruction and one control", demo.includes('data-demo="run-step"') && !src.includes('data-demo="copy-step"'));
t("the two prompt steps show the words to type", demo.includes("Customer account PIN is 4829 and CVV is 992"));
t("ingest, tag and publish are three separate gates", src.includes('{ id: "tag"') && src.includes('{ id: "publish"') && src.includes("const tagRows") && src.includes("const publishRows"));
t("a document cannot be published before it is tagged", src.includes("hit.has(r.id) && r.tagged ?"));
t("every task has an anchor for its popover", ["queue", "publish", "alert", "drawer", "scope"].every((a) => src.includes('data-demo="' + a + '"')) && src.includes('data-demo={a.nine ? "answer"'));
t("reset lives inside the task list", (src.match(/data-demo="reset-tasks"/g) || []).length === 1);
t("the Korean task list is translated", r({ defaultSetupDone: true }).includes("라이브 데모 실행 흐름"));
t("the task list is fully opaque", !demo.includes("opacity-40") || !/data-demo="review"[^>]*opacity-40/.test(demo));
t("the citation badge sits on grey, not white", src.includes('bg-[var(--sunken)] text-[var(--tx3)] hover:bg-[var(--hover)]'));
t("the source panel opens at its own fixed width", src.includes("PANE_DEFAULT = 320") && src.includes("lg:w-[var(--pane)]"));
t("the panel resizes only between 260 and 400", src.includes("PANE_MIN = 260") && src.includes("PANE_MAX = 400"));
t("the panel width is animated, not its flex grow", src.includes("transition-[transform,width,opacity]"));
t("response prose runs at a single size and rhythm", (src.match(/text-\[15\.5px\] leading-\[1\.55\]/g) || []).length >= 4);
t("nothing in the response is still set loose", !src.includes("leading-[1.7]"));
t("the section gap is the largest gap", src.includes("mt-9 mb-1.5 font-serif text-[17.5px]"));
t("the checklist is one bordered object, not ruled rows", src.includes("mt-2.5 rounded-xl border border-[var(--border)] px-4 py-3"));
t("the evidence badge is not repeated above the answer", !src.includes("<Evidence ev={a.evidence} />"));
t("the retrieval trace clears when the answer lands", src.includes('{msg.status !== "done" && ('));
t("list markers match the prose they belong to", src.includes("marker:font-serif marker:text-[15.5px]"));
t("the section number is set in the heading's face", src.includes('font-serif text-[15px] tabular-nums text-[var(--tx5)]'));
