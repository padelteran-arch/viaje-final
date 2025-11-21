/* ============================
  VIAJES TERÁN - app.js (FIJACIONES)
  - Correcciones: PDF robusto, reset/retorno siempre, clima fallback.
  ============================ */

/* ---------- CONFIG ---------- */
const OPENWEATHER_API_KEY = "REEMPLAZA_AQUI_TU_OPENWEATHER_KEY"; // <- PONÉ TU KEY
const KEY_TRIPS = "vt_trips_v3";
const KEY_PASS = "vt_pass_v3";
const KEY_DOCS = "vt_docs_v3";

/* ---------- STATE ---------- */
let trips = JSON.parse(localStorage.getItem(KEY_TRIPS) || "[]");
let passengersDB = JSON.parse(localStorage.getItem(KEY_PASS) || "[]");

/* ---------- FS Access (IndexedDB) - para almacenar directory handle (sigue igual) ---------- */
let savedDirHandle = null;
const FS_DB = 'vt_fs_db';
const FS_STORE = 'handles';
function idbOpen(){ return new Promise((res,rej)=>{ const r = indexedDB.open(FS_DB,1); r.onupgradeneeded = ()=> r.result.createObjectStore(FS_STORE); r.onsuccess = ()=> res(r.result); r.onerror = ()=> rej(r.error); }); }
async function saveDirHandleToIDB(handle){ try{ const db = await idbOpen(); const tx = db.transaction(FS_STORE,'readwrite'); tx.objectStore(FS_STORE).put(handle, 'dir'); return new Promise((res,rej)=>{ tx.oncomplete = ()=> res(true); tx.onerror = ()=> rej(tx.error); }); }catch(e){ console.warn('IDB save error', e); } }
async function getDirHandleFromIDB(){ try{ const db = await idbOpen(); return new Promise((res,rej)=>{ const tx = db.transaction(FS_STORE,'readonly'); const req = tx.objectStore(FS_STORE).get('dir'); req.onsuccess = ()=> res(req.result); req.onerror = ()=> rej(req.error); }); }catch(e){ console.warn('IDB get error', e); return null; } }

/* ---------- DOM refs ---------- */
const pantallas = document.querySelectorAll(".pantalla");
const kmInput = document.getElementById("km-vehiculo");
const fechaEl = document.getElementById("fecha");
const horaEl = document.getElementById("hora");
const tempEl = document.getElementById("temp");
const iconoClimaEl = document.getElementById("icono-clima");
const ciudadEl = document.getElementById("ciudad");

const passengerFormsContainer = document.getElementById("passenger-forms");
const passengerCountEl = document.getElementById("passenger-count");
const btnAddPassenger = document.getElementById("btn-add-passenger");
const btnStartTrip = document.getElementById("btn-start-trip");

const historyListEl = document.getElementById("history-list");
const passengerDbListEl = document.getElementById("passenger-db-list");

const confirmModal = document.getElementById('confirm-modal');
const confirmText = document.getElementById('confirm-text');
const confirmYes = document.getElementById('confirm-yes');
const confirmNo = document.getElementById('confirm-no');

const editModal = document.getElementById('edit-passenger-modal');
const editDni = document.getElementById('edit-dni');
const editName = document.getElementById('edit-name');
const editPhone = document.getElementById('edit-phone');
const editSave = document.getElementById('edit-save');
const editCancel = document.getElementById('edit-cancel');

/* ---------- Navigation with history (to capture back button) ---------- */
function openTab(id, push=true){
  pantallas.forEach(p=>p.classList.remove('activo'));
  const el = document.getElementById(id);
  if(!el) return;
  el.classList.add('activo');
  localStorage.setItem('ultimaPantalla', id);
  if(push) history.pushState({tab:id}, '', `#${id}`);
}
document.querySelectorAll('.btn-acceso').forEach(b => b.addEventListener('click', ()=> openTab(b.dataset.target)));
document.querySelectorAll('.back-btn').forEach(b => b.addEventListener('click', ()=> openTab(b.dataset.target || 'pantalla-inicio')));

