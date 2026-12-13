// Optional SpaceMouse navigation, ported from the hardware-tested 0.9.29 patch.
// All viewport extras live behind one gear button (top-right): its panel
// holds the projection switch, the SpaceMouse enable toggle and the
// axis/sensitivity settings, so the viewport stays clean by default.
import { bridge } from './bridge.js'

export function mountSpaceMouse({ el, canvas, camera, controls, Vector3, request, reportCamera,
  getNavigation = () => ({ camera, controls }), onEnabledChange = () => {},
  getOrthographic = () => false, onProjectionChange = () => {} }) {
  if (!bridge.available) return () => {}
  const smGear=document.createElement("button");smGear.type="button";smGear.className="sm-gear";smGear.title="Viewport and SpaceMouse settings";smGear.setAttribute("aria-label","Viewport and SpaceMouse settings");smGear.setAttribute("aria-expanded","false");smGear.setAttribute("aria-controls","sm-viewport-panel");smGear.innerHTML='<svg class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" /></svg>';el.appendChild(smGear);
  const smPanel=document.createElement("div");smPanel.className="sm-panel";smPanel.id="sm-viewport-panel";smPanel.setAttribute("role","group");smPanel.setAttribute("aria-label","Viewport settings");smPanel.style.display="none";el.appendChild(smPanel);
  const smHead=document.createElement("strong");smHead.className="sm-panel-head";smHead.textContent="Viewport settings";smPanel.appendChild(smHead);
  const projButton=document.createElement("button");
  projButton.type="button"; projButton.className="btn btn-sm";
  const updateProjectionButton=()=>{const ortho=Boolean(getOrthographic());projButton.textContent=ortho?"Orthographic":"Perspective";projButton.title=ortho?"Switch to perspective projection":"Switch to orthographic projection";projButton.setAttribute("aria-pressed",String(ortho));};
  projButton.onclick=()=>{onProjectionChange(!getOrthographic());updateProjectionButton();};
  updateProjectionButton();
  smPanel.appendChild(projButton);
  const smButton=document.createElement("button");
  smButton.type="button"; smButton.textContent="SpaceMouse: OFF"; smButton.className="btn btn-sm";
  smButton.setAttribute("role","switch"); smButton.setAttribute("aria-checked","false");
  smButton.title="Enable SpaceMouse; keep the pointer inside the viewport";
  smPanel.appendChild(smButton);
  const smDefaults={reverse:[false,false,false,false,false,false],speed:1};
  let smConfig={reverse:[...smDefaults.reverse],speed:1};
  const smConfigKey="orcad.spacemouse.config.v3";
  try {
    const current=localStorage.getItem(smConfigKey);
    const saved=JSON.parse(current??localStorage.getItem("orcad.spacemouse.config.v2")??"null");
    if(saved&&Array.isArray(saved.reverse)&&saved.reverse.length===6){
      smConfig.reverse=saved.reverse.map(Boolean);
      // Preserve deviations from the previous defaults, not the legacy RY sign.
      if(current===null) smConfig.reverse[4]=!smConfig.reverse[4];
      if(Number.isFinite(saved.speed))smConfig.speed=Math.max(.2,Math.min(3,saved.speed));
    }
  }catch{}
  const smNote=document.createElement("div");smNote.className="sm-panel-note";smNote.textContent="Reverse individual axes";smPanel.appendChild(smNote);
  const smNames=["Pan left/right","Zoom","Pan up/down","Tilt forward/backward","Roll","Rotate left/right"];
  const smChecks=[];const smSave=()=>{try{localStorage.setItem(smConfigKey,JSON.stringify(smConfig));smStatus.textContent="Settings saved"}catch{smStatus.textContent="Changes apply to this session only"}};
  smNames.forEach((name,index)=>{const label=document.createElement("label");const cb=document.createElement("input");cb.type="checkbox";cb.checked=smConfig.reverse[index];cb.onchange=()=>{smConfig.reverse[index]=cb.checked;smSave()};smChecks.push(cb);label.append(cb,document.createTextNode(name));smPanel.appendChild(label)});
  const smSpeedLabel=document.createElement("div");smSpeedLabel.style.marginTop="12px";smPanel.appendChild(smSpeedLabel);const smSpeed=document.createElement("input");smSpeed.type="range";smSpeed.className="slider";smSpeed.min="0.2";smSpeed.max="3";smSpeed.step="0.1";smSpeed.value=String(smConfig.speed);smSpeed.setAttribute("aria-label","Sensitivity");smPanel.appendChild(smSpeed);const smSpeedText=()=>{smSpeedLabel.textContent="Sensitivity: "+smConfig.speed.toFixed(1)+"×";smSpeed.style.setProperty?.("--pct",((smConfig.speed-.2)/2.8*100)+"%")};smSpeedText();smSpeed.oninput=()=>{smConfig.speed=Number(smSpeed.value);smSpeedText();smSave()};
  const smReset=document.createElement("button");smReset.type="button";smReset.className="btn btn-sm";smReset.textContent="Reset";smPanel.appendChild(smReset);const smStatus=document.createElement("div");smStatus.className="sm-panel-note";smStatus.style.fontSize=".8rem";smPanel.appendChild(smStatus);smReset.onclick=()=>{smConfig={reverse:[...smDefaults.reverse],speed:1};smChecks.forEach((cb,index)=>cb.checked=smDefaults.reverse[index]);smSpeed.value="1";smSpeedText();smSave()};
  const setPanelOpen=(open)=>{smPanel.style.display=open?"block":"none";smGear.setAttribute("aria-expanded",String(open));};
  smGear.onclick=()=>setPanelOpen(smPanel.style.display!=="block");

  let smEnabled=false,smHover=false,smPending=false,smSent=0,smLast=0,smMotion=0;
  const updateSmButton=()=>{smButton.setAttribute("aria-checked",String(smEnabled));smGear.classList?.toggle("is-on",smEnabled);};
  const setEnabled = enabled => {
    if (smEnabled === enabled) return;
    smEnabled = enabled;
    updateSmButton();
    // Disabling SpaceMouse (toggle, HID error or bridge failure) restores
    // the default perspective projection.
    if (!enabled && getOrthographic()) onProjectionChange(false);
    updateProjectionButton();
    onEnabledChange(enabled);
  };
  updateSmButton();
  const smPanelPointerDown=(event)=>{if(smPanel.style.display==="block"&&!smPanel.contains?.(event.target)&&!smGear.contains?.(event.target))setPanelOpen(false);};
  const smPanelKeyDown=(event)=>{if(event.key==="Escape"&&smPanel.style.display==="block"){setPanelOpen(false);smGear.focus?.();}};
  document.addEventListener("pointerdown",smPanelPointerDown);
  document.addEventListener("keydown",smPanelKeyDown);
  const smStop=()=>{smPending=false;smLast=0;smMotion=0;bridge.send({type:"spacemouse_stop"})};
  const smEnter=()=>{smHover=true};
  const smLeave=()=>{smHover=false;if(smEnabled)smStop()};
  const smBlur=()=>{if(smEnabled)smStop()};
  const smVisibility=()=>{if(document.hidden)smBlur()};
  el.addEventListener("pointerenter",smEnter);el.addEventListener("pointerleave",smLeave);
  window.addEventListener("blur",smBlur);document.addEventListener("visibilitychange",smVisibility);
  smButton.onclick=()=>{setEnabled(!smEnabled);smButton.title=smEnabled?"Disable SpaceMouse":"Enable SpaceMouse; keep the pointer inside the viewport";smButton.textContent=smEnabled?"SpaceMouse: ON — move the device":"SpaceMouse: OFF";if(!smEnabled)smStop();else {smHover=true;smLast=0}};
  const smWheel=ev=>{if(smEnabled&&performance.now()-smMotion<160){ev.preventDefault();ev.stopImmediatePropagation()}};
  canvas.addEventListener("wheel",smWheel,{capture:true,passive:false});
  const smUnsub=bridge.subscribe(msg=>{
   if(msg.type!=="spacemouse_sample")return;
   smPending=false;
   if(!smEnabled||!smHover||document.hidden||!document.hasFocus())return;
   if(!msg.ok){
    setEnabled(false);
    const detail=String(msg.error??"Unknown error");
    const missingHid=/^ModuleNotFoundError: No module named ['"]hid['"]$/.test(detail);
    smButton.textContent=missingHid?"SpaceMouse: OFF (hidapi missing)":"SpaceMouse: OFF (error)";
    smButton.title=(missingHid?"Install the optional hidapi package (see README). ":detail+". ")+"Click to retry.";
    smStop();return
   }
   const now=performance.now(),dt=smLast?Math.min(.06,(now-smLast)/1000):.025;smLast=now;
   if(!Array.isArray(msg.axes)||msg.axes.length!==6)return;
   const [tx,ty,tz,rx,ry,rz]=msg.axes.map((n,index)=>Math.abs(n)<8?0:Math.max(-1,Math.min(1,n/350))*smConfig.speed*(smConfig.reverse[index]?-1:1));
   smButton.textContent="SpaceMouse: ON";
   if(!(tx||ty||tz||rx||ry||rz))return;
   smMotion=now;
   const { camera, controls } = getNavigation();
   const offset=camera.position.clone().sub(controls.target),dist=Math.max(.1,offset.length());
   const right=new Vector3(1,0,0).applyQuaternion(camera.quaternion).normalize();
   const up=new Vector3(0,1,0).applyQuaternion(camera.quaternion).normalize();
   const forward=new Vector3(0,0,-1).applyQuaternion(camera.quaternion).normalize();
   // Match the apparent pan scale of the previous perspective camera.
   const panDist=camera.isOrthographicCamera
     ? (camera.top-camera.bottom)/(2*camera.zoom*Math.tan(35*Math.PI/360)) : dist;
   const pan=right.clone().multiplyScalar(-tx*panDist*dt*.7).addScaledVector(up,tz*panDist*dt*.7);
   controls.target.add(pan);
   // Convert HID rotation into camera-local axes. The inverse of the
   // view-space rotation (rx, -rz, ry) is (-rx, rz, -ry).
   // Camera forward is local -Z, hence the positive coefficient of ry.
   const angular=right.clone().multiplyScalar(-rx).addScaledVector(up,rz).addScaledVector(forward,ry);
   const angle=angular.length()*dt*1.6;
   if(angle>0){
    angular.normalize();
    const delta=camera.quaternion.clone().setFromAxisAngle(angular,angle);
    offset.applyQuaternion(delta);
    camera.quaternion.premultiply(delta).normalize();
    camera.up.set(0,1,0).applyQuaternion(camera.quaternion).normalize();
   }
   const factor=Math.exp(-ty*dt*1.6),next=Math.max(.5,Math.min(10000,dist*factor));
   if(camera.isOrthographicCamera){
    // Orthographic zoom changes projection scale, not camera-to-target distance.
    if(ty){
     camera.zoom=Math.max(0.00001,Math.min(10000,camera.zoom/factor));
     camera.updateProjectionMatrix();
    }
   }else offset.setLength(next);
   camera.position.copy(controls.target).add(offset);camera.updateMatrixWorld();request();reportCamera();
  });
  const smTimer=setInterval(()=>{
   if(!smEnabled||!smHover||document.hidden||!document.hasFocus())return;
   if(smPending&&performance.now()-smSent<1000)return;
   smPending=true;smSent=performance.now();if(!bridge.send({type:"spacemouse_poll"})){smPending=false;setEnabled(false);smButton.textContent="SpaceMouse: OFF (bridge error)";smButton.title="Host bridge unavailable. Click to retry."}
  },30);
  const smDispose=()=>{clearInterval(smTimer);smUnsub();smStop();el.removeEventListener("pointerenter",smEnter);el.removeEventListener("pointerleave",smLeave);window.removeEventListener("blur",smBlur);document.removeEventListener("visibilitychange",smVisibility);document.removeEventListener("pointerdown",smPanelPointerDown);document.removeEventListener("keydown",smPanelKeyDown);canvas.removeEventListener("wheel",smWheel,true);smButton.remove();smGear.remove();smPanel.remove()};
  return smDispose
}
