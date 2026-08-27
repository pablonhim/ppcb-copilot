import fs from "node:fs";
import * as lucide from "lucide-react";

const src = fs.readFileSync("PPCBank_Copilot_Workspace.jsx", "utf8");
const marker = '} from "lucide-react"';
const imp = src.slice(src.indexOf("import {"), src.indexOf(marker));
const body = src.slice(src.indexOf(marker) + marker.length);

// single-letter names included this time
const icons = [...imp.matchAll(/\b([A-Z][A-Za-z0-9]*)\b/g)].map((m) => m[1]);
const localFns = new Set([...src.matchAll(/function\s+([A-Z][A-Za-z0-9]*)/g)].map((m) => m[1]));
// locally assigned dynamic component vars, e.g. `const Icon = t.icon`
const localVars = new Set([...src.matchAll(/const\s+([A-Z][A-Za-z0-9]*)\s*=/g)].map((m) => m[1]));

const bad = icons.filter((i) => !(i in lucide));
console.log(bad.length ? `  INVALID icons: ${bad.join(", ")}` : `ok  all ${icons.length} icon names valid`);

const unused = icons.filter((i) => {
  const re = new RegExp(`[<{=\\s(:,]${i}[\\s/>,})\\]]`);
  return !re.test(body);
});
console.log(unused.length ? `note: unused imports: ${unused.join(", ")}` : "ok  every imported icon is used");

const tags = new Set([...body.matchAll(/<([A-Z][A-Za-z0-9]*)[\s/>]/g)].map((m) => m[1]));
const missing = [...tags].filter(
  (t) => !localFns.has(t) && !localVars.has(t) && !icons.includes(t) && t !== "React"
);
console.log(
  missing.length ? `  UNDEFINED components: ${missing.join(", ")}` : `ok  all ${tags.size} JSX components resolve`
);

// every action icon referenced in the data layer must be imported
const actionIcons = [...src.matchAll(/icon:\s*([A-Z][A-Za-z0-9]*)/g)].map((m) => m[1]);
const badAction = [...new Set(actionIcons)].filter((i) => !icons.includes(i));
console.log(
  badAction.length ? `  action icons not imported: ${badAction.join(", ")}` : `ok  all ${new Set(actionIcons).size} action icons imported`
);

/* A component that reads copy must own a useT(). The shell is the language
   provider, so it sits outside its own context — calling t() there throws at
   mount time, which no build step catches. */
{
  const bodies = [...src.matchAll(/^(?:export default )?function (\w+)\(/gm)].map((m, i, all) => {
    const start = m.index;
    const end = i + 1 < all.length ? all[i + 1].index : src.length;
    return { name: m[1], body: src.slice(start, end) };
  });
  const bad = bodies.filter(
    (b) => /\bt\("|\bL\(/.test(b.body) && !b.body.includes("useT()"),
  );
  console.log(
    bad.length
      ? `BAD reads copy without useT(): ${bad.map((b) => b.name).join(", ")}`
      : "ok  every component that reads copy owns a useT()",
  );
}