window.addEventListener('popstate', (e)=>{
  const state = e.state;
  if(state && state.tab) openTab(state.tab, false);
  else openTab('pantalla-inicio', false);
});
const last = localStorage.getItem('ultimaPantalla') || 'pantalla-inicio';
openTab(last, false);
history.replaceState({tab:last}, '', `#${last}`);

/* ---------- Fecha/Hora ---------- */
function tick(){
  const now = new Date();
  fechaEl.textContent = now.toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
  horaEl.textContent = now.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
}
tick(); setInterval(tick,10000);

/* ---------- KM load/save ---------- */
const vehStored = JSON.parse(localStorage.getItem('vt_veh_v3') || "{}");
kmInput.value = vehStored.km || 0;
kmInput.addEventListener('change', ()=>{
  vehStored.km = Number(kmInput.value || 0);
  localStorage.setItem('vt_veh_v3', JSON.stringify(vehStored));
});

/* ---------- Helpers ---------- */
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,6); }
function fileToDataURL(file){ return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(file); }); }
function dataURLToBlob(dataURL){
  const parts = dataURL.split(','), mime = parts[0].match(/:(.*?);/)[1];
  const binary = atob(parts[1]);
  let len = binary.length, arr = new Uint8Array(len);
  for(let i=0;i<len;i++) arr[i]=binary.charCodeAt(i);
  return new Blob([arr], {type:mime});
}

