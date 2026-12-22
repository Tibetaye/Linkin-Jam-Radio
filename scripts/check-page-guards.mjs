// Runs before every build. A layout's sign-in check does not protect the pages inside it: Next.js renders
// both at once and sends the page's data along with the redirect. So every staff and partner page must check
// the login itself, before it reads any data. This stops a build where a page forgot.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const AREAS = [
  { dir: "app/(app)", guard: /await requireStaff\(\)/ },
  { dir: "app/portal", guard: /await requirePartner(Ready)?\(\)/ },
];

const missing = [];
for (const { dir, guard } of AREAS) {
  for (const file of readdirSync(dir, { recursive: true })) {
    if (!/(^|[\\/])page\.tsx$/.test(file)) continue;
    const source = readFileSync(join(dir, file), "utf8");
    const page = source.slice(source.indexOf("export default"));
    const check = page.search(guard);
    const firstRead = page.search(/\bdb\./);
    if (check < 0 || (firstRead >= 0 && firstRead < check)) missing.push(join(dir, file));
  }
}
if (missing.length) {
  console.error(`These pages must check the login before reading data (requireStaff or requirePartnerReady):\n  ${missing.join("\n  ")}`);
  process.exit(1);
}
