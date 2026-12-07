import React, { useEffect, useState } from 'react';
import { KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react';
import { createDeviceLock, DEVICE_LOCK_EVENT, readDeviceLock, saveDeviceLock, verifyDevicePin } from './deviceLock.js';
import { isNativeAndroidApp } from '../../native/androidShell.js';
import { authenticateRecordBiometric, checkRecordBiometric } from '../../native/biometric.js';
import './mobile-device-lock.css';

const isMobileApp = () => window.matchMedia('(max-width: 767px)').matches && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

export function MobileDeviceLockSettings({ pwa }) {
  const [available, setAvailable] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [config, setConfig] = useState(readDeviceLock);
  const [currentPin, setCurrentPin] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const update = event => setConfig(event.detail || readDeviceLock());
    const check = async () => {
      const native = isNativeAndroidApp();
      setAvailable(Boolean(native || (pwa.installed && isStandalone() && isMobileApp())));
      if (native) { try { const result = await checkRecordBiometric(); setBiometricAvailable(Boolean(result.available)); } catch { setBiometricAvailable(false); } }
    };
    check(); window.addEventListener('resize', check); window.addEventListener(DEVICE_LOCK_EVENT, update); window.addEventListener('storage', update);
    return () => { window.removeEventListener('resize', check); window.removeEventListener(DEVICE_LOCK_EVENT, update); window.removeEventListener('storage', update); };
  }, [pwa.installed]);

  if (!available) return null;

  async function confirmCurrentPin() {
    if (config?.enabled && !(await verifyDevicePin(currentPin, config))) throw new Error('Current app passcode is incorrect.');
  }

  async function enableOrUpdate(event) {
    event.preventDefault(); setError(''); setMessage('');
    if (!/^\d{6,8}$/.test(pin)) { setError('Choose a 6 to 8 digit passcode.'); return; }
    if (pin !== confirmPin) { setError('The passcodes do not match.'); return; }
    setBusy(true);
    try { await confirmCurrentPin(); const next = await createDeviceLock(pin, config?.timeoutMinutes || 5); saveDeviceLock(next); setConfig(next); setPin(''); setConfirmPin(''); setCurrentPin(''); setMessage(config?.enabled ? 'App lock passcode updated.' : 'App lock enabled on this device.'); }
    catch (saveError) { setError(saveError.message || 'Could not save the app lock.'); }
    finally { setBusy(false); }
  }

  async function disableLock() {
    setError(''); setMessage(''); setBusy(true);
    try { await confirmCurrentPin(); saveDeviceLock(null); setConfig(null); setCurrentPin(''); setPin(''); setConfirmPin(''); setMessage('App lock disabled.'); }
    catch (saveError) { setError(saveError.message || 'Could not disable the app lock.'); }
    finally { setBusy(false); }
  }

  async function toggleBiometric() {
    setError(''); setMessage('');
    if (!config?.enabled) { setError('Enable the app passcode first.'); return; }
    if (!biometricAvailable) { setError('No enrolled fingerprint or secure device credential is available. Set it up in Android Settings first.'); return; }
    setBusy(true);
    try {
      await authenticateRecordBiometric();
      const next = { ...config, biometricEnabled: !config.biometricEnabled };
      saveDeviceLock(next); setConfig(next);
      setMessage(next.biometricEnabled ? 'Fingerprint / device unlock enabled.' : 'Biometric unlock disabled.');
    } catch (authError) { setError(authError.message || 'Could not verify your identity.'); }
    finally { setBusy(false); }
  }

  function updateTimeout(value) {
    if (!config?.enabled) return;
    const next = { ...config, timeoutMinutes: Number(value) };
    saveDeviceLock(next); setConfig(next);
  }

  return <section className="panel device-lock-settings">
    <div className="settings-card-heading"><div><span className="eyebrow">THIS MOBILE DEVICE</span><h2>App lock</h2><p>Protect your open journal with a passcode when you leave the app or after inactivity.</p></div><span className="settings-security-icon"><LockKeyhole size={19}/></span></div>
    <div className="device-lock-note"><ShieldCheck size={17}/><span>RECORD account sign-in remains unchanged. This passcode is a private screen lock for this installed app on this phone.</span></div>
    {isNativeAndroidApp() && <div className="device-biometric-row"><div><b>Fingerprint / phone screen lock</b><small>{!config?.enabled ? 'First create a 6–8 digit RECORD app passcode below. Then enable fingerprint or your phone PIN here.' : biometricAvailable ? 'Unlock RECORD with your enrolled fingerprint or your Android screen-lock PIN.' : 'No secure screen lock is detected. Set up a fingerprint or PIN in Android Settings first.'}</small></div><button type="button" className={`btn ${config?.biometricEnabled?'primary':'subtle'}`} onClick={toggleBiometric} disabled={busy || !config?.enabled || !biometricAvailable}>{config?.biometricEnabled?'Enabled':config?.enabled?'Enable fingerprint':'Set passcode first'}</button></div>}
    {config?.enabled && <label className="device-lock-timeout">Lock after inactivity<select value={config.timeoutMinutes || 5} onChange={event => updateTimeout(event.target.value)}><option value="1">1 minute</option><option value="5">5 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option></select></label>}
    <form className="device-lock-form" onSubmit={enableOrUpdate}>
      {config?.enabled && <label>Current app passcode<input inputMode="numeric" autoComplete="current-password" type="password" pattern="[0-9]{6,8}" minLength="6" maxLength="8" value={currentPin} onChange={event => setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 8))} required/></label>}
      <label>{config?.enabled ? 'New passcode' : 'Create passcode'}<input inputMode="numeric" autoComplete="new-password" type="password" pattern="[0-9]{6,8}" minLength="6" maxLength="8" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))} required placeholder="6–8 digits"/></label>
      <label>Confirm passcode<input inputMode="numeric" autoComplete="new-password" type="password" pattern="[0-9]{6,8}" minLength="6" maxLength="8" value={confirmPin} onChange={event => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 8))} required/></label>
      <div className="device-lock-actions"><button className="btn primary" type="submit" disabled={busy}><KeyRound size={15}/>{busy ? 'Saving…' : config?.enabled ? 'Update passcode' : 'Enable app lock'}</button>{config?.enabled && <button className="btn subtle" type="button" onClick={disableLock} disabled={busy}>Disable app lock</button>}</div>
    </form>
    {error && <p className="device-lock-error" role="alert">{error}</p>}{message && <p className="device-lock-success" role="status">{message}</p>}
  </section>;
}