/* ---------- Passenger forms ---------- */
let currentForms = 0;
function createPassengerCard(index){
  const card = document.createElement('div');
  card.className = 'pasajero-card';
  card.dataset.index = index;
  const numero = index + 1;
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong>PASAJERO ${numero}</strong>
      <div style="display:flex;gap:8px">
        <button class="btn btn-ghost btn-remove">ELIMINAR</button>
      </div>
    </div>

    <label>DNI</label><input class="p-dni" type="text" />

    <label>APELLIDO Y NOMBRE</label><input class="p-name" type="text" />

    <label>N° CELULAR</label><input class="p-phone" type="text" />

    <label>FOTOS DNI (HASTA 2)</label>
    <input class="p-dni-files" type="file" accept="image/*" capture="environment" multiple />
    <div class="preview-row dni-preview"></div>

    <label>FOTOS EQUIPAJE</label>
    <input class="p-luggage-files" type="file" accept="image/*" capture="environment" multiple />
    <div class="preview-row luggage-preview"></div>

    <label>OBSERVACIONES</label><textarea class="p-notes"></textarea>
  `;

  card.querySelector('.btn-remove').addEventListener('click', ()=>{
    card.remove();
    currentForms--;
    updatePassengerCount();
    renumberPassengerCards();
  });

  const dniFilesInput = card.querySelector('.p-dni-files');
  const dniPreview = card.querySelector('.dni-preview');
  dniFilesInput.addEventListener('change', async (e)=>{
    dniPreview.innerHTML = '';
    const files = Array.from(e.target.files).slice(0,2);
    const urls = [];
    for(const f of files){
      const d = await fileToDataURL(f);
      urls.push(d);
      const img = document.createElement('img'); img.src = d;
      dniPreview.appendChild(img);
    }
    card.dataset.dniPhotos = JSON.stringify(urls);
    try{ await trySaveFilesToDevice(files, `dni_${uid()}`); }catch(e){ /* no-op */ }
  });

  const lugFilesInput = card.querySelector('.p-luggage-files');
  const lugPreview = card.querySelector('.luggage-preview');
  lugFilesInput.addEventListener('change', async (e)=>{
    lugPreview.innerHTML = '';
    const files = Array.from(e.target.files);
    const urls = [];
    for(const f of files){
      const d = await fileToDataURL(f);
      urls.push(d);
      const img = document.createElement('img'); img.src = d;
      lugPreview.appendChild(img);
    }
    card.dataset.luggagePhotos = JSON.stringify(urls);
    try{ await trySaveFilesToDevice(files, `luggage_${uid()}`); }catch(e){ /* no-op */ }
  });

  return card;
}
function renumberPassengerCards(){
  const cards = passengerFormsContainer.querySelectorAll('.pasajero-card');
  cards.forEach((c,i)=>{
    const strong = c.querySelector('strong');
    if(strong) strong.textContent = `PASAJERO ${i+1}`;
    c.dataset.index = i;
  });
}
function addPassengerForm(){
  if(currentForms >= 4) { alert('LÍMITE DE 4 PASAJEROS'); return; }
  const card = createPassengerCard(currentForms);
  passengerFormsContainer.appendChild(card);
  currentForms++;
  updatePassengerCount();
}
btnAddPassenger.addEventListener('click', addPassengerForm);
function updatePassengerCount(){ passengerCountEl.textContent = `(${passengerFormsContainer.querySelectorAll('.pasajero-card').length} / 4)`; }

/* ---------- File System helper: save files to device if possible (sin cambios) ---------- */
async function ensureDirHandle(){
  if(savedDirHandle) return savedDirHandle;
  try{
    const h = await getDirHandleFromIDB();
    if(h){
      try{ await h.requestPermission?.({mode:'readwrite'}); savedDirHandle = h; return h; }catch(e){ console.warn('Dir handle permission failed', e); }
    }
  }catch(e){}
  if(window.showDirectoryPicker){
    try{
      const dir = await window.showDirectoryPicker();
      if(dir.requestPermission) await dir.requestPermission({mode:'readwrite'}).catch(()=>{});
      savedDirHandle = dir;
      try{ await saveDirHandleToIDB(dir); }catch(e){ console.warn('save dir handle failed', e); }
      return dir;
    }catch(e){ console.warn('User cancelled directory pick or not allowed', e); return null; }
  }else return null;
}
async function trySaveFilesToDevice(files, prefix){
  const dir = await ensureDirHandle();
  if(!dir) return null;
  const saved = [];
  for(const f of files){
    const ext = f.name.split('.').pop() || 'jpg';
    const name = `${prefix}_${Date.now()}.${ext}`.replace(/\s+/g,'_');
    try{
      const handle = await dir.getFileHandle(name, {create:true});
      const writable = await handle.createWritable();
      await writable.write(f);
      await writable.close();
      saved.push({name, handle});
    }catch(e){ console.warn('Error writing file', e); }
  }
  return saved;
}

/* ---------- Start Trip: collect, save, pdf ---------- */
btnStartTrip.addEventListener('click', async ()=>{
  btnStartTrip.disabled = true;
  let trip = null;
  try{
    const date = document.getElementById('trip-date').value || (new Date()).toISOString().slice(0,10);
    const time = document.getElementById('trip-time').value || (new Date()).toTimeString().slice(0,5);
    const origin = document.getElementById('trip-origin').value.trim();
    const destination = document.getElementById('trip-destination').value.trim();
    const notes = document.getElementById('trip-notes').value.trim();
    const km = Number(kmInput.value || 0);

    const cards = passengerFormsContainer.querySelectorAll('.pasajero-card');
    const passengers = [];
    for(const card of cards){
      const dni = (card.querySelector('.p-dni')?.value || '').trim();
      const name = (card.querySelector('.p-name')?.value || '').trim();
      const phone = (card.querySelector('.p-phone')?.value || '').trim();
      const notesP = (card.querySelector('.p-notes')?.value || '').trim();
      const dniPhotos = card.dataset.dniPhotos ? JSON.parse(card.dataset.dniPhotos) : [];
      const luggagePhotos = card.dataset.luggagePhotos ? JSON.parse(card.dataset.luggagePhotos) : [];

      const p = { id: uid(), dni, name, phone, notes: notesP, dniPhotos, luggagePhotos };
      passengers.push(p);

      if(dni){
        const existing = passengersDB.find(x=>x.dni === dni);
        const dbRec = { dni, name, phone, notes: notesP, dniPhotos };
        if(!existing) passengersDB.unshift(dbRec);
        else {
          existing.name = name || existing.name;
          existing.phone = phone || existing.phone;
          existing.notes = notesP || existing.notes;
          existing.dniPhotos = dbRec.dniPhotos || existing.dniPhotos;
        }
      }
    }

    trip = { id: uid(), createdAt: new Date().toISOString(), date, time, origin, destination, notes, km, passengers };
    trips.unshift(trip);

    // persist BEFORE PDF so data is safe
    localStorage.setItem(KEY_TRIPS, JSON.stringify(trips));
    localStorage.setItem(KEY_PASS, JSON.stringify(passengersDB));

    // generate pdf automatic (numbered) - but protect errors inside generator
    try{
      await generateTripPDFA4(trip);
    }catch(pdfErr){
      console.warn('PDF generation error (continuing):', pdfErr);
      alert('El viaje se guardó, pero hubo un error generando el PDF. Se guardó el viaje en historial.');
    }

  }catch(e){
    console.error(e);
    alert('Ocurrió un error al iniciar viaje. Reintentá.');
  }finally{
    // reset forms and UI, go back to main (ALWAYS)
    passengerFormsContainer.innerHTML = '';
    currentForms = 0;
    updatePassengerCount();
    document.getElementById('trip-origin').value = '';
    document.getElementById('trip-destination').value = '';
    document.getElementById('trip-notes').value = '';
    // reset date/time to now
    const now = new Date();
    document.getElementById('trip-date').value = now.toISOString().slice(0,10);
    document.getElementById('trip-time').value = now.toTimeString().slice(0,5);

    renderHistoryFiltered();
    renderPassengersDB();

    openTab('pantalla-inicio');
    if(trip) alert('VIAJE GUARDADO y PROCESADO.');
    btnStartTrip.disabled = false;
  }
});

/* ---------- Render History & filter (with BORRAR + VER) ---------- */
function renderHistoryFiltered(filter){
  historyListEl.innerHTML = '';
  const from = filter?.from || null;
  const to = filter?.to || null;
  const origin = filter?.origin || null;
  const destination = filter?.destination || null;
  const list = trips.filter(t=>{
    if(from && new Date(t.createdAt) < new Date(from)) return false;
    if(to && new Date(t.createdAt) > new Date(to + 'T23:59:59')) return false;
    if(origin && !t.origin?.toLowerCase().includes(origin.toLowerCase())) return false;
    if(destination && !t.destination?.toLowerCase().includes(destination.toLowerCase())) return false;
    return true;
  });

  for(const t of list){
    const el = document.createElement('div'); el.className='item';
    el.innerHTML = `<div>
      <div class="muted small">${new Date(t.createdAt).toLocaleString('es-AR')}</div>
      <div><strong>${t.origin||'--'}</strong> → ${t.destination||'--'}</div>
      <div class="muted small">Pasajeros: ${t.passengers.length}</div>
    </div>
    <div class="row-actions">
      <button class="btn btn-ghost view-trip" data-id="${t.id}">VER PDF</button>
      <button class="btn btn-ghost del-trip" data-id="${t.id}">BORRAR</button>
    </div>`;
    historyListEl.appendChild(el);
  }

  historyListEl.querySelectorAll('.view-trip').forEach(b=>{
    b.addEventListener('click', ()=>{
      const id = b.dataset.id;
      const trip = trips.find(x=>x.id===id);
      if(trip) generateTripPDFA4(trip);
    });
  });

  historyListEl.querySelectorAll('.del-trip').forEach(b=>{
    b.addEventListener('click', ()=>{
      const id = b.dataset.id;
      showConfirm(`¿Eliminar viaje ${id}?`, async (ok)=>{
        if(!ok) return openTab('pantalla-inicio');
        trips = trips.filter(x=>x.id !== id);
        localStorage.setItem(KEY_TRIPS, JSON.stringify(trips));
        renderHistoryFiltered();
      });
    });
  });
}
document.getElementById('btn-filter-history').addEventListener('click', ()=>{
  const from = document.getElementById('filter-from').value;
  const to = document.getElementById('filter-to').value;
  const origin = document.getElementById('filter-origin').value.trim();
  const destination = document.getElementById('filter-destination').value.trim();
  renderHistoryFiltered({ from, to, origin, destination });
});
document.getElementById('btn-generate-history-pdf').addEventListener('click', async ()=>{
  const from = document.getElementById('filter-from').value;
  const to = document.getElementById('filter-to').value;
  const filtered = trips.filter(t=>{
    if(from && new Date(t.createdAt) < new Date(from)) return false;
    if(to && new Date(t.createdAt) > new Date(to + 'T23:59:59')) return false;
    return true;
  });
  await generateHistoryPDFA4(filtered);
});

/* ---------- Render Passengers DB + search + EDIT & PDF ---------- */
function renderPassengersDB(q){
  passengerDbListEl.innerHTML = '';
  const query = (typeof q === 'string') ? q : (document.getElementById('search-dni').value || '').trim();
  const list = passengersDB.filter(p=> !query || (p.dni && p.dni.includes(query)));
  for(const p of list){
    const el = document.createElement('div'); el.className='pasajero-card';
    el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center">
      <div><strong>${p.name||'--'}</strong><div class="muted small">DNI: ${p.dni||'--'} · TEL: ${p.phone||'--'}</div></div>
      <div style="display:flex;gap:8px">
        <button class="btn btn-ghost view-pass" data-dni="${p.dni}">VER</button>
        <button class="btn btn-ghost edit-pass" data-dni="${p.dni}">EDITAR</button>
      </div>
    </div>`;
    passengerDbListEl.appendChild(el);
  }

  passengerDbListEl.querySelectorAll('.view-pass').forEach(b=>{
    b.addEventListener('click', ()=>{
      const dni = b.dataset.dni;
      const rec = passengersDB.find(x=>x.dni===dni);
      if(rec) alert(`DNI: ${rec.dni}\nNOMBRE: ${rec.name}\nTEL: ${rec.phone}`);
    });
  });

  passengerDbListEl.querySelectorAll('.edit-pass').forEach(b=>{
    b.addEventListener('click', ()=>{
      const dni = b.dataset.dni;
      const recIndex = passengersDB.findIndex(x=>x.dni===dni);
      if(recIndex === -1) return alert('Registro no encontrado.');
      const rec = passengersDB[recIndex];
      editDni.value = rec.dni || '';
      editName.value = rec.name || '';
      editPhone.value = rec.phone || '';
      editModal.classList.remove('hidden');

      const onSave = ()=>{
        rec.dni = editDni.value.trim();
        rec.name = editName.value.trim();
        rec.phone = editPhone.value.trim();
        passengersDB[recIndex] = rec;
        localStorage.setItem(KEY_PASS, JSON.stringify(passengersDB));
        renderPassengersDB();
        editModal.classList.add('hidden');
        editSave.removeEventListener('click', onSave);
      };
      // Limpio listeners anteriores
editSave.replaceWith(editSave.cloneNode(true));
editCancel.replaceWith(editCancel.cloneNode(true));

// Reasigno referencias actualizadas
const newSave = document.getElementById('edit-save');
const newCancel = document.getElementById('edit-cancel');

newSave.addEventListener('click', ()=>{
  rec.dni = editDni.value.trim();
  rec.name = editName.value.trim();
  rec.phone = editPhone.value.trim();

  passengersDB[recIndex] = rec;
  localStorage.setItem(KEY_PASS, JSON.stringify(passengersDB));

  renderPassengersDB();
  editModal.classList.add('hidden');
});

newCancel.addEventListener('click', ()=>{
  editModal.classList.add('hidden');
});
    });
  });
}
document.getElementById('btn-search-dni').addEventListener('click', ()=> renderPassengersDB());
document.getElementById('btn-generate-passengers-pdf').addEventListener('click', async ()=> await generatePassengersPDF(passengersDB));

