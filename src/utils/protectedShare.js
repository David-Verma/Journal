import { isNativeAndroidApp, RecordFileShare } from '../native/androidShell.js';

const SHARE_PASSWORD = 'fourzero';
const MIME_XLS = 'application/vnd.ms-excel';

function toBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  return btoa(binary);
}
async function createProtectedShareFile(sourceFile) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure file protection is unavailable on this device.');
  const sourceBytes = new Uint8Array(await sourceFile.arrayBuffer());
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(SHARE_PASSWORD), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, sourceBytes);
  const payload = { fileName: sourceFile.name, mimeType: sourceFile.type || MIME_XLS, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(encrypted)) };
  const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Protected RECORD export</title>
<style>body{margin:0;background:#080b10;color:#eef2f8;font:16px system-ui;display:grid;min-height:100vh;place-items:center}.card{box-sizing:border-box;width:min(440px,calc(100% - 32px));padding:26px;border:1px solid #28364b;border-radius:20px;background:#111a27}h1{font-size:22px;margin:0 0 8px}p{color:#aab6c7;line-height:1.5}input,button{box-sizing:border-box;width:100%;padding:14px;border-radius:11px;font:inherit}input{margin:12px 0;background:#080b10;color:white;border:1px solid #35435a}button{border:0;background:#00bd91;color:#001b14;font-weight:800}#status{min-height:24px;font-size:13px}</style>
<div class="card"><h1>RECORD protected export</h1><p>This spreadsheet is encrypted. Enter the password shared by the sender to unlock and download it.</p><form id="unlock"><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required><button>Unlock spreadsheet</button></form><p id="status" role="status"></p></div>
<script>
const encoded='${encoded}';
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
document.getElementById('unlock').addEventListener('submit',async e=>{
 e.preventDefault();const status=document.getElementById('status');const button=e.currentTarget.querySelector('button');button.disabled=true;status.textContent='Decrypting…';
 try{const payload=JSON.parse(decodeURIComponent(escape(atob(encoded))));const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(document.getElementById('password').value),'PBKDF2',false,['deriveKey']);const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:from64(payload.salt),iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(payload.iv)},key,from64(payload.data));const blob=new Blob([clear],{type:payload.mimeType});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=payload.fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);status.textContent='Unlocked. Spreadsheet download started.';}
 catch(err){status.textContent='Incorrect password or damaged file. Check the password and try again.';}
 finally{button.disabled=false;}
});
</script></html>`;
  return new File([html], sourceFile.name.replace(/\.xls$/i, '') + '-protected.html', { type: 'text/html' });
}
function downloadInBrowser(file) {
  const url = URL.createObjectURL(file); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = file.name; anchor.style.display = 'none';
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function saveAndOpenExport(file) {
  if (isNativeAndroidApp()) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await RecordFileShare.openFile({ fileName: file.name, mimeType: file.type || MIME_XLS, base64: toBase64(bytes) });
    return;
  }
  downloadInBrowser(file);
}
export async function shareProtectedExport(file, { title = 'RECORD export', text = 'Password-protected RECORD spreadsheet. Ask the sender for the password.' } = {}) {
  const protectedFile = await createProtectedShareFile(file);
  if (isNativeAndroidApp()) {
    const bytes = new Uint8Array(await protectedFile.arrayBuffer());
    await RecordFileShare.shareFile({ fileName: protectedFile.name, mimeType: protectedFile.type, base64: toBase64(bytes), title, text });
    return;
  }
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [protectedFile] })) {
    await navigator.share({ title, text, files: [protectedFile] }); return;
  }
  downloadInBrowser(protectedFile);
}
