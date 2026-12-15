import { build } from "vite";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = join(root,"dist");
await mkdir(out,{recursive:true});
// Keep the Taste runtime's dynamically resolved moment modules at their original relative URLs.
await build({root,configFile:false,publicDir:false,base:"./",build:{
  outDir:out,emptyOutDir:false,
  lib:{entry:join(root,"app.js"),formats:["es"],fileName:()=>"app.js"}
}});
for (const entry of ["media","fonts","assets","vendor","lab.css","lab.js","style.css","tokens.css","base.css","glass.css","story.css","mark.svg"]) {
  await cp(join(root,entry),join(out,entry),{recursive:true});
}
await cp(join(root,"index.html"),join(out,"index.html"));
await cp(join(root,"node_modules","three","LICENSE"),join(out,"three.LICENSE.txt"));
try { await cp(join(root,"share.jpg"),join(out,"share.jpg")); }
catch (error) { if (error.code !== "ENOENT") throw error; }
await writeFile(join(out,".nojekyll"),"");
console.log("GitHub Pages build ready in dist/");