/* ---------- BORRAR TODO (historial) ---------- */
document.getElementById('btn-clear-history').addEventListener('click', ()=>{
  showConfirm('¿Estás seguro? Se borrará todo el historial.', (ok)=>{
    if(!ok) return openTab('pantalla-inicio');
    trips = [];
    localStorage.setItem(KEY_TRIPS, JSON.stringify(trips));
    renderHistoryFiltered();
    openTab('pantalla-inicio');
  });
});

/* ---------- Confirm modal helper ---------- */
function showConfirm(text, cb){
  confirmText.textContent = text;
  confirmModal.classList.remove('hidden');
  const yes = ()=>{ cleanup(); cb(true); };
  const no = ()=>{ cleanup(); cb(false); };
  confirmYes.addEventListener('click', yes, {once:true});
  confirmNo.addEventListener('click', no, {once:true});
  function cleanup(){ confirmModal.classList.add('hidden'); }
}

/* ---------- PDF Generators A4 (robusto) ---------- */
/* Helper: fitImageDimensions keeping aspect to width */
function calcImgSize(imgW, imgH, maxW, maxH){
  const ratio = Math.min(maxW / imgW, maxH / imgH);
  return { w: imgW * ratio, h: imgH * ratio };
}

/* convert DataURL if needed: ensure JPEG dataURL under size constraints */
function dataURLToJPEG(dataURL, quality = 0.8, maxW = 1200){
  return new Promise((res,rej)=>{
    const img = new Image();
    img.onload = ()=>{
      // resize if too wide
      const ratio = Math.min(1, maxW / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * ratio);
      canvas.height = Math.round(img.height * ratio);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try{
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        res(jpeg);
      }catch(e){ rej(e); }
    };
    img.onerror = (e)=> rej(e);
    img.src = dataURL;
  });
}

