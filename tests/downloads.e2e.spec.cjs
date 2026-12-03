'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test.use({ browserName: 'chromium', acceptDownloads: true });
test.setTimeout(90000);

function pdfSummary(bytes) {
  const str = bytes.toString('latin1');
  if (!str.startsWith('%PDF-')) throw Error('Downloaded file is not a PDF');
  const pageCount=(str.match(/\/Type\s*\/Page\b/g)||[]).length;
  if (!str.includes('/XObject')) throw Error('PDF pages are missing rendered images');
  return { pageCount, byteCount: bytes.length };
}
async function fillNotice(page, {tenant,street,amount}) {
  await page.locator('#tenant').fill(tenant);
  await page.locator('#street').fill(street);
  await page.locator('#cityline').fill('Louisville, KY 40220');
  await expect(page.locator('#owner, #refNumber')).toHaveCount(0);
  await expect(page.locator('.sender').first()).toContainText('Po Box 7');
  await page.locator('#charges [data-key="amount"]').first().fill(amount);
  await page.locator('#charges [data-key="amountDue"]').first().fill(amount);
}
async function getDownload(page, button) {
  page.once('dialog',dialog=>dialog.accept());
  const promise=page.waitForEvent('download',{timeout:45000});
  await page.locator(button).click();
  const download=await promise;
  if(download.failure() && await download.failure())throw Error(await download.failure());
  return download;
}

test('single notice PDF uses property filename and correct PDF page geometry', async ({page}) => {
  await page.goto('http://127.0.0.1:8765/generator.html');
  await page.evaluate(()=>localStorage.clear());
  await page.reload();
  await fillNotice(page,{tenant:'Example Tenant',street:'11 Edmonia Ave',amount:'950.00'});
  const download=await getDownload(page,'#downloadOne');
  expect(download.suggestedFilename()).toBe('11 Edmonia Ave.pdf');
  const file=path.join(os.tmpdir(),'oaktown-single-verified.pdf');
  await download.saveAs(file);
  const bytes=fs.readFileSync(file);
  expect(pdfSummary(bytes).pageCount).toBe(1);
  expect(bytes.length).toBeGreaterThan(5000);
  const text=bytes.toString('latin1');
  expect(text).toMatch(/\/MediaBox\s*\[\s*0(?:\.0*)?\s+0(?:\.0*)?\s+612(?:\.0*)?\s+792(?:\.0*)?\s*\]/);
  await expect(page.locator('#downloadStatus')).toContainText('PDF downloaded');
});

test('multi-charge notice yields a continuation page', async ({page}) => {
  await page.goto('http://127.0.0.1:8765/generator.html');
  await page.evaluate(()=>localStorage.clear());
  await page.reload();
  await fillNotice(page,{tenant:'Second Example',street:'5413 Wintergreen Road',amount:'1000.00'});
  await page.locator('#addCharge').click();
  await page.locator('#charges [data-key="category"]').nth(1).fill('LATE FEE');
  await page.locator('#charges [data-key="description"]').nth(1).fill('Prior late fee');
  await page.locator('#charges [data-key="status"]').nth(1).fill('DUE');
  await page.locator('#charges [data-key="amount"]').nth(1).fill('50.00');
  await page.locator('#charges [data-key="amountDue"]').nth(1).fill('50.00');
  const d=await getDownload(page,'#downloadOne');
  const file=path.join(os.tmpdir(),'oaktown-two-page-verified.pdf');
  await d.saveAs(file);
  expect(pdfSummary(fs.readFileSync(file)).pageCount).toBe(2);
});

