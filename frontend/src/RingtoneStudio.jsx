import SectionHeader from './SectionHeader.jsx';
import React, { useEffect, useRef, useState } from 'react';

const DB='sylus-ringtone-library', STORE='ringtones';
function dbOpen(){return new Promise((ok,no)=>{if(!window.indexedDB)return no(Error('Local audio storage is unavailable in this browser.'));const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE)};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
export async function getStoredRingtone(kind){let d;try{d=await dbOpen();return await new Promise((ok,no)=>{const r=d.transaction(STORE).objectStore(STORE).get(kind);r.onsuccess=()=>ok(r.result||null);r.onerror=()=>no(r.error)})}catch{return null}finally{d?.close()}}
async function putSound(kind,blob,name,type){const d=await dbOpen();try{await new Promise((ok,no)=>{const t=d.transaction(STORE,'readwrite');t.objectStore(STORE).put({blob,name,type:type||blob.type||'audio/mpeg',updatedAt:Date.now()},kind);t.oncomplete=ok;t.onerror=()=>no(t.error);t.onabort=()=>no(t.error)})}finally{d.close()}}
async function deleteSound(kind){const d=await dbOpen();try{await new Promise((ok,no)=>{const t=d.transaction(STORE,'readwrite');t.objectStore(STORE).delete(kind);t.oncomplete=ok;t.onerror=()=>no(t.error)})}finally{d.close()}}
export default function RingtoneStudio({onSaved}){
 const [kind,setKind]=useState('message'),[saved,setSaved]=useState({message:null,call:null}),[previewUrl,setPreviewUrl]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 const input=useRef(null);
 const item=saved[kind];
 useEffect(()=>{
   let alive=true;
   Promise.all([getStoredRingtone('message'),getStoredRingtone('call')]).then(([message,call])=>{
     if(alive) setSaved({message,call});
   });
   return ()=>{alive=false;};
 },[]);
 useEffect(()=>{
   if(!item?.blob){setPreviewUrl('');return;}
   const url=URL.createObjectURL(item.blob);
   setPreviewUrl(url);
   return ()=>URL.revokeObjectURL(url);
 },[item]);
 function selectKind(next){
   if(next===kind)return;
   setStatus('');
   setPreviewUrl('');
   setKind(next);
 }
 function openPicker(){input.current?.click()}
 async function chooseFile(file){if(!file)return;if(file.size>40*1024*1024){setStatus('Choose an audio file smaller than 40 MB.');return}if(!file.type.startsWith('audio/')&&!/\.(mp3|wav|m4a|aac|ogg|opus|flac|3gp|amr)$/i.test(file.name)){setStatus('Please choose an audio file from your phone.');return}setBusy(true);setStatus('Saving your selected ringtone…');try{await putSound(kind,file,file.name,file.type);const item={blob:file,name:file.name,type:file.type};setSaved(v=>({...v,[kind]:item}));setStatus('Saved as your '+(kind==='message'?'message':'incoming call')+' sound.');onSaved?.(kind)}catch(e){setStatus(e.message||'Could not save this audio file.')}finally{setBusy(false)}}
 async function remove(){try{await deleteSound(kind);setSaved(v=>({...v,[kind]:null}));setStatus('Custom '+kind+' sound removed. The default Sylus sound will play instead.');onSaved?.(kind)}catch(e){setStatus(e.message||'Could not remove the sound.')}}
 return <section className="content-view sound-studio-view"><SectionHeader title="Sound Studio" description="Choose a sound for messages and incoming calls."/>
 <div className="sound-studio-card"><div className="sound-studio-heading"><div><span className="card-kicker">YOUR ALERT SOUNDS</span><h2>Choose a ringtone</h2></div><span className="sound-studio-glyph">♫</span></div>
 <div className="settings-actions sound-kind-switch"><button className={kind==='message'?'primary-button':'secondary-button'} aria-pressed={kind==='message'} disabled={busy} onClick={()=>selectKind('message')}>Message ringtone</button><button className={kind==='call'?'primary-button':'secondary-button'} aria-pressed={kind==='call'} disabled={busy} onClick={()=>selectKind('call')}>Call ringtone</button></div>
 <div className="sound-tool-panel"><span className="card-kicker">{kind==='message'?'MESSAGE ALERT':'INCOMING CALL'}</span><h3>{kind==='message'?'Choose your message sound':'Choose your call sound'}</h3><p className="field-help">Pick an audio file stored on your phone. The selected file is saved locally in this browser and used for this alert inside SYLUS.</p>
 <input ref={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.3gp,.amr" hidden onChange={e=>{chooseFile(e.target.files?.[0]);e.target.value=''}}/>
 <button className="primary-button" onClick={openPicker} disabled={busy}>{busy?'Saving…':'Choose audio from my phone'}</button>
 <div className="sound-saved-row" style={{marginTop:22}}><div><span className="card-kicker">CURRENT SELECTION</span><strong>{item?.name||'Default Sylus sound'}</strong><p className="field-help">{item?'Your custom sound is assigned to '+kind+'.':'No custom file selected.'}</p></div>{item&&<button className="secondary-button danger-action" onClick={remove}>Use default sound</button>}</div>
 {item?.blob&&previewUrl&&<div style={{marginTop:18}}><label className="field-label">TEST YOUR {kind.toUpperCase()} RINGTONE</label><audio key={kind+':'+item.name+':'+(item.updatedAt||'saved')} controls preload="metadata" playsInline src={previewUrl} style={{display:'block',width:'100%',marginTop:9}} onError={()=>setStatus('This audio format cannot be previewed by this browser. Try an MP3 or WAV version.')}/></div>}
 </div>
 {status&&<p className="sound-status" role="status" aria-live="polite">{status}</p>}
 <p className="field-help sound-privacy-note">No AI generation, trimming, or conversion. The original audio file is kept as-is on this device. This changes sounds played by SYLUS while the app is active; it does not change Android's system-wide ringtone or notification sound. Android may not show protected built-in system tones in the file picker. For those, choose them in Android Settings.</p>
 </div></section>
}