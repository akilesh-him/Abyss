let schoolVm, schoolReady, schoolPending, schoolCleanState, schoolBootText = '', schoolSerial = '', schoolFlush;
let schoolVisible=false,schoolColumns=104,schoolRows=14;
const schoolBase = '/terminal/v1/';
const schoolToolParts = ['school-tools-9fac5456543a.tar.gz.part-00','school-tools-9fac5456543a.tar.gz.part-01','school-tools-9fac5456543a.tar.gz.part-02'];
const schoolDecode=text=>new TextDecoder().decode(Uint8Array.from(text,c=>c.charCodeAt(0)));
const schoolEmit = (type, data = {}) => postMessage({type, ...data});
const schoolDb = () => new Promise((resolve,reject) => { const r=indexedDB.open('slipstream-shell-v1',1); r.onupgradeneeded=()=>r.result.createObjectStore('states'); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); });
async function schoolState(value) {
 const db=await schoolDb();
 try { return await new Promise((resolve,reject)=>{const tx=db.transaction('states',value?'readwrite':'readonly');const r=value?tx.objectStore('states').put(value,'ready-tools-9fac5456543a'):tx.objectStore('states').get('ready-tools-9fac5456543a');tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);}); } finally {db.close();}
}
async function schoolAsset(name) {
 const url=schoolBase+name; let cache;
 try { cache=await caches.open('slipstream-shell-v1');const hit=await cache.match(url);if(hit)return hit.arrayBuffer(); }catch{/* Private modes may disable persistent caching. */}
 schoolEmit('status',{text:name.startsWith('school-tools-9fac5456543a.tar.gz.part-')?'Downloading Node.js and terminal tools (first launch)…':'Downloading Linux assets…'});
 let bytes;
 if(typeof DecompressionStream==='function' && /^(buildroot\.bin|v86(?:-fallback)?\.wasm)$/.test(name)) {
  try {
   const compressed=await fetch(url+'.gz');
   if(compressed.ok)bytes=await new Response(compressed.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  } catch {}
 }
 if(!bytes) {
  const response=await fetch(url);
  if(!response.ok)throw Error('Could not download '+name+' ('+response.status+')');
  bytes=await response.arrayBuffer();
 }
 if(cache)try{await cache.put(url,new Response(bytes));}catch{}
 return bytes;
}
const schoolSerialDecoder=new TextDecoder();
function schoolFlushSerial() {
 clearTimeout(schoolFlush);schoolFlush=null;
 let end=schoolSerial.length;
 const marker=schoolSerial.lastIndexOf('__DONE_');
 if(marker>=0&&schoolSerial.indexOf('\n',marker)<0)end=marker;
 else for(let size=1;size<7;size++)if(schoolSerial.endsWith('__DONE_'.slice(0,size)))end=schoolSerial.length-size;
 if(end>0){const bytes=schoolSerial.slice(0,end).replace(/__DONE_[a-f0-9]+_[0-9]+\r?\n/g,'');schoolSerial=schoolSerial.slice(end);if(bytes)schoolEmit('serial',{text:schoolSerialDecoder.decode(Uint8Array.from(bytes,c=>c.charCodeAt(0)),{stream:true})});}
}
function schoolOutput(byte) {
 const c=String.fromCharCode(byte);if(schoolVisible)schoolSerial+=c;
 if(schoolSerial.length>32768)schoolSerial=schoolSerial.slice(-32768);
 if(!schoolFlush)schoolFlush=setTimeout(schoolFlushSerial,32);
 if(schoolPending) {
  const p=schoolPending;
  p.line=(p.line+c).slice(-256);
  p.chunk+=c;
  if(c==='\n') {
   const m=p.line.match(new RegExp('^'+p.marker+'([0-9]+)\r?\n$'));
   if(m){schoolPending=null;clearTimeout(p.timer);const text=schoolDecode(p.text+p.chunk.slice(0,-m[0].length)).replace(/\r/g,'').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').replace(/\n$/,'');p.resolve({stdout:text.slice(0,16000)+(p.truncated?'\n[Output truncated]':''),exit_code:p.override??Number(m[1])});return;}
   p.line='';
  }
  if(p.chunk.length>=1024 && c==='\n') {if(p.text.length+p.chunk.length>16000)p.truncated=true;if(p.text.length<16000)p.text=(p.text+p.chunk).slice(0,16000);p.chunk='';}
  if(p.chunk.length>17000){if(p.text.length<16000)p.text=(p.text+p.chunk.slice(0,-256)).slice(0,16000);p.chunk=p.chunk.slice(-256);p.truncated=true;}
 }
 schoolBootText=(schoolBootText+c).slice(-2048);
}
function schoolSend(command,timeout=15000) {
 return new Promise((resolve,reject)=>{
  const id=crypto.randomUUID().replaceAll('-','');const marker='__DONE_'+id+'_';
  schoolPending={marker,text:'',chunk:'',line:'',resolve,reject};
  schoolPending.timer=setTimeout(()=>void schoolInterrupt(124),timeout);
  schoolVm.serial0_send(command+`; printf '\\n${marker}%s\\n' "$?"\n`);
 });
}
async function schoolRestore() {
 const saved=schoolCleanState || await schoolState();if(!saved)return false;schoolCleanState=saved;
 const state=await new Response(saved.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 await schoolVm.stop();await schoolVm.restore_state(state);schoolVm.run();return true;
}
async function schoolInterrupt(code=130) {
 const p=schoolPending;if(!p)return;
 p.override=code;clearTimeout(p.timer);schoolVm.serial0_send('\x03');
 schoolVm.serial0_send(`\nprintf '\\n${p.marker}%s\\n' '${code}'\n`);
 p.timer=setTimeout(async()=>{
  if(schoolPending!==p)return;schoolPending=null;
  try { if(!await schoolRestore())throw Error('Clean snapshot unavailable; reload to restart Linux.');p.resolve({stdout:(p.text+p.chunk).replace(/\r/g,'').slice(0,15000)+'\nCommand interrupted; restored clean Linux session.',exit_code:code}); }
  catch(e){p.reject(e);schoolReady=null;}
 },2000);
}
async function schoolBoot() {
 schoolBootText='';schoolVisible=false;schoolSerial='';clearTimeout(schoolFlush);schoolFlush=null;
 schoolEmit('status',{text:'Loading terminal runtime…'});
 const [lib,wasm,bios,vga,kernel,startup,...toolParts]=await Promise.all(['libv86.js','v86.wasm','seabios.bin','vgabios.bin','buildroot.bin','school-startup.sh',...schoolToolParts].map(schoolAsset));
 const script=URL.createObjectURL(new Blob([lib],{type:'text/javascript'}));importScripts(script);URL.revokeObjectURL(script);
 schoolEmit('status',{text:'Starting Linux…'});
 let runtimeWasm=wasm;try{await WebAssembly.compile(runtimeWasm);}catch{runtimeWasm=await schoolAsset('v86-fallback.wasm');await WebAssembly.compile(runtimeWasm);}
 const wasmUrl=URL.createObjectURL(new Blob([runtimeWasm],{type:'application/wasm'}));
 const createVm=async()=>{
  schoolVm=new V86({wasm_path:wasmUrl,memory_size:128*1024*1024,vga_memory_size:1024*1024,bios:{buffer:bios},vga_bios:{buffer:vga},bzimage:{buffer:kernel},filesystem:{},cmdline:'console=ttyS0 tsc=reliable mitigations=off random.trust_cpu=on',autostart:false,disable_keyboard:true,disable_mouse:true,disable_speaker:true});
  schoolVm.add_listener('serial0-output-byte',schoolOutput);
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Linux emulator initialization timed out.')),180000);schoolVm.add_listener('emulator-loaded',()=>{clearTimeout(timer);resolve();});});
 };
 await createVm();
 let restored=false;
 try{restored=await schoolRestore();}catch{
  schoolCleanState=null;
  try{const db=await schoolDb();db.transaction('states','readwrite').objectStore('states').delete('ready-tools-9fac5456543a');db.close();}catch{/* Storage may be disabled. */}
  await schoolVm.destroy();await createVm();
 }
 URL.revokeObjectURL(wasmUrl);
 if(!restored) {
  schoolEmit('status',{text:'Booting Linux…'});
  schoolVm.run();const start=Date.now();
  await new Promise((resolve,reject)=>{const poll=setInterval(()=>{if(/(?:~% |~# |\/ # |login: )$/.test(schoolBootText)){clearInterval(poll);resolve();}else if(Date.now()-start>180000){clearInterval(poll);reject(Error('Linux boot timed out.'));}},50);});
  if(schoolBootText.endsWith('login: ')){schoolVm.serial0_send('root\n');await new Promise(resolve=>setTimeout(resolve,1000));}
  const init=await schoolSend("stty -echo; export PS1=''; { grep -q ' /mnt 9p ' /proc/mounts || mount -t 9p -o trans=virtio,version=9p2000.L host9p /mnt; } && mkdir -p /mnt/slipstream && cd /mnt/slipstream",15000);
  if(init.exit_code!==0)throw Error('Linux 9p mount failed: '+init.stdout);
  schoolEmit('status',{text:'Installing Node.js and terminal tools (first launch; this may take a few minutes)…'});
  for(let i=0;i<toolParts.length;i++){await schoolVm.create_file('slipstream/.slipstream-tools.tar.gz.part-'+String(i).padStart(2,'0'),new Uint8Array(toolParts[i]));toolParts[i]=null;}
  const install=await schoolSend("set -e; cat /mnt/slipstream/.slipstream-tools.tar.gz.part-* > /mnt/slipstream/.slipstream-tools.tar.gz; gzip -t /mnt/slipstream/.slipstream-tools.tar.gz; mkdir -p /mnt/.slipstream-tools; gzip -dc /mnt/slipstream/.slipstream-tools.tar.gz | tar -xf - -C /mnt/.slipstream-tools; rm /mnt/slipstream/.slipstream-tools.tar.gz /mnt/slipstream/.slipstream-tools.tar.gz.part-*; ln -sf /mnt/.slipstream-tools/lib/ld-musl-i386.so.1 /lib/ld-musl-i386.so.1; printf '%s\\n' '/mnt/.slipstream-tools/lib:/mnt/.slipstream-tools/usr/lib' > /etc/ld-musl-i386.path; ln -sf /mnt/.slipstream-tools/bin/bash /bin/bash; export PATH=/mnt/.slipstream-tools/usr/bin:/mnt/.slipstream-tools/bin:$PATH TERM=xterm-256color TERMINFO=/mnt/.slipstream-tools/etc/terminfo MAGIC=/mnt/.slipstream-tools/usr/share/misc/magic.mgc; bash --noprofile --norc -c 'jq --version && nano --version | head -1 && node --version && npm --version && stat --help >/dev/null'",300000);
  if(install.exit_code!==0)throw Error('Linux tool installation failed: '+install.stdout);
  schoolEmit('status',{text:'Saving terminal startup snapshot…'});
  await schoolVm.stop();const state=await schoolVm.save_state();
  try { const compressed=await new Response(new Blob([state]).stream().pipeThrough(new CompressionStream('gzip'))).blob();schoolCleanState=compressed;await schoolState(compressed); } catch { schoolEmit('status',{text:'Linux ready (snapshot storage unavailable)'}); }
  schoolVm.run();
 }
 await schoolVm.create_file('slipstream/.school-startup.sh',new Uint8Array(startup));
 const banner=await schoolSend('sh /mnt/slipstream/.school-startup.sh');
 if(banner.exit_code!==0)throw Error('Linux startup script failed: '+banner.stdout);
 schoolSerial='';schoolVisible=true;schoolEmit('serial',{text:banner.stdout+'\r\n'});
 schoolEmit('ready',{restored});
}
let schoolQueue=Promise.resolve(), schoolIdle, schoolPause=Promise.resolve();
const schoolCancelled=new Set();
onmessage=({data})=>{
 if(data.type==='resize'){schoolColumns=Math.min(240,Math.max(20,Number(data.cols)||104));schoolRows=Math.min(80,Math.max(8,Number(data.rows)||14));return;}
 if(data.type==='stdin'){if(schoolPending && typeof data.text==='string')schoolVm.serial0_send(data.text.slice(0,8192));return;}
 if(data.type==='interrupt'){if(data.id)schoolCancelled.add(data.id);void schoolInterrupt();return;}
 schoolQueue=schoolQueue.then(async()=>{
  clearTimeout(schoolIdle);await schoolPause;if(!schoolReady)schoolReady=schoolBoot();await schoolReady;schoolVm.run();
  if(schoolCancelled.delete(data.id)){schoolEmit('result',{id:data.id,result:{stdout:'Command cancelled.',exit_code:130}});return;}
  if(data.type==='boot') {schoolEmit('result',{id:data.id,result:true});}
  else if(data.type==='complete') {
   if(typeof data.prefix!=='string'||data.prefix.length>512)throw Error('Completion prefix is too long.');
   const quote=text=>"'"+text.replaceAll("'","'\"'\"'")+"'";
   const script='compgen '+(data.commands?'-c':'-f')+" -- \"$1\" | sort -u | head -80 | while IFS= read -r item; do if [ -d \"$item\" ]; then printf '%s/\\n' \"$item\"; else printf '%s\\n' \"$item\"; fi; done";
   const visible=schoolVisible;schoolVisible=false;schoolSerial='';
   try{const result=await schoolSend('bash --noprofile --norc -c '+quote(script)+' bash '+quote(data.prefix),3000);schoolEmit('result',{id:data.id,result:result.stdout.split('\n').filter(Boolean)});}
   finally{schoolSerial='';schoolVisible=visible;}
  }
  else if(data.type==='shell') {
   if(typeof data.command!=='string'||data.command.length>16000)throw Error('Command must be at most 16,000 characters.');
   const name='.slipstream-command.sh';
   const prefix=data.terminal ? `if [ -f /mnt/slipstream/.school-terminal-cwd ]; then IFS= read -r school_terminal_dir < /mnt/slipstream/.school-terminal-cwd; cd -- "$school_terminal_dir" 2>/dev/null || cd /mnt/slipstream; fi\ntrap 'pwd -P > /mnt/slipstream/.school-terminal-cwd' EXIT\n` : '';
   await schoolVm.create_file('slipstream/'+name,new TextEncoder().encode(prefix+data.command+'\n'));
   if(schoolCancelled.delete(data.id)){schoolEmit('result',{id:data.id,result:{stdout:'Command cancelled.',exit_code:130}});return;}
   schoolEmit('command',{id:data.id,command:data.command});
   const result=await schoolSend('stty cols '+schoolColumns+' rows '+schoolRows+'; bash --noprofile --norc /mnt/slipstream/'+name,Math.min(300000,Math.max(100,data.timeout??15000)));
   schoolCancelled.delete(data.id);schoolFlushSerial();schoolEmit('result',{id:data.id,result});
  }else if(data.type==='write') {await schoolVm.create_file('slipstream/'+data.path,new Uint8Array(data.bytes));schoolEmit('result',{id:data.id,result:true});}
  else if(data.type==='read') {const bytes=await schoolVm.read_file('slipstream/'+data.path);if(bytes.byteLength>4*1024*1024)throw Error('Exports are limited to 4 MB.');schoolEmit('result',{id:data.id,result:bytes},[bytes.buffer]);}
 }).finally(()=>{schoolIdle=setTimeout(()=>{if(schoolVm)schoolPause=schoolVm.stop();},10000);}).catch(error=>{schoolEmit('status',{text:'Linux error: '+(error.message||String(error))});schoolEmit('error',{id:data.id,error:error.message||String(error)});});
};