async function addImageSafeToDoc(doc, dataURL, x, y, w, h){
  // detect mime type
  const mime = dataURL.split(',')[0].match(/:(.*?);/)[1];
  let format = 'JPEG';
  if(mime === 'image/png') format = 'PNG';
  // jsPDF sometimes fails with PNG large -> convert to JPEG
  try{
    // if PNG and large, convert to JPEG to avoid addImage errors
    if(format === 'PNG'){
      // convert to JPEG compressed
      const converted = await dataURLToJPEG(dataURL, 0.8, 1200);
      doc.addImage(converted, 'JPEG', x, y, w, h);
    }else{
      // if JPEG but extremely large, convert to control size
      // attempt addImage, if fails convert and re-add
      try{ doc.addImage(dataURL, 'JPEG', x, y, w, h); }
      catch(e){
        const converted = await dataURLToJPEG(dataURL, 0.8, 1200);
        doc.addImage(converted, 'JPEG', x, y, w, h);
      }
    }
  }catch(e){
    console.warn('addImageSafeToDoc failed', e);
    // rethrow to be handled by caller if necessary
    throw e;
  }
}

/* helper to load image element from dataURL */
function loadImageFromDataURL(dataURL){
  return new Promise((res,rej)=>{
    const img = new Image();
    img.onload = ()=> res(img);
    img.onerror = rej;
    img.src = dataURL;
  });
}

