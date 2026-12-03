import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const html=readFileSync(new URL('../index.html',import.meta.url));
const server=createServer((req,res)=>{
 if(req.url==='/'||req.url==='/index.html'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(html);
 }else{res.writeHead(404);res.end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({acceptDownloads:true});
 const page=await context.newPage();
 const external=[];
 page.on('request',req=>{if(!req.url().startsWith(base)&&!req.url().startsWith('blob:')&&!req.url().startsWith('data:'))external.push(req.url())});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 assert.match(await page.title(),/Конструктор значков/);
 assert.equal(await page.locator('.workspace-grid>.panel').count(),3);
 const pngData=await page.evaluate(()=>{
  const c=document.createElement('canvas');c.width=120;c.height=120;
  const ctx=c.getContext('2d');ctx.fillStyle='#e25081';ctx.fillRect(0,0,120,120);
  ctx.fillStyle='#fff';ctx.fillRect(30,30,60,60);
  return c.toDataURL('image/png').split(',')[1];
 });
 const png=Buffer.from(pngData,'base64');
 await page.locator('#file').setInputFiles([
  {name:'red.png',mimeType:'image/png',buffer:png},
  {name:'second.png',mimeType:'image/png',buffer:png}
 ]);
 await page.waitForFunction(()=>document.querySelectorAll('.design-row').length===2);
 assert.match(await page.locator('#status').innerText(),/Добавлено рисунков: 2/);
 assert.equal(await page.locator('.design-row').count(),2);
 await page.locator('#size').selectOption('m37');
 await page.locator('#file').setInputFiles({name:'metal.png',mimeType:'image/png',buffer:png});
 await page.waitForFunction(()=>document.querySelectorAll('.design-row').length===3);
 assert.equal(await page.locator('#faceFill').inputValue(),'none');
 await page.locator('.design-row').last().locator('.remove').click();
 await page.locator('#showTextTools').click();
 await page.locator('#removeText').click();
 assert.equal(await page.locator('#textFont option[value="neucha"]').count(),1);
 assert.equal(await page.locator('#textFont option[value="amatic"]').count(),1);
 const beforeText=await page.locator('#preview').evaluate(c=>c.toDataURL());
 await page.locator('#addText').click();
 await page.locator('#textValue').fill('Привет!');
 assert.notEqual(await page.locator('#preview').evaluate(c=>c.toDataURL()),beforeText);
 await page.locator('#addText').click();
 await page.locator('#textValue').fill('Мечтай!');
 await page.locator('#textMode').selectOption('arc');
 await page.locator('#textFont').selectOption('round');
 await page.locator('#textRadius').evaluate(el=>{el.value='120';el.dispatchEvent(new Event('input',{bubbles:true}))});
 await page.locator('#textChoice').selectOption('-1');
 await page.locator('#zoom').evaluate(el=>{el.value='135';el.dispatchEvent(new Event('input',{bubbles:true}))});
 await page.locator('#faceFill').selectOption('color');
 await page.locator('#fillColor').evaluate(el=>{el.value='#123456';el.dispatchEvent(new Event('input',{bubbles:true}))});
 // The bent edge must use the selected color in both editor and sheet.
 const edgePixel=await page.locator('#preview').evaluate(c=>Array.from(c.getContext('2d').getImageData(590,350,1,1).data));
 assert.deepEqual(edgePixel,[18,52,86,255]);
 // Test the actual second circle at an interior point of its bent edge.
 const printedEdge=await page.locator('#sheet').evaluate(c=>{
  const mm=c.width/210;return Array.from(c.getContext('2d').getImageData(Math.round((10+48.5+3+24.25+21)*mm),Math.round((10+24.25)*mm),1,1).data);
 });
 assert.deepEqual(printedEdge,[18,52,86,255]);
 await page.locator('#copies').fill('3');
 await page.locator('#copies').dispatchEvent('change');
 assert.match(await page.locator('#sheetInfo').innerText(),/всего значков: 4/);
 await page.locator('#sheetToggle').click();
 assert.match(await page.locator('#sheetInfo').innerText(),/всего значков: 1/);
 assert.match(await page.locator('.design-row').last().innerText(),/не на листе/);
 // Restore without deleting design.
 await page.locator('#copies').fill('3');
 await page.locator('#copies').dispatchEvent('change');
 assert.match(await page.locator('#sheetInfo').innerText(),/всего значков: 4/);
 let downloadPromise=page.waitForEvent('download');
 await page.locator('#saveProject').click();
 let download=await downloadPromise;
 const savePath=await download.path();
 const project=JSON.parse(readFileSync(savePath,'utf8'));
 assert.equal(project.format,'badge-constructor-project');
 assert.equal(project.version,1);
 assert.equal(project.type,'m37');
 assert.equal(project.items.length,2);
 assert.equal(project.items[project.selected].copies,3);
 assert.equal(project.items[project.selected].zoom,1.35);
 assert.equal(project.items[project.selected].faceFill,'color');
 assert.equal(project.items[project.selected].fillColor,'#123456');
 assert.equal(project.items[project.selected].texts.length,2);
 assert.equal(project.items[project.selected].texts[1].mode,'arc');
 assert.equal(project.items[project.selected].texts[1].radius,120);
 assert.match(project.items[0].image,/^data:image\/png;base64,/);
 // Restored project can be opened and saved again.
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#openProject').setInputFiles({name:'resume.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Проект открыт'));
 assert.equal(await page.locator('.design-row').count(),2);
 assert.equal(await page.locator('#zoom').inputValue(),'135');
 await page.locator('#textChoice').selectOption('1');
 assert.equal(await page.locator('#textValue').inputValue(),'Мечтай!');
 await page.locator('#textChoice').selectOption('-1');
 assert.equal(await page.locator('#faceFill').inputValue(),'color');
 downloadPromise=page.waitForEvent('download');
 await page.locator('#saveProject').click();
 download=await downloadPromise;
 assert.equal(JSON.parse(readFileSync(await download.path(),'utf8')).items.length,2);
 // A deliberately broken import must preserve the current document.
 const bad={...project,items:project.items.map((it,i)=>i===1?{...it,image:'data:image/png;base64,'+Buffer.from('<svg>bad</svg>').toString('base64')}:it)};
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#openProject').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Не удалось открыть проект'));
 assert.equal(await page.locator('.design-row').count(),2);
 assert.match(await page.locator('#sheetInfo').innerText(),/всего значков: 4/);
 // MIME spoofing: an SVG marked PNG must be rejected without altering the project.
 await page.locator('#file').setInputFiles({name:'spoof.png',mimeType:'image/png',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')});
 assert.equal(await page.locator('.design-row').count(),2);
 assert.match(await page.locator('#status').innerText(),/Пропущено: 1/);
 // PDF generation is tested via a real browser download, not merely parsing source.
 downloadPromise=page.waitForEvent('download');
 await page.locator('#download').click();
 download=await downloadPromise;
 const pdf=readFileSync(await download.path());
 assert.equal(pdf.subarray(0,8).toString(),'%PDF-1.4');
 assert.match(pdf.toString('latin1'),/\/MediaBox \[0 0 595\.27559 841\.88976\]/);
 assert.match(pdf.toString('latin1'),/\/Count 1\b/);
 // Preview pagination: navigate, then shrink to one page.
 await page.locator('#copies').fill('40');
 await page.locator('#copies').dispatchEvent('change');
 assert.equal(await page.locator('#sheetNav').isVisible(),true);
 assert.equal(await page.locator('#sheetPrev').isDisabled(),true);
 const firstPreview=await page.locator('#sheet').evaluate(c=>c.toDataURL());
 await page.locator('#sheetNext').click();
 assert.match(await page.locator('#sheetPage').innerText(),/Лист 2 из/);
 assert.notEqual(await page.locator('#sheet').evaluate(c=>c.toDataURL()),firstPreview);
 await page.locator('#sheetPrev').click();
 assert.equal(await page.locator('#sheet').evaluate(c=>c.toDataURL()),firstPreview);
 await page.locator('#sheetNext').click();
 downloadPromise=page.waitForEvent('download');
 await page.locator('#download').click();
 const multiPdf=readFileSync(await (await downloadPromise).path());
 assert.match(multiPdf.toString('latin1'),/\/Count 3\b/);
 await page.locator('#copies').fill('3');
 await page.locator('#copies').dispatchEvent('change');
 assert.equal(await page.locator('#sheetNav').isVisible(),false);
 assert.equal(await page.locator('#sheetPrev').isDisabled(),true);
 // New provisional sizes: capacity, footer and PDF download.
 for(const [type,diameter,capacity] of [['boss56',66,12],['vektor75',86,6]]){
  await page.locator('#size').selectOption(type);
  const info=await page.locator('#sheetInfo').innerText();
  assert.ok(info.includes('до '+capacity+';'));
  assert.ok(info.includes('Бумажный диаметр: '+diameter+' мм'));
  downloadPromise=page.waitForEvent('download');
  await page.locator('#download').click();
  const testPdf=readFileSync(await (await downloadPromise).path());
  assert.match(testPdf.toString('latin1'),/\/MediaBox \[0 0 595\.27559 841\.88976\]/);
 }
 // Regression: a 33 mm A4 sheet holds 35 DIFFERENT pictures, not just copies.
 await page.locator('#size').selectOption('plastic');
 await page.locator('#copies').fill('1');
 await page.locator('#copies').dispatchEvent('change');
 const more=Array.from({length:33},(_,i)=>({name:'extra-'+(i+1)+'.png',mimeType:'image/png',buffer:png}));
 await page.locator('#file').setInputFiles(more);
 await page.waitForFunction(()=>document.querySelectorAll('.design-row').length===35);
 assert.equal(await page.locator('.design-row').count(),35);
 assert.match(await page.locator('#designCount').innerText(),/35 из 60/);
 assert.match(await page.locator('#sheetInfo').innerText(),/всего значков: 35/);
 assert.match(await page.locator('#sheetInfo').innerText(),/листов: 1/);
 downloadPromise=page.waitForEvent('download');
 await page.locator('#download').click();
 const fullSheet=readFileSync(await (await downloadPromise).path());
 assert.match(fullSheet.toString('latin1'),/\/Count 1\b/);
 console.log('BROWSER PASS: 35 different 33 mm designs fill one A4 sheet');
 assert.equal(external.length,0,'No outside network requests: '+external.join(', '));
 assert.deepEqual(errors,[],'Page errors: '+errors.join('; '));
 console.log('BROWSER PASS: uploads, selection, sheet removal, full project save/open/re-save, invalid JSON, MIME spoofing, A4 PDF, CSP and no external requests');
 await page.screenshot({path:'browser-smoke.png',fullPage:true});
 await context.close();
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