test('notice statement status labels fit fully in first and continuation page PDFs', async ({page}) => {
 await page.goto('http://127.0.0.1:8765/generator.html');
 await page.evaluate(()=>localStorage.clear());await page.reload();
 await fillNotice(page,{tenant:'Fictional Resident',street:'111 Example Street',amount:'614.50'});
 await page.locator('#charges [data-key="status"]').first().fill('PAST DUE');
 await page.locator('#addCharge').click();
 await page.locator('#charges [data-key="status"]').nth(1).fill('PAST DUE');
 await page.locator('#addCharge').click();
 await page.locator('#charges [data-key="status"]').nth(2).fill('PARTIALLY PAID');
 for(const i of [1,2]){
  await page.locator('#charges [data-key="dueDate"]').nth(i).fill('10/06/2026');
  await page.locator('#charges [data-key="category"]').nth(i).fill('LATE_FEE');
  await page.locator('#charges [data-key="description"]').nth(i).fill('October late fees');
  await page.locator('#charges [data-key="amount"]').nth(i).fill('47.75');
  await page.locator('#charges [data-key="amountDue"]').nth(i).fill('47.75');
 }
 const metrics=await page.locator('#printPages .statement tbody tr td:nth-child(4)').evaluateAll(cells=>cells.map(td=>{
  const range=document.createRange();range.selectNodeContents(td);
  const cell=td.getBoundingClientRect();
  const chunks=[...range.getClientRects()];
  const style=getComputedStyle(td);
  return {status:td.textContent.trim(),fontSize:parseFloat(style.fontSize),width:cell.width,
   clipped:chunks.some(r=>r.right>cell.right-1||r.left<cell.left+1||r.bottom>cell.bottom-1)};
 }));
 expect(metrics.map(x=>x.status)).toEqual(['PAST DUE','PAST DUE','PARTIALLY PAID']);
 expect(metrics.every(x=>!x.clipped),JSON.stringify(metrics)).toBe(true);
 expect(metrics.every(x=>x.width>=85),JSON.stringify(metrics)).toBe(true);
 expect(metrics.every(x=>x.fontSize<=13.4),JSON.stringify(metrics)).toBe(true);
 const d=await getDownload(page,'#downloadOne');
 const file=path.join(os.tmpdir(),'oaktown-status-column-verified.pdf');
 await d.saveAs(file);
 expect(pdfSummary(fs.readFileSync(file)).pageCount).toBe(2);
});

test('batch ZIP contains individual property-named PDFs, and handles duplicate property names', async ({page}) => {
  await page.goto('http://127.0.0.1:8765/generator.html');
  await page.evaluate(()=>localStorage.clear());
  await page.reload();
  await fillNotice(page,{tenant:'Example One',street:'11 Edmonia Ave',amount:'900.00'});
  await page.locator('#addNotice').click();
  await fillNotice(page,{tenant:'Example Two',street:'1715 Baird Ave',amount:'1100.00'});
  await page.locator('#addNotice').click();
  await fillNotice(page,{tenant:'Example Three',street:'1715 Baird Ave',amount:'1200.00'});
  const d=await getDownload(page,'#downloadBatch');
  expect(d.suggestedFilename()).toMatch(/^Oaktown_7_Day_Notices_\d{4}-\d{2}-\d{2}\.zip$/);
  const file=path.join(os.tmpdir(),'oaktown-batch-verified.zip');
  await d.saveAs(file);
  const bytes=fs.readFileSync(file);
  const names=await page.evaluate(async base64=>{
    const binary=atob(base64);
    const data=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
    const archive=await JSZip.loadAsync(data);
    const names=Object.keys(archive.files).sort();
    const pdfHeaders={};
    for(const name of names){
      const content=await archive.file(name).async('uint8array');
      pdfHeaders[name]=String.fromCharCode(...content.slice(0,5));
    }
    return {names,pdfHeaders};
  },bytes.toString('base64'));
  expect(names.names).toEqual(['11 Edmonia Ave.pdf','1715 Baird Ave (2).pdf','1715 Baird Ave.pdf']);
  for(const name of names.names)expect(names.pdfHeaders[name]).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(10000);
});

test('Firm Book downloads directly from top toolbar as US Letter landscape PDF',async({page})=>{
 await page.goto('http://127.0.0.1:8765/generator.html');
 await page.evaluate(()=>localStorage.clear());await page.reload();
 await fillNotice(page,{tenant:'Example Resident',street:'100 Example Street',amount:'900.00'});
 await expect(page.locator('#viewFirm')).toBeVisible();
 await expect(page.locator('#downloadFirm')).toBeVisible();
 await expect(page.locator('#firmSender,#printFirm,#openFirm')).toHaveCount(0);
 const download=await getDownload(page,'#downloadFirm');
 expect(download.suggestedFilename()).toMatch(/^Oaktown_Firm_Book_\d{4}-\d{2}-\d{2}\.pdf$/);
 const file=path.join(os.tmpdir(),'oaktown-firm-book-verified.pdf');await download.saveAs(file);
 const bytes=fs.readFileSync(file),summary=pdfSummary(bytes);
 expect(summary.pageCount).toBe(1);
 expect(bytes.toString('latin1')).toMatch(/\/MediaBox\s*\[\s*0(?:\.0*)?\s+0(?:\.0*)?\s+792(?:\.0*)?\s+612(?:\.0*)?\s*\]/);
 expect(summary.byteCount).toBeGreaterThan(10000);
 await expect(page.locator('#downloadStatus')).toContainText('Firm Book PDF downloaded');
});