/* Travel PDF: A4 vertical with photos stacked per passenger (robust) */
async function generateTripPDFA4(trip){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'px', format:'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const m = 8; let y = 8;

  // header bar
  doc.setFillColor(45,114,255);
  doc.rect(0,0,pageW,30,'F');
  doc.setTextColor(255,255,255); doc.setFontSize(20); doc.text("VIAJES TERÁN", m, 20);
  doc.setFontSize(10); doc.text(`ID: ${trip.id}`, pageW - m - 120, 20, {align:'right'});
  y += 30;

  // trip metadata box
  doc.setDrawColor(125,162,255); doc.setLineWidth(1);
  doc.roundedRect(m, y, pageW - 2*m, 45, 6, 6);
  doc.setTextColor(11,37,69); doc.setFontSize(11);
  doc.text(`FECHA: ${trip.date}    HORA: ${trip.time}`, m+8, y+18);
  doc.text(`PARTIDA: ${trip.origin || '--'}`, m+8, y+36);
  doc.text(`LLEGADA: ${trip.destination || '--'}`, m+200, y+36);
  if(trip.notes) doc.text(`OBS: ${trip.notes}`, m+360, y+36);
  y += 63;

  // passengers (each with vertical images)
  doc.setFontSize(13); doc.text("PASAJEROS", m, y); y += 16;
  doc.setFontSize(11);

  const imgMaxW = pageW - 2*m - 16;
  const imgMaxH = 150;

  for(const p of trip.passengers){
    doc.setDrawColor(220,230,255);
    doc.roundedRect(m, y, pageW - 2*m, 40, 6, 6);
    doc.setFontSize(11);
    doc.text(`NOMBRE: ${p.name || '--'}`, m+8, y+14);
    doc.text(`DNI: ${p.dni || '--'}`, m+8, y+30);
    doc.text(`CEL: ${p.phone || '--'}`, pageW - m - 120, y+30);
    if(p.notes) doc.text(`OBS: ${p.notes}`, m+8, y+46);
    y += 50;

    const allPhotos = (p.dniPhotos || []).concat(p.luggagePhotos || []);
    for(const dataURL of allPhotos){
      try{
        // load to get natural dims
        const img = await loadImageFromDataURL(dataURL);
        const fitted = calcImgSize(img.width, img.height, imgMaxW, imgMaxH);
        if(y + fitted.h + 16 > pageH - 40){ doc.addPage(); y = 20; }
        // add image safely (convert if needed)
        try{
          await addImageSafeToDoc(doc, dataURL, m+8, y, fitted.w, fitted.h);
        }catch(e){
          console.warn('Failed add single image, skipping it', e);
        }
        y += fitted.h + 10
      }catch(e){
        console.warn('img load error, skipping image', e);
      }
    }

    if(y > pageH - 80){ doc.addPage(); y = 20; }
  }

  const filename = `viaje_${trip.id}_${Date.now()}.pdf`;
  doc.save(filename);
}

