import { chromium } from "@playwright/test";
const b = await chromium.launch();
for (const w of [360,390,768,1024,1366,1920]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } });
  await p.goto("http://localhost:3100/about/");
  await p.waitForTimeout(600);
  await p.screenshot({ path: `docs/evidence/shell/top-${w}.png`, clip:{x:0,y:0,width:w,height:260} });
  await p.screenshot({ path: `docs/evidence/shell/full-${w}.png`, fullPage:true });
  if (w >= 1024) {
    await p.getByRole("button",{name:"Services menu"}).click(); await p.waitForTimeout(600);
    await p.screenshot({ path: `docs/evidence/shell/dropdown-${w}.png`, clip:{x:0,y:0,width:w,height:480} });
  } else {
    await p.getByRole("button",{name:"Open menu"}).click(); await p.waitForTimeout(700);
    await p.getByRole("button",{name:"Services"}).click(); await p.waitForTimeout(600);
    await p.screenshot({ path: `docs/evidence/shell/menu-${w}.png` });
  }
  await p.close();
}
await b.close();