// The PS Form is rasterized. Open the saved PDF and compare the ink in each
// recipient field to the preview whose exact strings are asserted below.
async function checkFirmPdf(frame,bytes){
 await frame.locator('#viewFirm').click();
 const matches=await frame.locator('.firm-sheet').evaluate(async(sheet,encoded)=>{
  const pdfjs=await import('/vendor/lease-pdf/pdfjs/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc='/vendor/lease-pdf/pdfjs/pdf.worker.mjs';
  const pdf=await pdfjs.getDocument({data:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),isEvalSupported:false}).promise;
  const page=await pdf.getPage(1),viewport=page.getViewport({scale:8/3});
  const out=document.createElement('canvas');out.width=viewport.width;out.height=viewport.height;
  const actual=out.getContext('2d');
  await page.render({canvasContext:actual,viewport}).promise;
  const expected=(await window.html2canvas(sheet,{scale:2,logging:false,scrollX:0,scrollY:0,width:1056,height:816})).getContext('2d');
  const bounds=sheet.getBoundingClientRect();
  const results=Array.from(sheet.querySelectorAll('.firm-address span'),span=>{
   const rect=span.getBoundingClientRect();
   const region=[Math.round((rect.left-bounds.left)*2),Math.round((rect.top-bounds.top)*2),Math.round(rect.width*2),Math.round(rect.height*2)];
   const a=actual.getImageData(...region).data,b=expected.getImageData(...region).data;
   let ink=0,different=0;
   for(let i=0;i<b.length;i+=4){
    if(b[i]<128)ink++;
    if((a[i]<128)!==(b[i]<128))different++;
   }
   return ink>100&&different/ink<0.08;
  });
  await pdf.destroy();return results;
 },bytes.toString('base64'));
 expect(matches).toEqual(Array(6).fill(true));
}

for(const needsReview of [false,true]){
 test('Firm Book retains exact batch entries '+(needsReview?'after guided correction':'on direct download'),async({page},testInfo)=>{
  const notices=[
   {id:'first',tenant:'Robin  Sample & Lee Example',street:'124  Cedar Way, Apt #7',cityline:'Example City, KY 40001',owner:'Example Rentals',charges:[]},
   {id:'second',tenant:'Morgan Finch',street:'210 Maple Lane',cityline:'Meadow Town, KY 40002',firmSender:'Sample Properties',charges:[]}
  ];
  const batch={selected:'second',properties:[],notices:structuredClone(notices)};
  if(needsReview){batch.notices[0].tenant=' ';batch.notices[0].owner='';batch.notices[0].cityline=''}
  await page.addInitScript(batch=>localStorage.setItem('oaktown_7day_notice_generator_v1',JSON.stringify(batch)),batch);
  await page.goto('http://127.0.0.1:8765/#/notices');
  const frame=page.frameLocator('#studio-frame');
  await frame.locator('#street').fill('210 Maple Lane, Suite B');
  notices[1].street='210 Maple Lane, Suite B';
  let confirmations=0;
  page.on('dialog',async dialog=>{
   expect(dialog.type()).toBe('confirm');
   expect(dialog.message()).toMatch(/^Verify every Firm Book recipient/);
   confirmations++;await dialog.accept();
  });
  const pending=page.waitForEvent('download');
  await frame.locator('#downloadFirm').click();
  if(needsReview){
   for(const [label,value] of [['Recipient name(s)',notices[0].tenant],['Mailing city, state and ZIP',notices[0].cityline],['Firm Book sender name',notices[0].owner]]){
    const field=frame.getByLabel(label,{exact:true});
    await expect(field).toBeFocused();
    await expect(frame.locator('#firm-review-entry')).toContainText('Entry 1 of 2');
    await field.fill(value);
    await frame.locator('#firm-review-save').click();
   }
  }
  const download=await pending;
  const file=testInfo.outputPath('firm-book.pdf');
  await download.saveAs(file);
  expect(await download.failure()).toBeNull();
  expect(confirmations).toBe(1);
  const bytes=fs.readFileSync(file);
  expect(pdfSummary(bytes).pageCount).toBe(1);
  const lines=await frame.locator('.firm-address span').allTextContents();
  expect(lines).toEqual(notices.flatMap(n=>[n.tenant,n.street,n.cityline]));
  await checkFirmPdf(frame,bytes);
  await expect(frame.locator('#noticeList [aria-pressed="true"]')).toHaveAttribute('data-select','second');
  await expect(frame.locator('#street')).toHaveValue(notices[1].street);
  await expect(frame.locator('#downloadStatus')).toContainText('Firm Book PDF downloaded');
 });
}