/* History PDF: compact list, many per page (sin cambios importantes) */
async function generateHistoryPDFA4(list){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'px', format:'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const m = 18; let y = 20;

  doc.setFillColor(45,114,255); doc.rect(0,0,pageW,48,'F');
  doc.setTextColor(255,255,255); doc.setFontSize(16); doc.text("VIAJES TERÁN - HISTORIAL", m, 32);
  y += 48;

  doc.setFontSize(9); doc.setTextColor(11,37,69);
  const rowH = 48;
  for(const t of list){
    if(y + rowH > pageH - 20){ doc.addPage(); y = 20; }
    doc.roundedRect(m, y, pageW - 2*m, rowH - 6, 4, 4);
    doc.text(`${new Date(t.createdAt).toLocaleString('es-AR')}`, m+8, y+12);
    doc.text(`${t.origin || '--'} → ${t.destination || '--'}`, m+8, y+26);
    doc.text(`Pasajeros: ${t.passengers.length}`, pageW - m - 120, y+26);
    y += rowH;
  }

  const filename = `historial_${Date.now()}.pdf`;
  doc.save(filename);
}

/* Passengers PDF (unchanged) */
async function generatePassengersPDF(list){
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'px', format:'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const m = 18; let y = 20;

  doc.setFillColor(45,114,255); doc.rect(0,0,pageW,48,'F');
  doc.setTextColor(255,255,255); doc.setFontSize(16); doc.text("VIAJES TERÁN - PASAJEROS", m, 32);
  y += 44;

  doc.setFontSize(11); doc.setTextColor(11,37,69);
  for(const p of list){
    if(y > pageH - 60){ doc.addPage(); y = 20; }
    doc.roundedRect(m, y, pageW - 2*m, 40, 6, 6);
    doc.text(`${p.name || '--'}`, m+8, y+14);
    doc.text(`DNI: ${p.dni || '--'}   TEL: ${p.phone || '--'}`, m+8, y+30);
    y += 54;
  }

  doc.save(`pasajeros_${Date.now()}.pdf`);
}

