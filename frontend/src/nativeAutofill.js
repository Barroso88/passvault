import { useCallback, useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

const IS_ANDROID = Capacitor.getPlatform() === 'android';
const Native = registerPlugin('PassVaultAutofill');
const NOTHING = { supported: false, selected: false, deviceSecure: false, owner: '' };

// Only what filling a form needs: no notes, custom fields or cards leave the vault.
const toEntries = (passwords) => passwords
  .filter((item) => !(Number(item.deletedAt) > 0) && item.password)
  .map((item) => ({ id: String(item.id), title: item.title || '', username: item.username || '', password: item.password, url: item.url || '' }));

/**
 * Filling logins in other Android apps. `account` is empty while the vault is locked, so the copy
 * that Android uses only follows an open vault of the account that turned filling on.
 */
export const useNativeAutofill = (account, passwords) => {
  const [state, setState] = useState(NOTHING);

  const refresh = useCallback(() => Native.status().then(setState, () => setState(NOTHING)), []);

  useEffect(() => {
    if (!IS_ANDROID) return undefined;
    refresh();
    // The user picks PassVault in Android's settings and comes back.
    const listener = CapacitorApp.addListener('appStateChange', ({ isActive }) => { if (isActive) refresh(); });
    return () => { listener.then((handle) => handle.remove()); };
  }, [refresh]);

  const isOn = !!account && state.owner === account;
  useEffect(() => {
    if (!isOn) return;
    Native.save({ owner: account, entries: toEntries(passwords) }).catch((error) => console.error('Autofill copy not saved:', error?.message));
  }, [isOn, account, passwords]);

  // After the app was force-stopped, Android takes a moment to recognise the service again.
  useEffect(() => {
    if (!isOn || state.selected) return undefined;
    const again = setTimeout(refresh, 2000);
    return () => clearTimeout(again);
  }, [isOn, state.selected, refresh]);

  const turnOn = async () => {
    const next = await Native.save({ owner: account, entries: toEntries(passwords) });
    setState(next);
    if (!next.selected) await Native.choose();
  };
  const turnOff = async () => {
    await Native.clear();
    await refresh();
  };

  return { supported: state.supported, deviceSecure: state.deviceSecure, selected: state.selected, isOn, turnOn, turnOff, choose: () => Native.choose() };
};