function FingerprintIcon(){return <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M12 11a2 2 0 0 0-2 2c0 2.5-.5 4.5-1.5 6"/><path d="M12 7a6 6 0 0 0-6 6c0 3-.7 5.4-2 7"/><path d="M12 3a10 10 0 0 0-10 10"/><path d="M12 3a10 10 0 0 1 10 10c0 2.2-.2 4.3-.7 6.3"/><path d="M12 11a2 2 0 0 1 2 2c0 3.2.5 5.7 1.5 7.5"/><path d="M16 13c0 2 .3 3.8.9 5.3"/></svg>;}

export default function MobileDeviceLock({ pwa, onSignOut }) {
  const [config, setConfig] = useState(readDeviceLock);
  const [locked, setLocked] = useState(() => Boolean(readDeviceLock()?.enabled && (isNativeAndroidApp() || (isStandalone() && isMobileApp()))));
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = Boolean(config?.enabled && (isNativeAndroidApp() || (pwa.installed && isStandalone() && isMobileApp())));

  useEffect(() => {
    const update = event => { const next = event.detail || readDeviceLock(); setConfig(next); if (!next?.enabled) setLocked(false); };
    window.addEventListener(DEVICE_LOCK_EVENT, update); window.addEventListener('storage', update);
    return () => { window.removeEventListener(DEVICE_LOCK_EVENT, update); window.removeEventListener('storage', update); };
  }, []);

  useEffect(() => { if (active) setLocked(true); }, [active]);

  useEffect(() => {
    if (!active) { setLocked(false); return; }
    if (document.visibilityState === 'hidden') setLocked(true);
    if (locked) return;
    let timer;
    const lock = () => setLocked(true);
    const reset = () => { window.clearTimeout(timer); timer = window.setTimeout(lock, Math.max(1, Number(config.timeoutMinutes) || 5) * 60_000); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') lock(); else reset(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(type => window.addEventListener(type, reset, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility); reset();
    return () => { window.clearTimeout(timer); ['pointerdown', 'keydown', 'touchstart'].forEach(type => window.removeEventListener(type, reset)); document.removeEventListener('visibilitychange', onVisibility); };
  }, [active, locked, config?.timeoutMinutes]);

  async function unlockWithBiometric() {
    setError(''); setBusy(true);
    try { await authenticateRecordBiometric(); setLocked(false); setPin(''); }
    catch (unlockError) { setError(unlockError.message || 'Biometric authentication was not completed.'); }
    finally { setBusy(false); }
  }

  async function unlock(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try { if (!(await verifyDevicePin(pin, config))) throw new Error('That passcode is not correct.'); setLocked(false); setPin(''); }
    catch (unlockError) { setError(unlockError.message || 'Could not unlock RECORD.'); setPin(''); }
    finally { setBusy(false); }
  }

  if (!active || !locked) return null;
  return <div className="device-lock-screen matrix-lock-screen" role="dialog" aria-modal="true" aria-labelledby="device-lock-title">
    <div className="matrix-rain" aria-hidden="true">{Array.from({length:20},(_,index)=><span key={index} style={{left:(index*5.15)+'%',animationDelay:(-(index%7)*1.13)+'s',animationDuration:(8+(index%5)*1.7)+'s'}}>0 1 0 1 1 0 0 1 0 1 1 0 1 0 0 1 1 0 1 0 1 1</span>)}</div>
    <div className="matrix-bottom-grid" aria-hidden="true"/>
    <div className="matrix-lock-content">
      <div className="matrix-lock-brand"><span className="device-lock-mark">R</span><strong>RECORD</strong><small>TRADING JOURNAL</small></div>
      <div className="device-lock-card matrix-lock-card">
        <div className="matrix-lock-shield"><ShieldCheck size={39}/><LockKeyhole size={21}/></div>
        <div className="matrix-lock-badge"><ShieldCheck size={15}/> PRIVATE MOBILE JOURNAL</div>
        <h1 id="device-lock-title">RECORD is <em>Locked</em></h1>
        <p>Enter your app passcode to continue.</p>
        {isNativeAndroidApp() && config?.biometricEnabled && <button className="btn primary device-biometric-unlock" type="button" onClick={unlockWithBiometric} disabled={busy}><FingerprintIcon/>{busy?'Verifying…':'Unlock with Fingerprint'}</button>}
        <div className="matrix-lock-divider"><span/>OR<span/></div>
        <form onSubmit={unlock}>
          <label className="visually-hidden" htmlFor="record-device-passcode">App passcode</label>
          <input id="record-device-passcode" inputMode="numeric" autoComplete="off" enterKeyHint="go" type="password" pattern="[0-9]{6,8}" minLength="6" maxLength="8" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="Enter 6–8 digit passcode" required/>
          <button className="btn primary" type="submit" disabled={busy}><LockKeyhole size={16}/>{busy ? 'Unlocking…' : 'Unlock App'}</button>
        </form>
        {error && <p className="device-lock-error" role="alert">{error}</p>}
        <button className="device-lock-reset" type="button" onClick={() => { saveDeviceLock(null); onSignOut(); }}><span>Forgot passcode?</span> Sign out and reset app lock</button>
      </div>
    </div>
  </div>;
}
