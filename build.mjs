// Pack the offline page, including its illustration, into a portable HTML file.
import {mkdir, readFile, writeFile} from "node:fs/promises";
const file=path=>new URL("./"+path,import.meta.url);
const get=path=>readFile(file(path),"utf8");
const quill="data:image/svg+xml,"+encodeURIComponent(await get("feather.svg"));
let html=(await get("index.html")).replaceAll("feather.svg",quill);
const style=await get("style.css");
html=html.replace('<link rel="stylesheet" href="style.css">',()=>"<style>\n"+style+"\n</style>");
for(const src of ["patterns.js","engine.js","lake.js","app.js"]){
  const code=await get(src);
  if (/<\/script/iu.test(code)) throw Error("Cannot inline script: "+src);
  html=html.replace('  <script defer src="'+src+'"></script>',"");
  html=html.replace("</body>",()=>"<script>\n"+code+"\n</script>\n</body>");
}
html=html.replace("<head>",`<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; connect-src 'none'">`);
await mkdir(file("dist/"),{recursive:true});
await writeFile(file("dist/Proust.md.html"),html);
console.log("Offline page built at dist/Proust.md.html");