/* ---------- Utils: renderHistory alias ---------- */
function renderHistory(){ renderHistoryFiltered(); }

/* ---------- initial render ---------- */
renderHistoryFiltered();
renderPassengersDB();
updatePassengerCount();

/* ---------- keep UI reactive (search input) ---------- */
document.getElementById('search-dni').addEventListener('input', (e)=> renderPassengersDB(e.target.value.trim()));

/* ---------- On load: try restore FS handle and init weather ---------- */
(async function initApp(){
  try{
    const dir = await getDirHandleFromIDB();
    if(dir){
      try{ await dir.requestPermission?.({mode:'readwrite'}); savedDirHandle = dir; }catch(e){}
    }
  }catch(e){}
  initWeather();
  // set trip date/time defaults
  const now = new Date();
  document.getElementById('trip-date').value = now.toISOString().slice(0,10);
  document.getElementById('trip-time').value = now.toTimeString().slice(0,5);
})();

// ======================
//    CLIMA + UBICACIÓN
// ======================

document.addEventListener("DOMContentLoaded", () => {
    obtenerClimaYLugar();
    actualizarFechaHora();
    setInterval(actualizarFechaHora, 1000);
});


function actualizarFechaHora() {
    const f = new Date();
    document.getElementById("fecha").textContent = f.toLocaleDateString();
    document.getElementById("hora").textContent = f.toLocaleTimeString();
}


// ---------- GPS ----------
function obtenerClimaYLugar() {
    if (!navigator.geolocation) {
        document.getElementById("ciudad").textContent = "GPS no soportado";
        return;
    }

    navigator.geolocation.getCurrentPosition(successGPS, errorGPS, {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 0
    });
}

function errorGPS() {
    document.getElementById("ciudad").textContent = "Permiso denegado";
}


// ---------- SI EL GPS FUNCIONA ----------
async function successGPS(pos) {
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;

    obtenerClima(lat, lon);
    obtenerNombreLugar(lat, lon);
}


// ---------- CLIMA (Open-Meteo) ----------
async function obtenerClima(lat, lon) {
    try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`;
        const res = await fetch(url);
        const data = await res.json();

        const temp = data.current_weather.temperature;
        const iconCode = data.current_weather.weathercode;

        document.getElementById("temp").textContent = `${temp}°C`;
        document.getElementById("icono-clima").src = obtenerIconoClima(iconCode);

    } catch (e) {
        document.getElementById("temp").textContent = "--°C";
    }
}


// ---------- ICONO DEL CLIMA ----------
function obtenerIconoClima(code) {
    if (code === 0) return "https://api.iconify.design/meteocons:clear-day.svg";
    if ([1, 2].includes(code)) return "https://api.iconify.design/meteocons:partly-cloudy-day.svg";
    if (code === 3) return "https://api.iconify.design/meteocons:cloudy.svg";
    if ([45, 48].includes(code)) return "https://api.iconify.design/meteocons:mist.svg";
    if ([51, 53, 55].includes(code)) return "https://api.iconify.design/meteocons:drizzle.svg";
    if ([61, 63, 65].includes(code)) return "https://api.iconify.design/meteocons:rain.svg";
    if ([71, 73, 75].includes(code)) return "https://api.iconify.design/meteocons:snow.svg";
    if ([95].includes(code)) return "https://api.iconify.design/meteocons:thunderstorm.svg";

    return "https://api.iconify.design/meteocons:unknown.svg";
}


// ---------- NOMBRE DE LA CIUDAD ----------
async function obtenerNombreLugar(lat, lon) {
    try {
        const url =
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=es`;

        const res = await fetch(url);
        const data = await res.json();

        const city =
            data.city ||
            data.locality ||
            data.principalSubdivision ||
            "Ubicación desconocida";

        document.getElementById("ciudad").textContent = city;

    } catch (e) {
        document.getElementById("ciudad").textContent = "Sin datos";
    }
}

/* ---------- End of file ---------- */
